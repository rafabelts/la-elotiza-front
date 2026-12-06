import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ApiError } from "@/lib/api/client";

const backend = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/server", () => ({ backendFetch: backend }));
import { GET, POST } from "./[...path]/route";

beforeEach(() => { vi.clearAllMocks(); });
const context = (path: string[]) => ({ params: Promise.resolve({ path }) });

describe("authenticated backend proxy", () => {
  it("rejects unknown routes before calling the backend", async () => {
    const result = await GET(new NextRequest("http://localhost:3000/api/backend/auth/yo"), context(["auth", "yo"]));
    expect(result.status).toBe(404);
    expect(backend).not.toHaveBeenCalled();
  });

  it("rejects mutation requests from another origin", async () => {
    const result = await POST(new NextRequest("http://localhost:3000/api/backend/ordenes", { method: "POST", headers: { Origin: "https://other.test" } }), context(["ordenes"]));
    expect(result.status).toBe(403);
    expect(backend).not.toHaveBeenCalled();
  });

  it("forwards bodyless confirmation and query strings without requiring JSON", async () => {
    backend.mockResolvedValue(Response.json({ version: 1 }));
    const result = await POST(new NextRequest("http://localhost:3000/api/backend/ordenes/7/confirmar?x=1", { method: "POST", headers: { Origin: "http://localhost:3000" } }), context(["ordenes", "7", "confirmar"]));
    expect(result.status).toBe(200);
    expect(backend).toHaveBeenCalledWith("/ordenes/7/confirmar?x=1", { method: "POST", body: undefined });
    expect(result.headers.get("Cache-Control")).toBe("no-store");
  });

  it("preserves protected-route errors and never includes the token in the response", async () => {
    backend.mockRejectedValue(new ApiError(401, "Inicia sesión para continuar."));
    const result = await GET(new NextRequest("http://localhost:3000/api/backend/menu"), context(["menu"]));
    expect(result.status).toBe(401);
    expect(await result.json()).toEqual({ detail: "Inicia sesión para continuar." });
  });
});
