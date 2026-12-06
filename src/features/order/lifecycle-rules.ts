import { calculateTotalPriceCents, validateConfiguration } from "@/features/catalog/rules";
import type { Comanda, DraftOrder, KitchenOrder } from "./types";

export function validateConfirmableDraft(draft: DraftOrder): number {
  if (!draft.customerName.trim()) throw new Error("Escribe el nombre del cliente antes de confirmar.");
  if (draft.lines.length === 0) throw new Error("Agrega al menos un producto antes de confirmar.");
  const ids = new Set<string>();
  let totalCents = 0;
  for (const line of draft.lines) {
    if (!line.id || ids.has(line.id) || line.productId !== line.productSnapshot.id) {
      throw new Error("La orden contiene una línea inválida.");
    }
    ids.add(line.id);
    const validation = validateConfiguration(line.productSnapshot, line.selection, line.quantity);
    if (!validation.valid) throw new Error(validation.issues[0]?.message ?? "La configuración no es válida.");
    if (typeof line.note !== "string") throw new Error("La indicación especial no es válida.");
    totalCents += calculateTotalPriceCents(line.productSnapshot, line.selection, line.quantity);
    if (!Number.isSafeInteger(totalCents)) throw new RangeError("El total excede el rango permitido.");
  }
  return totalCents;
}

function comparableDraft(draft: DraftOrder): string {
  return JSON.stringify({
    customerName: draft.customerName.trim(),
    lines: draft.lines.map((line) => ({
      id: line.id,
      productId: line.productId,
      productSnapshot: line.productSnapshot,
      quantity: line.quantity,
      note: line.note,
      selection: Object.fromEntries(Object.entries(line.selection).sort(([a], [b]) => a.localeCompare(b))
        .map(([key, values]) => [key, [...values].sort()])),
    })),
  });
}

export function hasUnconfirmedChanges(draft: DraftOrder, order: KitchenOrder): boolean {
  if (!order.comanda || order.pendingConfirmation) return true;
  return comparableDraft(draft) !== comparableDraft({ customerName: order.comanda.customerName, lines: order.comanda.lines });
}

export const isPendingReconfirmation = hasUnconfirmedChanges;

export function createComanda(draft: DraftOrder, revision: number, confirmedAt: string): Comanda {
  const totalCents = validateConfirmableDraft(draft);
  return {
    customerName: draft.customerName.trim(),
    lines: structuredClone(draft.lines),
    totalCents,
    revision,
    confirmedAt,
  };
}
