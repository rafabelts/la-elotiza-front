import type { KitchenOrder } from "./types";

export interface PreparationProgress {
  preparedCount: number;
  totalCount: number;
}

// Progress counts confirmed lines, not units within a line.
export function preparationProgress(order: KitchenOrder): PreparationProgress {
  const lines = order.comanda?.lines ?? [];
  const prepared = new Set(order.preparedLineIds ?? []);
  return {
    preparedCount: lines.filter((line) => prepared.has(line.id)).length,
    totalCount: lines.length,
  };
}

export function isOrderActiveForPreparation(order: KitchenOrder): boolean {
  return order.comanda !== null && order.status !== "cancelled" && !order.deliveredAt;
}
