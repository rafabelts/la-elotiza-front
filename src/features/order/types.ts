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

// Provisional browser-mock contracts.
export interface Comanda {
  customerName: string;
  lines: DraftLine[];
  totalCents: number;
  revision: number;
  confirmedAt: string;
}

export interface KitchenOrder {
  // Stable internal UUID used for mutations and legacy transfer concepts.
  id: string;
  // Date-scoped, browser-store-scoped folio used for display and new transfer concepts.
  folio: string;
  status: "preparing" | "cancelled" | "closed";
  revision: number;
  draft: DraftOrder;
  comanda: Comanda | null;
  // Optional for compatibility with milestone 4 fixtures and stored records.
  sale?: Sale | null;
  // Optional at the type boundary for earlier fixtures and browser records.
  // New and normalized orders always include both fields.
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

interface TicketDetails {
  folio: string;
  customerName: string;
  lines: DraftLine[];
}

export type SaleTicket = (CashSale | TransferSale) & TicketDetails;
