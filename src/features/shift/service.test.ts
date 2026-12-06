import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { cancelMockOrder, confirmMockOrder, payCashMockOrder, payTransferMockOrder } from "@/features/order/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { salesSignature } from "./rules";
import { closeMockShift, getMockShiftSnapshot, openMockShift, shiftStorageKey } from "./mock-service";

async function newOrder(name: string, requestId: string) {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, requestId), name);
  return { draft, order: await confirmMockOrder({ draft, requestId: `confirm-${requestId}` }) };
}

async function closeCurrent(countedCashCents: number, requestId: string) {
  const snapshot = await getMockShiftSnapshot();
  if (!snapshot.id) throw new Error("Expected an open shift");
  return closeMockShift({ shiftId: snapshot.id, expectedRevision: snapshot.revision,
    expectedSalesSignature: salesSignature(snapshot.sales), countedCashCents, requestId });
}

beforeEach(() => window.localStorage.clear());

describe("shift mock service", () => {
  it("aggregates paid cash and transfer orders, excludes cancellation, and snapshots transfer details", async () => {
    const cash = await newOrder("Ana", "cash");
    const transfer = await newOrder("Beto", "transfer");
    const cancelled = await newOrder("Celia", "cancel");
    await payCashMockOrder({ orderId: cash.order.id, expectedRevision: 1, receivedCents: 5000, requestId: "pay-cash" });
    await payTransferMockOrder({ orderId: transfer.order.id, expectedRevision: 1, requestId: "pay-transfer" });
    await cancelMockOrder({ draft: cancelled.draft, orderId: cancelled.order.id, expectedRevision: 1, requestId: "cancel" });
    const opened = await openMockShift({ openingFundCents: 500, expectedRevision: 0, requestId: "open" });
    expect(opened.totals.saleCount).toBe(2);
    expect(opened.totals.totalSalesCents).toBe(opened.totals.cashSalesCents + opened.totals.transferSalesCents);
    expect(opened.totals.expectedCashCents).toBe(500 + opened.totals.cashSalesCents);
    expect(opened.transferSales).toEqual([expect.objectContaining({ customerName: "Beto", folio: transfer.order.folio,
      concept: `LE-${transfer.order.folio.slice(1)}` })]);
    const close = await closeCurrent(opened.totals.expectedCashCents ?? 0, "close");
    expect(close.varianceCents).toBe(0);
    expect(close.sales.map((sale) => sale.orderId)).not.toContain(cancelled.order.id);
    expect(close.transferSales).toEqual(opened.transferSales);
    expect((await getMockShiftSnapshot()).lastClose).toEqual(close);
  });

  it("starts the next shift with only sales not captured by the prior close", async () => {
    const first = await newOrder("Ana", "first");
    await payCashMockOrder({ orderId: first.order.id, expectedRevision: 1, receivedCents: 5000, requestId: "pay-first" });
    await openMockShift({ openingFundCents: 0, expectedRevision: 0, requestId: "open-first" });
    const priorClose = await closeCurrent(1500, "close-first");
    expect(priorClose.sales).toHaveLength(1);
    const second = await newOrder("Beto", "second");
    await payTransferMockOrder({ orderId: second.order.id, expectedRevision: 1, requestId: "pay-second" });
    const next = await openMockShift({ openingFundCents: 0, expectedRevision: 0, requestId: "open-second" });
    expect(next.sales.map((sale) => sale.orderId)).toEqual([second.order.id]);
    expect(next.totals.expectedCashCents).toBe(0);
    expect(next.lastClose?.id).toBe(priorClose.id);
  });

  it("rejects stale ledger, invalid count, duplicate close, and mismatched replay", async () => {
    const opened = await openMockShift({ openingFundCents: 0, expectedRevision: 0, requestId: "open" });
    if (!opened.id) throw new Error("Expected open shift");
    const base = { shiftId: opened.id, expectedRevision: opened.revision, expectedSalesSignature: salesSignature(opened.sales), requestId: "close" };
    await expect(closeMockShift({ ...base, countedCashCents: -1 })).rejects.toThrow();
    const paid = await newOrder("Ana", "late");
    await payCashMockOrder({ orderId: paid.order.id, expectedRevision: 1, receivedCents: 5000, requestId: "pay-late" });
    await expect(closeMockShift({ ...base, countedCashCents: 0 })).rejects.toThrow(/ventas.*cambiaron/i);
    const current = await getMockShiftSnapshot();
    const close = await closeMockShift({ ...base, expectedSalesSignature: salesSignature(current.sales), countedCashCents: 1500 });
    expect(await closeMockShift({ ...base, expectedSalesSignature: salesSignature(current.sales), countedCashCents: 1500 })).toEqual(close);
    await expect(closeMockShift({ ...base, expectedSalesSignature: salesSignature(current.sales), countedCashCents: 0 })).rejects.toThrow(/identificador/);
    await expect(closeMockShift({ ...base, expectedSalesSignature: salesSignature(current.sales), countedCashCents: 1500, requestId: "second" })).rejects.toThrow(/abierto/);
  });

  it("retains an open shift after a failed close write and rejects corrupted saved totals", async () => {
    await openMockShift({ openingFundCents: 0, expectedRevision: 0, requestId: "open" });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try { await expect(closeCurrent(0, "failed")).rejects.toThrow(/guardar/); }
    finally { write.mockRestore(); }
    expect((await getMockShiftSnapshot()).id).toBeTruthy();
    expect((await getMockShiftSnapshot()).lastClose).toBeNull();
    const close = await closeCurrent(0, "retry");
    const raw = JSON.parse(window.localStorage.getItem(shiftStorageKey) ?? "{}");
    raw.closes[0].totals.totalSalesCents = 1;
    window.localStorage.setItem(shiftStorageKey, JSON.stringify(raw));
    await expect(getMockShiftSnapshot()).rejects.toThrow(/invalido|inválido|inconsistente/);
    expect(close.totals.totalSalesCents).toBe(0);
  });
});
