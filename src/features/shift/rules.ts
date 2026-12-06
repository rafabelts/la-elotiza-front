import type { Sale, TransferSale } from "@/features/order/types";
import type { ShiftTotals } from "./types";

export function requireAmountCents(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} debe ser un monto válido mayor o igual a cero.`);
  return value;
}

function safeSum(values: number[]): number {
  const sum = values.reduce((total, value) => total + value, 0);
  if (!Number.isSafeInteger(sum)) throw new Error("El total de ventas excede el límite admitido.");
  return sum;
}

export function reconcileSales(sales: Sale[], openingFundCents: number | null): ShiftTotals {
  const cashSalesCents = safeSum(sales.filter((sale) => sale.method === "cash").map((sale) => sale.totalCents));
  const transferSalesCents = safeSum(sales.filter((sale) => sale.method === "transfer").map((sale) => sale.totalCents));
  const totalSalesCents = safeSum([cashSalesCents, transferSalesCents]);
  const expectedCashCents = openingFundCents === null ? null : safeSum([requireAmountCents(openingFundCents, "El fondo"), cashSalesCents]);
  return { saleCount: sales.length, totalSalesCents, cashSalesCents, transferSalesCents, expectedCashCents };
}

export function transferDetails(sales: Sale[]): TransferSale[] {
  return sales.filter((sale): sale is TransferSale => sale.method === "transfer");
}

export function salesSignature(sales: Sale[]): string {
  return JSON.stringify(sales.map((sale) => [sale.orderId, sale.method, sale.totalCents, sale.paidAt]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}

export function varianceCents(countedCashCents: number, expectedCashCents: number): number {
  requireAmountCents(countedCashCents, "El efectivo contado");
  requireAmountCents(expectedCashCents, "El efectivo esperado");
  const difference = countedCashCents - expectedCashCents;
  if (!Number.isSafeInteger(difference)) throw new Error("La diferencia de caja excede el límite admitido.");
  return difference;
}
