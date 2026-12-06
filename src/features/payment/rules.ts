import type { KitchenOrder, SaleTicket } from "@/features/order/types";

// Accept an ungrouped peso amount with at most two decimal places.
export function parseCashInputCents(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) return null;
  const [pesos, fractional = ""] = value.replace(",", ".").split(".");
  const cents = Number(pesos) * 100 + Number(fractional.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function calculateCashChangeCents(totalCents: number, receivedCents: number): number {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0 ||
    !Number.isSafeInteger(receivedCents) || receivedCents < 0) {
    throw new Error("El importe de efectivo no es válido.");
  }
  if (receivedCents < totalCents) throw new Error("El efectivo recibido es menor que el total.");
  return receivedCents - totalCents;
}

// Date and daily sequence keep the customer-facing concept unique in this browser store.
export function transferConceptForOrder(folio: string): string {
  const match = /^#(\d{8})-(\d{4,})$/.exec(folio);
  if (!match) throw new Error("El folio de la orden no es válido.");
  return `LE-${match[1]}-${match[2]}`;
}

// Preserve saved concepts on transfers paid before the folio-based format.
export function isTransferConceptForOrder(concept: string, order: KitchenOrder): boolean {
  if (order.transferDetails) return concept === order.transferDetails.concept;
  if (/^\d+$/.test(order.id) && order.sale?.method === "transfer") {
    return concept.length > 0 && concept === order.sale.concept;
  }
  return concept === transferConceptForOrder(order.folio) || concept === `LE-${order.id}`;
}

export interface TransferShareDetails {
  folio: string;
  totalCents: number;
  concept: string;
}

export function buildWhatsAppShareUrl({ folio, totalCents, concept }: TransferShareDetails): string {
  if (!folio.trim() || !concept.trim() || !Number.isSafeInteger(totalCents) || totalCents < 0) {
    throw new Error("No se puede preparar el mensaje de transferencia.");
  }
  const total = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(totalCents / 100);
  const url = new URL("https://wa.me/");
  url.searchParams.set("text", `La Elotiza · Orden ${folio} · Total ${total} · Concepto ${concept}`);
  return url.toString();
}

export function createSaleTicket(order: KitchenOrder): SaleTicket {
  const { comanda, sale } = order;
  if (order.status !== "closed" || !comanda || !sale || sale.orderId !== order.id ||
    sale.totalCents !== comanda.totalCents ||
    (sale.method === "cash" && calculateCashChangeCents(sale.totalCents, sale.receivedCents) !== sale.changeCents) ||
    (sale.method === "transfer" && !isTransferConceptForOrder(sale.concept, order))) {
    throw new Error("La orden aún no tiene un ticket de venta válido.");
  }
  return {
    ...sale,
    folio: order.folio,
    customerName: comanda.customerName,
    lines: structuredClone(comanda.lines),
  };
}
