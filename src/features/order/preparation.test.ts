import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "./rules";
import { isOrderActiveForPreparation, preparationProgress } from "./preparation-rules";
import { cancelMockOrder, confirmMockOrder, deliverMockOrder, listMockOrders, listMockSales, orderStorageKey, payCashMockOrder, setLinePreparedMockOrder } from "./mock-service";

async function orderWithTwoLines() {
  const catalog = await readMockCatalog();
  let draft = setCustomerName(createDraft(), "Ana");
  draft = addDraftLine(draft, catalog, { productId: "agua", selection: {}, quantity: 2, note: "" }, "water");
  draft = addDraftLine(draft, catalog, { productId: "agua", selection: {}, quantity: 1, note: "Sin hielo" }, "water-2");
  const order = await confirmMockOrder({ draft, requestId: "confirm" });
  return { order, draft };
}

beforeEach(() => window.localStorage.clear());

describe("preparation and delivery mock contract", () => {
  it("persists line toggles and resets progress after the confirmed order changes", async () => {
    const { order, draft } = await orderWithTwoLines();
    expect(preparationProgress(order)).toEqual({ preparedCount: 0, totalCount: 2 });
    const ready = await setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 1, requestId: "ready" });
    expect(preparationProgress(ready)).toEqual({ preparedCount: 1, totalCount: 2 });
    expect((await listMockOrders())[0].preparedLineIds).toEqual(["water"]);
    const undone = await setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: false, expectedRevision: 2, requestId: "undo" });
    expect(preparationProgress(undone)).toEqual({ preparedCount: 0, totalCount: 2 });
    const readyAgain = await setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 3, requestId: "ready-again" });
    const revised = await confirmMockOrder({ draft: { ...draft, lines: [{ ...draft.lines[0], note: "Cambio" }, draft.lines[1]] }, orderId: order.id, expectedRevision: readyAgain.revision, requestId: "reconfirm" });
    expect(revised.preparedLineIds).toEqual([]);
    expect(preparationProgress(revised)).toEqual({ preparedCount: 0, totalCount: 2 });
  });

  it("requires payment for delivery, preserves sale/progress, and accepts partial preparation", async () => {
    const { order } = await orderWithTwoLines();
    await expect(deliverMockOrder({ orderId: order.id, expectedRevision: 1, requestId: "unpaid" })).rejects.toThrow(/Cobra/);
    const ready = await setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 1, requestId: "ready" });
    const paid = await payCashMockOrder({ orderId: order.id, expectedRevision: ready.revision, receivedCents: 5000, requestId: "pay" });
    expect(paid.preparedLineIds).toEqual(["water"]);
    expect(isOrderActiveForPreparation(paid)).toBe(true);
    const delivered = await deliverMockOrder({ orderId: order.id, expectedRevision: paid.revision, requestId: "deliver" });
    expect(delivered.status).toBe("closed");
    expect(delivered.sale).toEqual(paid.sale);
    expect(delivered.deliveredAt).toBeTruthy();
    expect(delivered.preparedLineIds).toEqual(["water"]);
    expect(isOrderActiveForPreparation(delivered)).toBe(false);
    expect(await listMockSales()).toHaveLength(1);
    await expect(setLinePreparedMockOrder({ orderId: order.id, lineId: "water-2", prepared: true, expectedRevision: delivered.revision, requestId: "late" })).rejects.toThrow(/entregada/);
  });

  it("rejects stale/invalid mutations and replays each request only once", async () => {
    const { order } = await orderWithTwoLines();
    await expect(setLinePreparedMockOrder({ orderId: order.id, lineId: "missing", prepared: true, expectedRevision: 1, requestId: "missing" })).rejects.toThrow(/pertenece/);
    const ready = await setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 1, requestId: "ready" });
    expect(await setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 1, requestId: "ready" })).toEqual(ready);
    await expect(setLinePreparedMockOrder({ orderId: order.id, lineId: "water-2", prepared: true, expectedRevision: 1, requestId: "stale" })).rejects.toThrow(/cambió/);
    await expect(setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: false, expectedRevision: 2, requestId: "ready" })).rejects.toThrow(/operación/);
    const paid = await payCashMockOrder({ orderId: order.id, expectedRevision: 2, receivedCents: 5000, requestId: "pay" });
    const input = { orderId: order.id, expectedRevision: paid.revision, requestId: "deliver" };
    const delivered = await deliverMockOrder(input);
    expect(await deliverMockOrder(input)).toEqual(delivered);
    await expect(deliverMockOrder({ ...input, requestId: "again", expectedRevision: delivered.revision })).rejects.toThrow(/entregada/);
  });

  it("normalizes old records and leaves failed writes unpersisted", async () => {
    const { order } = await orderWithTwoLines();
    const raw = JSON.parse(window.localStorage.getItem(orderStorageKey) ?? "{}");
    delete raw.orders[0].preparedLineIds;
    delete raw.orders[0].deliveredAt;
    window.localStorage.setItem(orderStorageKey, JSON.stringify(raw));
    expect((await listMockOrders())[0]).toMatchObject({ preparedLineIds: [], deliveredAt: null });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      await expect(setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 1, requestId: "failed" })).rejects.toThrow(/guardar/);
    } finally { write.mockRestore(); }
    expect((await listMockOrders())[0].preparedLineIds).toEqual([]);
  });

  it("keeps cancelled orders out of active preparation and delivery", async () => {
    const { order, draft } = await orderWithTwoLines();
    const cancelled = await cancelMockOrder({ draft, orderId: order.id, expectedRevision: 1, requestId: "cancel" });
    expect(isOrderActiveForPreparation(cancelled)).toBe(false);
    await expect(setLinePreparedMockOrder({ orderId: order.id, lineId: "water", prepared: true, expectedRevision: 2, requestId: "ready" })).rejects.toThrow(/cancelada/);
    await expect(deliverMockOrder({ orderId: order.id, expectedRevision: 2, requestId: "deliver" })).rejects.toThrow(/cancelada/);
  });
});
