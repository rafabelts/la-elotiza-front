import { describe, expect, it } from "vitest";
import { isOrderActiveForPreparation, preparationProgress } from "./preparation-rules";
import type { KitchenOrder } from "./types";

function order(overrides: Partial<KitchenOrder> = {}): KitchenOrder {
  const productSnapshot: KitchenOrder["draft"]["lines"][number]["productSnapshot"] = {
    id: "agua", categoryId: "bebidas", allowsSpecialInstructions: false, name: "Agua natural",
    description: "", basePriceCents: 250, optionGroups: [],
  };
  const line = (id: string) => ({ id, productId: "agua", productSnapshot, selection: {}, quantity: 4, note: "" });
  const draft = { customerName: "Ana", lines: [line("one"), line("two")] };
  return {
    id: "order-1", folio: "#1", status: "preparing", revision: 1, draft,
    comanda: { customerName: "Ana", lines: draft.lines, totalCents: 1000, revision: 1, confirmedAt: "2026-01-01T00:00:00.000Z" },
    sale: null, preparedLineIds: [], deliveredAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ...overrides,
  };
}

describe("preparation rules", () => {
  it("counts prepared order lines, not the quantity within each line", () => {
    expect(preparationProgress(order({ preparedLineIds: ["one"] }))).toEqual({ preparedCount: 1, totalCount: 2 });
  });

  it("ignores stale prepared ids and supports pre-migration orders", () => {
    expect(preparationProgress(order({ preparedLineIds: ["removed"], comanda: null }))).toEqual({ preparedCount: 0, totalCount: 0 });
    expect(preparationProgress(order({ preparedLineIds: undefined }))).toEqual({ preparedCount: 0, totalCount: 2 });
  });

  it("includes only confirmed, non-cancelled, undelivered orders in preparation", () => {
    expect(isOrderActiveForPreparation(order())).toBe(true);
    expect(isOrderActiveForPreparation(order({ status: "cancelled" }))).toBe(false);
    expect(isOrderActiveForPreparation(order({ status: "closed", deliveredAt: "2026-01-01T01:00:00.000Z" }))).toBe(false);
    expect(isOrderActiveForPreparation(order({ comanda: null }))).toBe(false);
  });
});
