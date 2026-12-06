import { cancelMockOrder, confirmMockOrder, listMockOrders, listMockSales, payCashMockOrder } from "./mock-service";
import type { DraftOrder, KitchenOrder, Sale } from "./types";

export interface OrderMutationInput {
  draft: DraftOrder;
  orderId?: string;
  expectedRevision?: number;
  requestId: string;
}

export interface CashPaymentInput {
  orderId: string;
  expectedRevision: number;
  receivedCents: number;
  requestId: string;
}

// Provisional service boundary; no backend route has been specified.
export interface OrderService {
  list(): Promise<KitchenOrder[]>;
  listSales?(): Promise<Sale[]>;
  confirm(input: OrderMutationInput): Promise<KitchenOrder>;
  cancel(input: OrderMutationInput): Promise<KitchenOrder>;
  payCash?(input: CashPaymentInput): Promise<KitchenOrder>;
}

const mockService: OrderService = {
  list: listMockOrders,
  listSales: listMockSales,
  confirm: confirmMockOrder,
  cancel: cancelMockOrder,
  payCash: payCashMockOrder,
};

let service: OrderService = mockService;

export function setOrderService(nextService: OrderService): void {
  service = nextService;
}

export function resetOrderService(): void {
  service = mockService;
}

export function listOrders(): Promise<KitchenOrder[]> {
  return service.list();
}

export function listSales(): Promise<Sale[]> {
  if (!service.listSales) return Promise.reject(new Error("El registro de ventas no está disponible."));
  return service.listSales();
}

export function confirmOrder(input: OrderMutationInput): Promise<KitchenOrder> {
  return service.confirm(input);
}

export function cancelOrder(input: OrderMutationInput): Promise<KitchenOrder> {
  return service.cancel(input);
}

export function payCashOrder(input: CashPaymentInput): Promise<KitchenOrder> {
  if (!service.payCash) return Promise.reject(new Error("El cobro en efectivo no está disponible."));
  return service.payCash(input);
}
