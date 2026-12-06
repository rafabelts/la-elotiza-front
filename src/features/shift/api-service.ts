import { salesSignature } from "./rules";
import { apiRequest, ApiError } from "@/lib/api/client";
import { cents } from "@/features/catalog/api-service";
import { mapApiSale, type ApiOrder } from "@/features/order/api-service";
import type { ShiftService } from "./service";
import type { ShiftCloseRecord, ShiftSnapshot, ShiftTotals } from "./types";

interface ApiShift { id: number; fondo: number; abierto_en: string; cerrado_en: string | null; efectivo_contado: number | null }
export interface ApiCut {
  turno: ApiShift; ordenes_cobradas: number; total_ventas: number; total_efectivo: number;
  total_transferencia: number; fondo: number; efectivo_esperado: number;
  efectivo_contado: number | null; diferencia: number | null;
  transferencias: { folio: string; concepto: string; cliente: string; monto: number }[];
}
const historyKey = "la-elotiza:api:closed-shift-ids:v1";
function knownCloses(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(historyKey) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0) : [];
  } catch { return []; }
}
function rememberClose(id: number): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(historyKey, JSON.stringify([...new Set([id, ...knownCloses()])])); } catch { /* Current cut remains available when storage is disabled. */ }
}
function totals(cut: ApiCut): ShiftTotals & { expectedCashCents: number } {
  return { saleCount: cut.ordenes_cobradas, totalSalesCents: cents(cut.total_ventas),
    cashSalesCents: cents(cut.total_efectivo), transferSalesCents: cents(cut.total_transferencia), expectedCashCents: cents(cut.efectivo_esperado) };
}
function transfers(cut: ApiCut) {
  return cut.transferencias.map((t) => ({ orderId: t.folio, folio: t.folio, customerName: t.cliente,
    concept: t.concepto, totalCents: cents(t.monto), paidAt: "" }));
}
export function mapApiCut(cut: ApiCut): ShiftCloseRecord {
  if (!cut.turno.cerrado_en || cut.efectivo_contado === null || cut.diferencia === null) throw new Error("El corte aún no está cerrado.");
  return { id: String(cut.turno.id), shiftId: String(cut.turno.id), startedAt: cut.turno.abierto_en,
    closedAt: cut.turno.cerrado_en, openingFundCents: cents(cut.fondo), countedCashCents: cents(cut.efectivo_contado),
    varianceCents: cents(cut.diferencia), totals: totals(cut), sales: [], transferSales: transfers(cut) };
}
async function snapshot(): Promise<ShiftSnapshot> {
  const closeHistory = await Promise.all(knownCloses().map(async (id) => mapApiCut(await apiRequest<ApiCut>(`/turnos/${id}/corte`))));
  let shift: ApiShift;
  try { shift = await apiRequest<ApiShift>("/turnos/actual"); }
  catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
    return { id: null, revision: 0, startedAt: null, openingFundCents: null, sales: [], transferSales: [],
      totals: { saleCount: 0, totalSalesCents: 0, cashSalesCents: 0, transferSalesCents: 0, expectedCashCents: null },
      lastClose: closeHistory[0] ?? null, closeHistory };
  }
  const [cut, orders] = await Promise.all([apiRequest<ApiCut>("/turnos/actual/corte"), apiRequest<ApiOrder[]>("/ordenes?filtro=todas")]);
  return { id: String(shift.id), revision: 1, startedAt: shift.abierto_en, openingFundCents: cents(shift.fondo),
    sales: orders.flatMap((order) => { const sale = mapApiSale(order); return sale ? [sale] : []; }),
    transferSales: transfers(cut), totals: totals(cut), lastClose: closeHistory[0] ?? null, closeHistory };
}
export const apiShiftService: ShiftService = {
  snapshot,
  open: async (input) => {
    await apiRequest("/turnos", { method: "POST", body: { fondo: input.openingFundCents / 100 } });
    return snapshot();
  },
  close: async (input) => {
    const current = await apiRequest<ApiShift>("/turnos/actual");
    if (String(current.id) !== input.shiftId) throw new Error("El turno cambió. Actualiza la pantalla.");
    const orders = await apiRequest<ApiOrder[]>("/ordenes?filtro=todas");
    const currentSales = orders.flatMap((order) => { const sale = mapApiSale(order); return sale ? [sale] : []; });
    if (salesSignature(currentSales) !== input.expectedSalesSignature) throw new Error("Las ventas del turno cambiaron. Actualiza la pantalla antes de cerrar.");
    const cut = await apiRequest<ApiCut>("/turnos/actual/cierre", { method: "POST", body: { efectivo_contado: input.countedCashCents / 100 } });
    rememberClose(cut.turno.id);
    return mapApiCut(cut);
  },
};
