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

export function createSaleTicket(order: KitchenOrder): SaleTicket {
  const { comanda, sale } = order;
  if (order.status !== "closed" || !comanda || !sale || sale.orderId !== order.id ||
    sale.totalCents !== comanda.totalCents ||
    calculateCashChangeCents(sale.totalCents, sale.receivedCents) !== sale.changeCents) {
    throw new Error("La orden aún no tiene un ticket de venta válido.");
  }
  return {
    ...sale,
    folio: order.folio,
    customerName: comanda.customerName,
    lines: structuredClone(comanda.lines),
  };
}
