import { isMockData } from "@/lib/api/config";
import { apiOrderService } from "./api-service";
import { cancelMockOrder, confirmMockOrder, deliverMockOrder, listMockOrders, listMockSales, payCashMockOrder, payTransferMockOrder, setLinePreparedMockOrder } from "./mock-service";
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

export interface TransferPaymentInput {
  orderId: string;
  expectedRevision: number;
  requestId: string;
}

export interface SetLinePreparedInput {
  orderId: string;
  lineId: string;
  prepared: boolean;
  expectedRevision: number;
  requestId: string;
}

export interface DeliverOrderInput {
  orderId: string;
  expectedRevision: number;
  requestId: string;
}

// Shared domain boundary for the API adapter and explicit demo service.
export interface OrderService {
  list(): Promise<KitchenOrder[]>;
  listSales?(): Promise<Sale[]>;
  confirm(input: OrderMutationInput): Promise<KitchenOrder>;
  cancel(input: OrderMutationInput): Promise<KitchenOrder>;
  payCash?(input: CashPaymentInput): Promise<KitchenOrder>;
  payTransfer?(input: TransferPaymentInput): Promise<KitchenOrder>;
  setLinePrepared?(input: SetLinePreparedInput): Promise<KitchenOrder>;
  deliver?(input: DeliverOrderInput): Promise<KitchenOrder>;
}

const mockService: OrderService = {
  list: listMockOrders,
  listSales: listMockSales,
  confirm: confirmMockOrder,
  cancel: cancelMockOrder,
  payCash: payCashMockOrder,
  payTransfer: payTransferMockOrder,
  setLinePrepared: setLinePreparedMockOrder,
  deliver: deliverMockOrder,
};

const defaultService = () => isMockData() ? mockService : apiOrderService;
let service: OrderService | undefined;

export function setOrderService(nextService: OrderService): void {
  service = nextService;
}

export function resetOrderService(): void {
  service = undefined;
}

export function listOrders(): Promise<KitchenOrder[]> {
  return (service ?? defaultService()).list();
}

export function listSales(): Promise<Sale[]> {
  const active = service ?? defaultService();
  if (!active.listSales) return Promise.reject(new Error("El registro de ventas no está disponible."));
  return active.listSales();
}

export function confirmOrder(input: OrderMutationInput): Promise<KitchenOrder> {
  return (service ?? defaultService()).confirm(input);
}

export function cancelOrder(input: OrderMutationInput): Promise<KitchenOrder> {
  return (service ?? defaultService()).cancel(input);
}

export function payCashOrder(input: CashPaymentInput): Promise<KitchenOrder> {
  const active = service ?? defaultService();
  if (!active.payCash) return Promise.reject(new Error("El cobro en efectivo no está disponible."));
  return active.payCash(input);
}

export function payTransferOrder(input: TransferPaymentInput): Promise<KitchenOrder> {
  const active = service ?? defaultService();
  if (!active.payTransfer) return Promise.reject(new Error("El cobro por transferencia no está disponible."));
  return active.payTransfer(input);
}

export function setLinePreparedOrder(input: SetLinePreparedInput): Promise<KitchenOrder> {
  const active = service ?? defaultService();
  if (!active.setLinePrepared) return Promise.reject(new Error("La preparación no está disponible."));
  return active.setLinePrepared(input);
}

export function deliverOrder(input: DeliverOrderInput): Promise<KitchenOrder> {
  const active = service ?? defaultService();
  if (!active.deliver) return Promise.reject(new Error("La entrega no está disponible."));
  return active.deliver(input);
}
