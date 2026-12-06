import type { CatalogProduct, ProductSelection } from "@/features/catalog/types";

export interface DraftLineInput {
  productId: string;
  selection: ProductSelection;
  quantity: number;
  note: string;
}

export interface DraftLine extends DraftLineInput {
  id: string;
  productSnapshot: CatalogProduct;
}

export interface DraftOrder {
  customerName: string;
  lines: DraftLine[];
}

export interface DraftLineView {
  line: DraftLine;
  product: CatalogProduct;
  unitPriceCents: number;
  totalPriceCents: number;
}

export interface DraftSummary {
  lines: DraftLineView[];
  totalCents: number;
  itemCount: number;
  canConfirm: boolean;
  draftIssue: string | null;
}

// Provisional browser-mock contracts. The backend order contract is pending.
export interface Comanda {
  customerName: string;
  lines: DraftLine[];
  totalCents: number;
  revision: number;
  confirmedAt: string;
}

export interface KitchenOrder {
  id: string;
  // Date-scoped local folio; the backend must assign shared folios.
  folio: string;
  status: "preparing" | "cancelled" | "closed";
  revision: number;
  draft: DraftOrder;
  comanda: Comanda | null;
  // Optional for compatibility with orders saved before cash payment existed.
  sale?: Sale | null;
  // Optional for compatibility with orders created before preparation tracking.
  preparedLineIds?: string[];
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CashSale {
  orderId: string;
  method: "cash";
  totalCents: number;
  receivedCents: number;
  changeCents: number;
  paidAt: string;
}

export interface TransferSale {
  orderId: string;
  method: "transfer";
  totalCents: number;
  concept: string;
  paidAt: string;
}

export type Sale = CashSale | TransferSale;

export type SaleTicket = Sale & {
  folio: string;
  customerName: string;
  lines: DraftLine[];
};
