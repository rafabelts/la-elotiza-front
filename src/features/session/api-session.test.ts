import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

const api = vi.hoisted(() => ({ request: vi.fn(), get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("@/lib/api/config", () => ({ isMockData: () => false }));
vi.mock("@/lib/api/server", () => ({ backendRequest: api.request, apiSessionCookieName: "la_elotiza_api_session" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: api.get, set: api.set, delete: api.delete }) }));

import { authenticateStaff, endSession, getCurrentSession, listStaffChoices, startSession } from "./service";

beforeEach(() => { vi.clearAllMocks(); api.get.mockReturnValue({ value: "existing-token" }); });
afterEach(() => vi.unstubAllEnvs());

describe("real API session lifecycle", () => {
  it("maps public staff choices without requiring authentication", async () => {
    api.request.mockResolvedValue([{ id: 2, nombre: "Ana" }]);
    await expect(listStaffChoices()).resolves.toEqual([{ id: "2", name: "Ana" }]);
    expect(api.request).toHaveBeenCalledWith("/auth/usuarios", {}, false);
  });

  it("sets the API expiration in an httpOnly secure cookie and returns only the user view", async () => {
    vi.stubEnv("NODE_ENV", "production");
    api.request.mockResolvedValue({ token: "secret", expira_en: "2027-01-01T01:00:00Z", usuario: { id: 2, nombre: "Ana", rol: "encargado" } });
    const user = await authenticateStaff("2", "4321");
    expect(api.request).toHaveBeenCalledWith("/auth/login", { method: "POST", body: { usuario_id: 2, pin: "4321" } }, false);
    expect(user).toEqual({ staffId: "2", name: "Ana", role: "encargado" });
    expect(api.set).toHaveBeenCalledWith("la_elotiza_api_session", "secret", { httpOnly: true, sameSite: "lax", secure: true, path: "/", expires: new Date("2027-01-01T01:00:00Z") });
    if (!user) throw new Error("Expected user");
    await startSession(user);
    expect(api.set).toHaveBeenCalledTimes(1);
  });

  it("does not store a cookie for incorrect credentials or lockout", async () => {
    api.request.mockRejectedValueOnce(new ApiError(401, "PIN incorrecto")).mockRejectedValueOnce(new ApiError(429, "Bloqueado"));
    await expect(authenticateStaff("2", "0000")).resolves.toBeNull();
    await expect(authenticateStaff("2", "0000")).rejects.toMatchObject({ status: 429 });
    expect(api.set).not.toHaveBeenCalled();
  });

  it("revalidates the user with the API and treats revoked sessions as signed out", async () => {
    api.request.mockRejectedValue(new ApiError(401, "Revocada"));
    await expect(getCurrentSession()).resolves.toBeNull();
    expect(api.request).toHaveBeenCalledWith("/auth/yo");
  });

  it("does not hide API outages as expired credentials", async () => {
    api.request.mockRejectedValue(new ApiError(503, "Sin conexión"));
    await expect(getCurrentSession()).rejects.toMatchObject({ status: 503 });
  });

  it("always deletes the local token even if backend logout fails", async () => {
    api.request.mockRejectedValue(new ApiError(503, "Sin conexión"));
    await expect(endSession()).rejects.toMatchObject({ status: 503 });
    expect(api.delete).toHaveBeenCalledWith("la_elotiza_api_session");
  });
});
