import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({ ...await original<typeof import("@/lib/api/client")>(), apiRequest: request }));
import { apiShiftService, mapApiCut, type ApiCut } from "./api-service";

const cut: ApiCut = {
  turno: { id: 4, fondo: 500, abierto_en: "2026-12-06T10:00:00Z", cerrado_en: "2026-12-06T22:00:00Z", efectivo_contado: 575 },
  ordenes_cobradas: 2, total_ventas: 120, total_efectivo: 80, total_transferencia: 40, fondo: 500, efectivo_esperado: 580,
  efectivo_contado: 575, diferencia: -5,
  transferencias: [{ folio: "7", concepto: "ELO-0612-0007-ANA", cliente: "Ana", monto: 40 }],
};

beforeEach(() => { request.mockReset(); window.localStorage.clear(); });

describe("API cash close adapter", () => {
  it("maps persisted reconciliation including a shortage into cents", () => {
    expect(mapApiCut(cut)).toMatchObject({ shiftId: "4", openingFundCents: 50000, countedCashCents: 57500, varianceCents: -500,
      totals: { saleCount: 2, totalSalesCents: 12000, cashSalesCents: 8000, transferSalesCents: 4000, expectedCashCents: 58000 },
      transferSales: [{ customerName: "Ana", totalCents: 4000, concept: "ELO-0612-0007-ANA" }] });
  });

  it("distinguishes no open shift from connectivity failure", async () => {
    request.mockRejectedValueOnce(new ApiError(404, "No hay turno")).mockRejectedValueOnce(new ApiError(503, "Sin conexión"));
    await expect(apiShiftService.snapshot()).resolves.toMatchObject({ id: null, totals: { expectedCashCents: null } });
    await expect(apiShiftService.snapshot()).rejects.toMatchObject({ status: 503 });
  });

  it("does not close another register's newly opened shift", async () => {
    request.mockResolvedValue({ id: 5 });
    await expect(apiShiftService.close({ shiftId: "4", countedCashCents: 57500, expectedRevision: 1, expectedSalesSignature: "sales", requestId: "close" })).rejects.toThrow(/turno cambió/);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
