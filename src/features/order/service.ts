import { cancelMockOrder, confirmMockOrder, listMockOrders } from "./mock-service";
import type { DraftOrder, KitchenOrder } from "./types";

export interface OrderMutationInput {
  draft: DraftOrder;
  orderId?: string;
  expectedRevision?: number;
  requestId: string;
}

// Provisional service boundary; no backend route has been specified.
export interface OrderService {
  list(): Promise<KitchenOrder[]>;
  confirm(input: OrderMutationInput): Promise<KitchenOrder>;
  cancel(input: OrderMutationInput): Promise<KitchenOrder>;
}

const mockService: OrderService = {
  list: listMockOrders,
  confirm: confirmMockOrder,
  cancel: cancelMockOrder,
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

export function confirmOrder(input: OrderMutationInput): Promise<KitchenOrder> {
  return service.confirm(input);
}

export function cancelOrder(input: OrderMutationInput): Promise<KitchenOrder> {
  return service.cancel(input);
}
