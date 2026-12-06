import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "./rules";
import { hasUnconfirmedChanges, validateConfirmableDraft } from "./lifecycle-rules";
import { cancelMockOrder, confirmMockOrder, listMockOrders, orderStorageKey, payTransferMockOrder } from "./mock-service";
import type { DraftOrder } from "./types";
import { transferConceptForOrder } from "@/features/payment/rules";

async function validDraft(): Promise<DraftOrder> {
  const catalog = await readMockCatalog();
  return setCustomerName(addDraftLine(createDraft(), catalog, {
    productId: "esq", selection: { size: ["9 oz"], extras: ["tocino"] }, quantity: 2, note: "Poco limón",
  }, "line-1"), " Ana ");
}

beforeEach(() => window.localStorage.clear());

describe("order lifecycle and provisional store", () => {
  it("resets the sequence at Mexico City midnight, even when UTC changes on a different boundary", async () => {
    const draft = await validDraft();
    const beforeUtcMidnight = await confirmMockOrder({ draft, requestId: "mx-day-1" },
      () => new Date("2025-12-31T23:59:00.000Z"));
    const afterUtcMidnight = await confirmMockOrder({ draft, requestId: "mx-day-2" },
      () => new Date("2026-01-01T00:01:00.000Z"));
    const beforeMexicoMidnight = await confirmMockOrder({ draft, requestId: "mx-day-3" },
      () => new Date("2026-01-01T05:59:59.000Z"));
    const afterMexicoMidnight = await confirmMockOrder({ draft, requestId: "mx-day-4" },
      () => new Date("2026-01-01T06:00:00.000Z"));
    const nextOnNewDay = await confirmMockOrder({ draft, requestId: "mx-day-5" },
      () => new Date("2026-01-01T06:01:00.000Z"));

    expect([beforeUtcMidnight.folio, afterUtcMidnight.folio, beforeMexicoMidnight.folio,
      afterMexicoMidnight.folio, nextOnNewDay.folio]).toEqual([
      "#20251231-0001", "#20251231-0002", "#20251231-0003", "#20260101-0001", "#20260101-0002",
    ]);
    expect(await confirmMockOrder({ draft, requestId: "mx-day-2" },
      () => new Date("2026-01-02T06:00:00.000Z"))).toEqual(afterUtcMidnight);
  });

  it("rejects invalid confirmation input and keeps a unique comanda with details", async () => {
    const draft = await validDraft();
    expect(() => validateConfirmableDraft({ ...draft, customerName: "  " })).toThrow(/nombre/);
    expect(() => validateConfirmableDraft({ ...draft, lines: [] })).toThrow(/producto/);
    const clock = () => new Date("2026-01-01T12:00:00.000Z");
    const first = await confirmMockOrder({ draft, requestId: "confirm-1" }, clock);
    const second = await confirmMockOrder({ draft, requestId: "confirm-2" }, clock);
    expect(first.id).not.toBe(second.id);
    expect([first.folio, second.folio]).toEqual(["#20260101-0001", "#20260101-0002"]);
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(second.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(first.comanda).toMatchObject({ customerName: "Ana", totalCents: 16000, revision: 1,
      lines: [{ quantity: 2, note: "Poco limón", selection: { size: ["9 oz"], extras: ["tocino"] } }] });
    expect(await listMockOrders()).toHaveLength(2);
  });

  it("replays the same request only once and rejects reuse with changed data", async () => {
    const draft = await validDraft();
    const input = { draft, requestId: "same-request" };
    const first = await confirmMockOrder(input);
    expect(await confirmMockOrder(input)).toEqual(first);
    expect(await listMockOrders()).toHaveLength(1);
    await expect(confirmMockOrder({ ...input, draft: { ...draft, customerName: "Beto" } })).rejects.toThrow(/operación/);
  });

  it("keeps a dated folio through edits and payment, and assigns cancellation on its own business day", async () => {
    const draft = await validDraft();
    const first = await confirmMockOrder({ draft, requestId: "folio-confirm" }, () => new Date("2026-01-01T05:59:00.000Z"));
    const edited = { ...draft, customerName: "Rafa", lines: [{ ...draft.lines[0], quantity: 1 }] };
    const revised = await confirmMockOrder({ draft: edited, orderId: first.id, expectedRevision: 1, requestId: "folio-edit" }, () => new Date("2026-01-01T06:01:00.000Z"));
    const paid = await payTransferMockOrder({ orderId: first.id, expectedRevision: 2, requestId: "folio-pay" }, () => new Date("2026-01-02T06:01:00.000Z"));
    const cancelled = await cancelMockOrder({ draft, requestId: "folio-cancel" }, () => new Date("2026-01-01T06:02:00.000Z"));
    expect([first.folio, revised.folio, paid.folio, cancelled.folio]).toEqual(["#20251231-0001", "#20251231-0001", "#20251231-0001", "#20260101-0001"]);
    expect(paid.sale).toMatchObject({ method: "transfer", concept: transferConceptForOrder(first.folio) });
    expect(await listMockOrders()).toHaveLength(2);
  });

  it("maps legacy UUID folios consistently without changing order IDs or transfer concepts", async () => {
    const draft = await validDraft();
    const firstInput = { draft, requestId: "legacy-first" };
    const first = await confirmMockOrder(firstInput);
    await payTransferMockOrder({ orderId: first.id, expectedRevision: 1, requestId: "legacy-pay" });
    const second = await confirmMockOrder({ draft, requestId: "legacy-second" });
    const stored = JSON.parse(window.localStorage.getItem(orderStorageKey) ?? "") as {
      orders: Array<{ id: string; folio: string; createdAt: string; sale: { concept: string } | null }>;
      sales: Array<{ concept: string }>;
      operations: Record<string, { orderId: string; result: { folio: string; sale: { concept: string } | null } }>;
    };
    for (const order of stored.orders) {
      order.folio = `#${order.id}`;
      order.createdAt = order.id === first.id ? "2026-01-01T00:00:00.000Z" : "2026-01-02T00:00:00.000Z";
      if (order.sale) order.sale.concept = `LE-${order.id}`;
    }
    stored.sales[0].concept = `LE-${first.id}`;
    for (const operation of Object.values(stored.operations)) {
      operation.result.folio = `#${operation.orderId}`;
      if (operation.result.sale) operation.result.sale.concept = `LE-${operation.orderId}`;
    }
    window.localStorage.setItem(orderStorageKey, JSON.stringify(stored));

    const migrated = await listMockOrders();
    expect(migrated.find((order) => order.id === first.id)?.folio).toBe("#20251231-0001");
    expect(migrated.find((order) => order.id === second.id)?.folio).toBe("#20260101-0001");
    expect(migrated.find((order) => order.id === first.id)?.sale).toMatchObject({ concept: `LE-${first.id}` });
    expect(await confirmMockOrder(firstInput)).toMatchObject({ id: first.id, folio: "#20251231-0001" });
    expect(await payTransferMockOrder({ orderId: first.id, expectedRevision: 1, requestId: "legacy-pay" }))
      .toMatchObject({ id: first.id, folio: "#20251231-0001", sale: { concept: `LE-${first.id}` } });
    const third = await confirmMockOrder({ draft, requestId: "after-legacy" }, () => new Date("2026-01-02T00:01:00.000Z"));
    expect(third.folio).toBe("#20260101-0002");
    expect((await listMockOrders()).map((order) => order.folio)).toEqual(["#20251231-0001", "#20260101-0001", "#20260101-0002"]);
  });

  it("allocates beyond existing numeric folios when legacy and current records coexist", async () => {
    const draft = await validDraft();
    const clock = () => new Date("2026-01-01T12:00:00.000Z");
    const older = await confirmMockOrder({ draft, requestId: "mixed-older" }, clock);
    const current = await confirmMockOrder({ draft, requestId: "mixed-current" }, clock);
    const stored = JSON.parse(window.localStorage.getItem(orderStorageKey) ?? "") as {
      orders: Array<{ id: string; folio: string }>;
      operations: Record<string, { orderId: string; result: { folio: string } }>;
    };
    for (const order of stored.orders) {
      if (order.id === older.id) order.folio = "#0007";
    }
    for (const operation of Object.values(stored.operations)) {
      if (operation.orderId === older.id) operation.result.folio = "#0007";
    }
    window.localStorage.setItem(orderStorageKey, JSON.stringify(stored));

    const normalized = await listMockOrders();
    expect(normalized.find((order) => order.id === current.id)?.folio).toBe("#20260101-0002");
    expect(normalized.find((order) => order.id === older.id)?.folio).toBe("#20260101-0003");
    const next = await confirmMockOrder({ draft, requestId: "mixed-next" }, clock);
    expect(next.folio).toBe("#20260101-0004");
    expect(await confirmMockOrder({ draft, requestId: "mixed-older" }, clock)).toMatchObject({
      id: older.id, folio: "#20260101-0003",
    });
    expect(new Set((await listMockOrders()).map((order) => order.folio)).size).toBe(3);
  });

  it("reconfirms edited lines under one identity and rejects stale revisions", async () => {
    const draft = await validDraft();
    const first = await confirmMockOrder({ draft, requestId: "first" });
    const changed = { ...draft, lines: [{ ...draft.lines[0], quantity: 3, note: "Sin chile" }] };
    expect(hasUnconfirmedChanges(changed, first)).toBe(true);
    expect(hasUnconfirmedChanges(draft, first)).toBe(false);
    const revised = await confirmMockOrder({ draft: changed, orderId: first.id, expectedRevision: 1, requestId: "revision" });
    expect(revised).toMatchObject({ id: first.id, folio: first.folio, revision: 2,
      comanda: { revision: 2, lines: [{ quantity: 3, note: "Sin chile" }] } });
    expect(await listMockOrders()).toHaveLength(1);
    await expect(confirmMockOrder({ draft, orderId: first.id, expectedRevision: 1, requestId: "stale" })).rejects.toThrow(/cambió/);
  });

  it("records both unconfirmed and confirmed cancellations and forbids later edits", async () => {
    const draft = await validDraft();
    const cancelledDraft = await cancelMockOrder({ draft, requestId: "cancel-draft" });
    expect(cancelledDraft).toMatchObject({ status: "cancelled", comanda: null });
    const confirmed = await confirmMockOrder({ draft, requestId: "confirm" });
    const cancelledConfirmed = await cancelMockOrder({ draft, orderId: confirmed.id, expectedRevision: 1, requestId: "cancel-confirmed" });
    expect(cancelledConfirmed).toMatchObject({ id: confirmed.id, folio: confirmed.folio, status: "cancelled", revision: 2 });
    expect(cancelledConfirmed.comanda).toEqual(confirmed.comanda);
    await expect(confirmMockOrder({ draft, orderId: confirmed.id, expectedRevision: 2, requestId: "after-cancel" })).rejects.toThrow(/cancelada/);
    expect((await listMockOrders()).filter((order) => order.status === "cancelled")).toHaveLength(2);
  });

  it("reports corrupted storage and failed writes without claiming success", async () => {
    window.localStorage.setItem(orderStorageKey, "not json");
    await expect(listMockOrders()).rejects.toThrow(/leer/);
    window.localStorage.clear();
    const original = Storage.prototype.setItem;
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      await expect(confirmMockOrder({ draft: await validDraft(), requestId: "write-failure" })).rejects.toThrow(/guardar/);
    } finally {
      write.mockRestore();
      Storage.prototype.setItem = original;
    }
    expect(await listMockOrders()).toHaveLength(0);
  });
});
