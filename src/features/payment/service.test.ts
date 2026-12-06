import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { cancelMockOrder, confirmMockOrder, listMockOrders, listMockSales, orderStorageKey, payCashMockOrder } from "@/features/order/mock-service";
import type { DraftOrder } from "@/features/order/types";

async function draft(): Promise<DraftOrder> {
  const catalog = await readMockCatalog();
  return setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 2, note: "" }, "water"), "Ana");
}

beforeEach(() => window.localStorage.clear());

describe("cash sale persistence", () => {
  it("atomically records one dated sale, replays ambiguous responses, and locks the order", async () => {
    const currentDraft = await draft();
    const prepared = await confirmMockOrder({ draft: currentDraft, requestId: "confirm" });
    const payment = { orderId: prepared.id, expectedRevision: prepared.revision,
      receivedCents: 5000, requestId: "payment" };
    const paid = await payCashMockOrder(payment, () => new Date("2026-12-01T11:23:00.000Z"));
    expect(paid).toMatchObject({ id: prepared.id, folio: prepared.folio, status: "closed", revision: 2,
      sale: { method: "cash", totalCents: 3000, receivedCents: 5000, changeCents: 2000,
        paidAt: "2026-12-01T11:23:00.000Z" } });
    expect(await listMockSales()).toEqual([paid.sale]);
    expect(await payCashMockOrder({ ...payment, expectedRevision: 2 })).toEqual(paid);
    expect(await listMockSales()).toHaveLength(1);
    await expect(payCashMockOrder({ ...payment, requestId: "another-payment", expectedRevision: 2 })).rejects.toThrow(/cobrada/);
    await expect(confirmMockOrder({ draft: currentDraft, orderId: prepared.id, expectedRevision: 2, requestId: "edit" })).rejects.toThrow(/cerrada/);
    await expect(cancelMockOrder({ draft: currentDraft, orderId: prepared.id, expectedRevision: 2, requestId: "cancel" })).rejects.toThrow(/cerrada/);
    expect((await listMockOrders()).filter((order) => order.status === "closed")).toHaveLength(1);
  });

  it("rejects underpayment, stale revisions, and cancelled orders without a sale", async () => {
    const currentDraft = await draft();
    const prepared = await confirmMockOrder({ draft: currentDraft, requestId: "confirm" });
    await expect(payCashMockOrder({ orderId: prepared.id, expectedRevision: 1,
      receivedCents: 2999, requestId: "underpaid" })).rejects.toThrow(/menor/);
    await expect(payCashMockOrder({ orderId: prepared.id, expectedRevision: 0,
      receivedCents: 3000, requestId: "stale" })).rejects.toThrow(/cambió/);
    const cancelled = await cancelMockOrder({ draft: currentDraft, orderId: prepared.id, expectedRevision: 1,
      requestId: "cancel" });
    await expect(payCashMockOrder({ orderId: cancelled.id, expectedRevision: cancelled.revision,
      receivedCents: 3000, requestId: "cancelled-payment" })).rejects.toThrow(/cancelada/);
    expect(await listMockSales()).toEqual([]);
  });

  it("leaves an order unpaid if the storage write fails", async () => {
    const prepared = await confirmMockOrder({ draft: await draft(), requestId: "confirm" });
    const original = Storage.prototype.setItem;
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      await expect(payCashMockOrder({ orderId: prepared.id, expectedRevision: 1,
        receivedCents: 3000, requestId: "failed-payment" })).rejects.toThrow(/guardar/);
    } finally {
      write.mockRestore();
      Storage.prototype.setItem = original;
    }
    expect((await listMockOrders())[0]).toMatchObject({ status: "preparing", sale: null });
    expect(await listMockSales()).toEqual([]);
  });

  it("reads milestone 4 records without a sale and refuses inconsistent sale records", async () => {
    const prepared = await confirmMockOrder({ draft: await draft(), requestId: "confirm" });
    const stored = JSON.parse(window.localStorage.getItem(orderStorageKey) ?? "{}") as {
      orders: Record<string, unknown>[]; sales: unknown[]; operations: Record<string, unknown>;
    };
    stored.orders[0] = { ...stored.orders[0], sale: undefined };
    stored.sales = [];
    window.localStorage.setItem(orderStorageKey, JSON.stringify(stored));
    expect((await listMockOrders())[0]).toMatchObject({ id: prepared.id, sale: null });
    const paid = await payCashMockOrder({ orderId: prepared.id, expectedRevision: 1,
      receivedCents: 3000, requestId: "payment" });
    expect((await listMockSales())[0]).toEqual(paid.sale);
    const broken = JSON.parse(window.localStorage.getItem(orderStorageKey) ?? "{}") as { sales: unknown[] };
    broken.sales = [];
    window.localStorage.setItem(orderStorageKey, JSON.stringify(broken));
    await expect(listMockOrders()).rejects.toThrow(/inconsistente/);
  });
});
