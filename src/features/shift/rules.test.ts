import { describe, expect, it } from "vitest";
import type { Sale } from "@/features/order/types";
import { reconcileSales, requireAmountCents, salesSignature, varianceCents } from "./rules";

const sales: Sale[] = [
  { orderId: "cash", method: "cash", totalCents: 1200, receivedCents: 1500, changeCents: 300, paidAt: "2026-12-04T10:00:00.000Z" },
  { orderId: "transfer", method: "transfer", totalCents: 800, concept: "LE-transfer", paidAt: "2026-12-04T11:00:00.000Z" },
];

describe("shift reconciliation", () => {
  it("includes the fund once and separates cash and transfer totals", () => {
    expect(reconcileSales(sales, 500)).toEqual({ saleCount: 2, totalSalesCents: 2000, cashSalesCents: 1200, transferSalesCents: 800, expectedCashCents: 1700 });
    expect(reconcileSales([], 0)).toEqual({ saleCount: 0, totalSalesCents: 0, cashSalesCents: 0, transferSalesCents: 0, expectedCashCents: 0 });
    expect(reconcileSales(sales, null).expectedCashCents).toBeNull();
  });

  it("reports zero, surplus, and shortage as counted minus expected", () => {
    expect(varianceCents(1700, 1700)).toBe(0);
    expect(varianceCents(1900, 1700)).toBe(200);
    expect(varianceCents(1600, 1700)).toBe(-100);
  });

  it("rejects negative, fractional, nonfinite and overflowing amounts", () => {
    for (const value of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => requireAmountCents(value, "El fondo")).toThrow();
    }
    expect(() => reconcileSales(sales, Number.MAX_SAFE_INTEGER)).toThrow(/excede/);
    expect(() => varianceCents(-1, 0)).toThrow();
  });

  it("signs ledger content without depending on sale order", () => {
    expect(salesSignature(sales)).toBe(salesSignature([...sales].reverse()));
    expect(salesSignature(sales)).not.toBe(salesSignature([{ ...sales[0], totalCents: 1300 }, sales[1]]));
  });
});
