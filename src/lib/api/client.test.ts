import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("API browser transport", () => {
  it("sends mutations to the same-origin proxy without browser bearer tokens", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 7 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/ordenes", { method: "POST", body: { cliente: "Ana" } })).resolves.toEqual({ id: 7 });
    expect(fetchMock).toHaveBeenCalledWith("/api/backend/ordenes", expect.objectContaining({
      method: "POST", body: '{"cliente":"Ana"}', cache: "no-store",
      headers: { "Content-Type": "application/json" },
    }));
  });

  it("accepts empty successful responses for logout or deletion", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(apiRequest("/ordenes/7/items/9", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("preserves API status and user-facing domain errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Quedan órdenes pendientes" }, { status: 409 })));
    await expect(apiRequest("/turnos/actual/cierre")).rejects.toMatchObject({ status: 409, message: "Quedan órdenes pendientes" });
  });

  it("handles structured validation errors without rendering objects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: [{ loc: ["body", "cantidad"], msg: "invalid" }] }, { status: 422 })));
    await expect(apiRequest("/ordenes")).rejects.toBeInstanceOf(ApiError);
  });

  it("rejects invalid successful JSON and connection failures", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("not JSON")).mockRejectedValueOnce(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/menu")).rejects.toMatchObject({ status: 502 });
    await expect(apiRequest("/menu")).rejects.toMatchObject({ status: 503 });
  });
});
