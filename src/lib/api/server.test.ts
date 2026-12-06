import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookie = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => cookie }));

import { backendRequest } from "./server";

beforeEach(() => { cookie.get.mockReturnValue({ value: "private-token" }); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("server API transport", () => {
  it("keeps bearer authorization on the server and disables caching", async () => {
    vi.stubEnv("LA_ELOTIZA_API_URL", "http://api.local:8000/");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    await backendRequest("/auth/yo");
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.local:8000/auth/yo");
    expect(options.headers.get("Authorization")).toBe("Bearer private-token");
    expect(options.cache).toBe("no-store");
  });

  it("blocks protected calls before contacting the backend when no cookie exists", async () => {
    cookie.get.mockReturnValue(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(backendRequest("/auth/yo")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("supports public login without accidentally forwarding a stale token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ token: "new" }));
    vi.stubGlobal("fetch", fetchMock);
    await backendRequest("/auth/login", { method: "POST", body: { usuario_id: 1, pin: "4321" } }, false);
    expect(fetchMock.mock.calls[0][1].headers.has("Authorization")).toBe(false);
  });
});
