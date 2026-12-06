import { listOrders, listSales } from "@/features/order/service";
import type { KitchenOrder, Sale } from "@/features/order/types";
import { reconcileSales, requireAmountCents, salesSignature, varianceCents } from "./rules";
import type { CloseShiftInput, OpenShiftInput, ShiftCloseRecord, ShiftSnapshot, ShiftTransferDetail } from "./types";

export const shiftStorageKey = "la-elotiza:shifts:v1";

interface OpenShift {
  id: string;
  startedAt: string;
  openingFundCents: number;
  revision: number;
}

interface StoredOperation {
  kind: "open" | "close";
  signature: string;
  result: OpenShift | ShiftCloseRecord;
}

interface ShiftStore {
  version: 1;
  open: OpenShift | null;
  closes: ShiftCloseRecord[];
  operations: Record<string, StoredOperation>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isOpen(value: unknown): value is OpenShift {
  return isRecord(value) && typeof value.id === "string" && typeof value.startedAt === "string"
    && Number.isFinite(Date.parse(value.startedAt)) && isAmount(value.openingFundCents)
    && Number.isSafeInteger(value.revision) && Number(value.revision) > 0;
}

function isStoredSale(value: unknown): value is Sale {
  if (!isRecord(value) || typeof value.orderId !== "string" || !isAmount(value.totalCents)
    || typeof value.paidAt !== "string" || !Number.isFinite(Date.parse(value.paidAt))) return false;
  if (value.method === "transfer") return typeof value.concept === "string";
  return value.method === "cash" && isAmount(value.receivedCents) && isAmount(value.changeCents)
    && value.receivedCents - value.totalCents === value.changeCents;
}

function isTransferDetail(value: unknown): value is ShiftTransferDetail {
  return isRecord(value) && typeof value.orderId === "string" && typeof value.folio === "string"
    && typeof value.customerName === "string" && typeof value.concept === "string"
    && isAmount(value.totalCents) && typeof value.paidAt === "string"
    && Number.isFinite(Date.parse(value.paidAt));
}

function isClose(value: unknown): value is ShiftCloseRecord {
  if (!(isRecord(value) && typeof value.id === "string" && typeof value.shiftId === "string"
    && typeof value.startedAt === "string" && Number.isFinite(Date.parse(value.startedAt))
    && typeof value.closedAt === "string" && Number.isFinite(Date.parse(value.closedAt))
    && isAmount(value.openingFundCents) && isAmount(value.countedCashCents)
    && Number.isSafeInteger(value.varianceCents) && isRecord(value.totals)
    && isAmount(value.totals.saleCount) && isAmount(value.totals.totalSalesCents)
    && isAmount(value.totals.cashSalesCents) && isAmount(value.totals.transferSalesCents)
    && isAmount(value.totals.expectedCashCents)
    && Array.isArray(value.sales) && value.sales.every(isStoredSale)
    && Array.isArray(value.transferSales) && value.transferSales.every(isTransferDetail)
    && value.totals.saleCount === value.sales.length
    && value.totals.totalSalesCents === value.totals.cashSalesCents + value.totals.transferSalesCents
    && value.totals.expectedCashCents === value.openingFundCents + value.totals.cashSalesCents
    && value.varianceCents === value.countedCashCents - value.totals.expectedCashCents
    && new Set(value.sales.map((sale: Sale) => sale.orderId)).size === value.sales.length
    && value.transferSales.length === value.sales.filter((sale: Sale) => sale.method === "transfer").length)) return false;
  const sales = value.sales as Sale[];
  const rows = value.transferSales as ShiftTransferDetail[];
  try {
    const expected = reconcileSales(sales, value.openingFundCents as number);
    if (expected.saleCount !== value.totals.saleCount
      || expected.totalSalesCents !== value.totals.totalSalesCents
      || expected.cashSalesCents !== value.totals.cashSalesCents
      || expected.transferSalesCents !== value.totals.transferSalesCents
      || expected.expectedCashCents !== value.totals.expectedCashCents) return false;
  } catch { return false; }
  return rows.every((row) => sales.some((sale) => sale.method === "transfer"
    && sale.orderId === row.orderId && sale.concept === row.concept
    && sale.totalCents === row.totalCents && sale.paidAt === row.paidAt));
}

function readStore(): ShiftStore {
  if (typeof window === "undefined") return { version: 1, open: null, closes: [], operations: {} };
  let raw: string | null;
  try { raw = window.localStorage.getItem(shiftStorageKey); }
  catch { throw new Error("No se pudo leer el registro de turnos de este dispositivo."); }
  if (!raw) return { version: 1, open: null, closes: [], operations: {} };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("El registro de turnos de este dispositivo es inválido."); }
  if (!isRecord(parsed) || parsed.version !== 1 || !(parsed.open === null || isOpen(parsed.open))
    || !Array.isArray(parsed.closes) || !parsed.closes.every(isClose) || !isRecord(parsed.operations)
    || !Object.values(parsed.operations).every((value) => isRecord(value)
      && (value.kind === "open" || value.kind === "close") && typeof value.signature === "string"
      && (value.kind === "open" ? isOpen(value.result) : isClose(value.result)))) {
    throw new Error("El registro de turnos de este dispositivo es inválido.");
  }
  const closes = parsed.closes as ShiftCloseRecord[];
  const parsedOpen = parsed.open as OpenShift | null;
  const closedSaleIds = closes.flatMap((close) => close.sales.map((sale) => sale.orderId));
  if (new Set(closes.map((close) => close.id)).size !== closes.length
    || new Set(closes.map((close) => close.shiftId)).size !== closes.length
    || new Set(closedSaleIds).size !== closedSaleIds.length
    || (parsedOpen && closes.some((close) => close.shiftId === parsedOpen.id))) {
    throw new Error("El registro de turnos de este dispositivo es inconsistente.");
  }
  return parsed as unknown as ShiftStore;
}

