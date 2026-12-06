import type { Sale } from "@/features/order/types";

export interface ShiftTotals {
  saleCount: number;
  totalSalesCents: number;
  cashSalesCents: number;
  transferSalesCents: number;
  expectedCashCents: number | null;
}

export interface ShiftTransferDetail {
  orderId: string;
  folio: string;
  customerName: string;
  concept: string;
  totalCents: number;
  paidAt: string;
}

export interface ShiftCloseRecord {
  id: string;
  shiftId: string;
  startedAt: string;
  closedAt: string;
  openingFundCents: number;
  countedCashCents: number;
  varianceCents: number;
  totals: ShiftTotals & { expectedCashCents: number };
  sales: Sale[];
  transferSales: ShiftTransferDetail[];
}

export interface ShiftSnapshot {
  id: string | null;
  revision: number;
  startedAt: string | null;
  openingFundCents: number | null;
  sales: Sale[];
  transferSales: ShiftTransferDetail[];
  totals: ShiftTotals;
  lastClose: ShiftCloseRecord | null;
  /** Saved closes on this device, newest first. */
  closeHistory: ShiftCloseRecord[];
}

export interface OpenShiftInput {
  openingFundCents: number;
  expectedRevision: number;
  requestId: string;
}

export interface CloseShiftInput {
  shiftId: string;
  expectedRevision: number;
  expectedSalesSignature: string;
  countedCashCents: number;
  requestId: string;
}
