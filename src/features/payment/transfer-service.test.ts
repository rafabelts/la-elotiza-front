import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { cancelMockOrder, confirmMockOrder, listMockOrders, listMockSales, orderStorageKey, payCashMockOrder, payTransferMockOrder } from "@/features/order/mock-service";
import { createSaleTicket, transferConceptForOrder } from "./rules";

async function draft(name: string) {
  const catalog = await readMockCatalog();
  return setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, `water-${name}`), name);
}

beforeEach(() => window.localStorage.clear());

describe("transfer sale persistence", () => {
  it("records one closed sale and replays a lost response without charging twice", async () => {
    const prepared = await confirmMockOrder({ draft: await draft("Ana"), requestId: "confirm-1" });
    const payment = { orderId: prepared.id, expectedRevision: prepared.revision, requestId: "transfer-1" };
    const paid = await payTransferMockOrder(payment, () => new Date("2026-12-01T12:34:00.000Z"));
    expect(paid).toMatchObject({ status: "closed", revision: 2,
      sale: { method: "transfer", orderId: prepared.id, totalCents: 1500,
        concept: transferConceptForOrder(prepared.folio), paidAt: "2026-12-01T12:34:00.000Z" } });
    expect(await listMockSales()).toEqual([paid.sale]);
    expect(await payTransferMockOrder({ ...payment, expectedRevision: 2 })).toEqual(paid);
    expect(await listMockSales()).toHaveLength(1);
    await expect(payTransferMockOrder({ ...payment, requestId: "different", expectedRevision: 2 })).rejects.toThrow(/cobrada/);
    await expect(payCashMockOrder({ orderId: paid.id, expectedRevision: 2, receivedCents: 1500, requestId: "cash-again" })).rejects.toThrow(/cobrada/);
  });

  it("keeps concepts distinct across orders and supports mixed payment records", async () => {
    const first = await confirmMockOrder({ draft: await draft("Ana"), requestId: "confirm-1" });
    const second = await confirmMockOrder({ draft: await draft("Beto"), requestId: "confirm-2" });
    const third = await confirmMockOrder({ draft: await draft("Carla"), requestId: "confirm-3" });
    const firstPaid = await payTransferMockOrder({ orderId: first.id, expectedRevision: 1, requestId: "transfer-1" });
    const secondPaid = await payTransferMockOrder({ orderId: second.id, expectedRevision: 1, requestId: "transfer-2" });
    const cashPaid = await payCashMockOrder({ orderId: third.id, expectedRevision: 1, receivedCents: 1500, requestId: "cash-3" });
    expect(firstPaid.sale?.method).toBe("transfer");
    expect(secondPaid.sale?.method).toBe("transfer");
    expect(firstPaid.sale).not.toEqual(secondPaid.sale);
    expect(new Set((await listMockSales()).filter((sale) => sale.method === "transfer").map((sale) => sale.concept)).size).toBe(2);
    expect((await listMockSales()).map((sale) => sale.method)).toEqual(["transfer", "transfer", "cash"]);
    expect(cashPaid.sale?.method).toBe("cash");
  });

  it("keeps the same daily sequence distinct across dates", async () => {
    const first = await confirmMockOrder({ draft: await draft("Ana"), requestId: "day-one" },
      () => new Date("2026-01-01T05:59:00.000Z"));
    const second = await confirmMockOrder({ draft: await draft("Beto"), requestId: "day-two" },
      () => new Date("2026-01-01T06:01:00.000Z"));
    const firstPaid = await payTransferMockOrder({ orderId: first.id, expectedRevision: 1, requestId: "pay-one" });
    const secondPaid = await payTransferMockOrder({ orderId: second.id, expectedRevision: 1, requestId: "pay-two" });
    expect(first.folio).toBe("#20251231-0001");
    expect(second.folio).toBe("#20260101-0001");
    expect(firstPaid.sale?.method).toBe("transfer");
    expect(secondPaid.sale?.method).toBe("transfer");
    expect(firstPaid.sale).toMatchObject({ concept: "LE-20251231-0001" });
    expect(secondPaid.sale).toMatchObject({ concept: "LE-20260101-0001" });
  });

  it("still reads and prints tickets for transfers paid with a legacy UUID concept", async () => {
    const prepared = await confirmMockOrder({ draft: await draft("Ana"), requestId: "legacy-confirm" });
    await payTransferMockOrder({ orderId: prepared.id, expectedRevision: 1, requestId: "legacy-pay" });
    const stored = JSON.parse(window.localStorage.getItem(orderStorageKey)!) as {
      orders: Array<{ sale: { concept: string } }>;
      sales: Array<{ concept: string }>;
    };
    stored.orders[0].sale.concept = `LE-${prepared.id}`;
    stored.sales[0].concept = `LE-${prepared.id}`;
    window.localStorage.setItem(orderStorageKey, JSON.stringify(stored));
    const [historic] = await listMockOrders();
    expect(createSaleTicket(historic)).toMatchObject({ method: "transfer", concept: `LE-${prepared.id}` });
  });

  it("rejects stale and cancelled orders without recording a sale", async () => {
    const currentDraft = await draft("Ana");
    const prepared = await confirmMockOrder({ draft: currentDraft, requestId: "confirm" });
    await expect(payTransferMockOrder({ orderId: prepared.id, expectedRevision: 0, requestId: "stale" })).rejects.toThrow(/cambió/);
    const cancelled = await cancelMockOrder({ draft: currentDraft, orderId: prepared.id, expectedRevision: 1, requestId: "cancel" });
    await expect(payTransferMockOrder({ orderId: cancelled.id, expectedRevision: 2, requestId: "cancelled-pay" })).rejects.toThrow(/cancelada/);
    expect(await listMockSales()).toEqual([]);
  });

  it("keeps the order open when the storage write fails", async () => {
    const prepared = await confirmMockOrder({ draft: await draft("Ana"), requestId: "confirm" });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      await expect(payTransferMockOrder({ orderId: prepared.id, expectedRevision: 1, requestId: "transfer" })).rejects.toThrow(/guardar/);
    } finally { write.mockRestore(); }
    expect((await listMockOrders())[0]).toMatchObject({ status: "preparing", sale: null });
    expect(await listMockSales()).toEqual([]);
  });

  it("refuses a corrupted transfer concept or duplicate sale record", async () => {
    const prepared = await confirmMockOrder({ draft: await draft("Ana"), requestId: "confirm" });
    const paid = await payTransferMockOrder({ orderId: prepared.id, expectedRevision: 1, requestId: "transfer" });
    const original = window.localStorage.getItem(orderStorageKey)!;
    const stored = JSON.parse(original) as { orders: Array<{ sale: { concept: string } }>; sales: Array<{ concept: string }> };
    stored.orders[0].sale.concept = "LE-other";
    stored.sales[0].concept = "LE-other";
    window.localStorage.setItem(orderStorageKey, JSON.stringify(stored));
    await expect(listMockOrders()).rejects.toThrow(/inválido|inconsistente/);
    window.localStorage.setItem(orderStorageKey, original);
    const duplicated = JSON.parse(original) as { sales: unknown[] };
    duplicated.sales.push(paid.sale);
    window.localStorage.setItem(orderStorageKey, JSON.stringify(duplicated));
    await expect(listMockSales()).rejects.toThrow(/inconsistente/);
  });
});