function writeStore(store: ShiftStore): void {
  if (typeof window === "undefined") throw new Error("El corte de demostración requiere un navegador.");
  try { window.localStorage.setItem(shiftStorageKey, JSON.stringify(store)); }
  catch { throw new Error("No se pudo guardar el corte en este dispositivo."); }
}

function unclosedSales(sales: Sale[], store: ShiftStore): Sale[] {
  const closedIds = new Set(store.closes.flatMap((close) => close.sales.map((sale) => sale.orderId)));
  return sales.filter((sale) => !closedIds.has(sale.orderId));
}

function transferRows(sales: Sale[], orders: KitchenOrder[]): ShiftTransferDetail[] {
  return sales.filter((sale) => sale.method === "transfer").map((sale) => {
    if (sale.method !== "transfer") throw new Error("La venta por transferencia es inválida.");
    const order = orders.find((candidate) => candidate.id === sale.orderId);
    if (!order || !order.comanda) throw new Error("No se encontró la orden de una transferencia.");
    return {
      orderId: sale.orderId, folio: order.folio, customerName: order.comanda.customerName,
      concept: sale.concept, totalCents: sale.totalCents, paidAt: sale.paidAt,
    };
  });
}

async function snapshotFor(store: ShiftStore): Promise<ShiftSnapshot> {
  const [allSales, orders] = await Promise.all([listSales(), listOrders()]);
  const sales = unclosedSales(allSales, store);
  const fund = store.open?.openingFundCents ?? null;
  return {
    id: store.open?.id ?? null, revision: store.open?.revision ?? 0,
    startedAt: store.open?.startedAt ?? null, openingFundCents: fund,
    sales, transferSales: transferRows(sales, orders), totals: reconcileSales(sales, fund),
    lastClose: store.closes.at(-1) ?? null,
    closeHistory: [...store.closes].reverse(),
  };
}

export async function getMockShiftSnapshot(): Promise<ShiftSnapshot> {
  return structuredClone(await snapshotFor(readStore()));
}

export async function openMockShift(input: OpenShiftInput, clock: () => Date = () => new Date()): Promise<ShiftSnapshot> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  requireAmountCents(input.openingFundCents, "El fondo");
  const store = readStore();
  const signature = JSON.stringify({ openingFundCents: input.openingFundCents });
  const previous = store.operations[input.requestId];
  if (previous) {
    if (previous.kind !== "open" || previous.signature !== signature) throw new Error("El identificador de operación ya se usó para otra solicitud.");
    if (!store.open || !isOpen(previous.result) || store.open.id !== previous.result.id) {
      throw new Error("Ese turno ya fue cerrado.");
    }
    return getMockShiftSnapshot();
  }
  if (store.open) throw new Error("Ya hay un turno abierto. Actualiza la pantalla.");
  if (input.expectedRevision !== 0) throw new Error("El turno cambió. Actualiza la pantalla.");
  const sales = unclosedSales(await listSales(), store);
  const startedAt = sales.length ? sales.map((sale) => sale.paidAt).sort()[0] : clock().toISOString();
  const open: OpenShift = { id: crypto.randomUUID(), startedAt, openingFundCents: input.openingFundCents, revision: 1 };
  const next: ShiftStore = {
    ...store, open,
    operations: { ...store.operations, [input.requestId]: { kind: "open", signature, result: open } },
  };
  writeStore(next);
  return structuredClone(await snapshotFor(next));
}

export async function closeMockShift(input: CloseShiftInput, clock: () => Date = () => new Date()): Promise<ShiftCloseRecord> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  requireAmountCents(input.countedCashCents, "El efectivo contado");
  const store = readStore();
  const signature = JSON.stringify({ shiftId: input.shiftId, countedCashCents: input.countedCashCents });
  const previous = store.operations[input.requestId];
  if (previous) {
    if (previous.kind !== "close" || previous.signature !== signature || !isClose(previous.result)) {
      throw new Error("El identificador de operación ya se usó para otra solicitud.");
    }
    return structuredClone(previous.result);
  }
  if (!store.open || store.open.id !== input.shiftId) throw new Error("El turno ya no está abierto.");
  if (store.open.revision !== input.expectedRevision) throw new Error("El turno cambió. Actualiza la pantalla.");
  const snapshot = await snapshotFor(store);
  if (salesSignature(snapshot.sales) !== input.expectedSalesSignature) {
    throw new Error("Las ventas del turno cambiaron. Actualiza la pantalla antes de cerrar.");
  }
  const totals = snapshot.totals;
  if (totals.expectedCashCents === null) throw new Error("Registra el fondo de caja antes de cerrar.");
  const record: ShiftCloseRecord = {
    id: crypto.randomUUID(), shiftId: store.open.id, startedAt: store.open.startedAt, closedAt: clock().toISOString(),
    openingFundCents: store.open.openingFundCents, countedCashCents: input.countedCashCents,
    varianceCents: varianceCents(input.countedCashCents, totals.expectedCashCents),
    totals: { ...totals, expectedCashCents: totals.expectedCashCents },
    sales: structuredClone(snapshot.sales), transferSales: structuredClone(snapshot.transferSales),
  };
  writeStore({
    ...store, open: null, closes: [...store.closes, record],
    operations: { ...store.operations, [input.requestId]: { kind: "close", signature, result: record } },
  });
  return structuredClone(record);
}
