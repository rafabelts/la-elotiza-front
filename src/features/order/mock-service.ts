import { createComanda, hasUnconfirmedChanges } from "./lifecycle-rules";
import { isCatalog } from "@/features/catalog/cache";
import { calculateCashChangeCents, isTransferConceptForOrder, transferConceptForOrder } from "@/features/payment/rules";
import type { CashPaymentInput, DeliverOrderInput, OrderMutationInput, SetLinePreparedInput, TransferPaymentInput } from "./service";
import type { CashSale, DraftOrder, KitchenOrder, Sale, TransferSale } from "./types";

export const orderStorageKey = "la-elotiza:orders:v1";

type StoredOperation = { orderId: string; kind: "confirm" | "cancel" | "cash" | "transfer" | "prepare" | "deliver"; signature: string; result: KitchenOrder };
type StoredOrders = { version: 1; orders: KitchenOrder[]; sales: Sale[]; operations: Record<string, StoredOperation> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDraft(value: unknown): value is DraftOrder {
  return isRecord(value) && typeof value.customerName === "string" && Array.isArray(value.lines)
    && value.lines.every((line: unknown) => isRecord(line) && typeof line.id === "string"
      && typeof line.productId === "string"
      && isCatalog({ categories: [], products: [line.productSnapshot] })
      && isRecord(line.productSnapshot) && line.productId === line.productSnapshot.id
      && isRecord(line.selection)
      && Object.values(line.selection).every((choices) => Array.isArray(choices)
        && choices.every((choice: unknown) => typeof choice === "string"))
      && typeof line.quantity === "number" && Number.isSafeInteger(line.quantity) && line.quantity > 0
      && typeof line.note === "string");
}

function isSale(value: unknown): value is Sale {
  if (!isRecord(value) || typeof value.orderId !== "string"
    || !Number.isSafeInteger(value.totalCents) || Number(value.totalCents) < 0
    || typeof value.paidAt !== "string" || !Number.isFinite(Date.parse(value.paidAt))) return false;
  if (value.method === "transfer") {
    return typeof value.concept === "string" && /^LE-[A-Za-z0-9-]+$/.test(value.concept);
  }
  return value.method === "cash"
    && Number.isSafeInteger(value.receivedCents) && Number(value.receivedCents) >= Number(value.totalCents)
    && Number.isSafeInteger(value.changeCents)
    && Number(value.changeCents) === Number(value.receivedCents) - Number(value.totalCents);
}

function isOrder(value: unknown): value is KitchenOrder {
  return isRecord(value) && typeof value.id === "string" && typeof value.folio === "string"
    && (value.status === "preparing" || value.status === "cancelled" || value.status === "closed")
    && Number.isSafeInteger(value.revision) && isDraft(value.draft)
    && (value.comanda === null || (isRecord(value.comanda)
      && typeof value.comanda.customerName === "string"
      && isDraft({ customerName: value.comanda.customerName, lines: value.comanda.lines })
      && Number.isSafeInteger(value.comanda.totalCents)
      && Number.isSafeInteger(value.comanda.revision)
      && typeof value.comanda.confirmedAt === "string"))
    && (value.sale === undefined || value.sale === null || isSale(value.sale))
    && (value.status !== "closed" || (isSale(value.sale) && isRecord(value.comanda)
      && value.sale.orderId === value.id && value.sale.totalCents === value.comanda.totalCents))
    && (value.status === "closed" || value.sale === undefined || value.sale === null)
    && (value.preparedLineIds === undefined || (Array.isArray(value.preparedLineIds)
      && value.preparedLineIds.every((id: unknown) => typeof id === "string")
      && new Set(value.preparedLineIds).size === value.preparedLineIds.length
      && value.preparedLineIds.every((id: string) => isRecord(value.comanda)
        && Array.isArray(value.comanda.lines)
        && value.comanda.lines.some((line: unknown) => isRecord(line) && line.id === id))))
    && (value.deliveredAt === undefined || value.deliveredAt === null
      || (value.status === "closed" && typeof value.deliveredAt === "string"
        && Number.isFinite(Date.parse(value.deliveredAt))))
    && typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt))
    && typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));
}

function normalizeOrder(order: KitchenOrder): KitchenOrder {
  return { ...order, sale: order.sale ?? null, preparedLineIds: order.preparedLineIds ?? [], deliveredAt: order.deliveredAt ?? null };
}

const businessDayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit",
});

function businessDay(date: Date): string {
  const parts = businessDayFormatter.formatToParts(date);
  const part = (type: "year" | "month" | "day") => parts.find((item) => item.type === type)?.value;
  return `${part("year")}${part("month")}${part("day")}`;
}

function datedFolio(folio: string): { day: string; number: number } | null {
  const match = /^#(\d{8})-(\d{4,})$/.exec(folio);
  if (!match) return null;
  const number = Number(match[2]);
  return Number.isSafeInteger(number) && number > 0 ? { day: match[1], number } : null;
}

function formatFolio(day: string, number: number): string {
  return `#${day}-${String(number).padStart(4, "0")}`;
}

function nextFolio(orders: KitchenOrder[], date: Date): string {
  const day = businessDay(date);
  let greatest = 0;
  for (const order of orders) {
    const parsed = datedFolio(order.folio);
    if (parsed?.day === day) greatest = Math.max(greatest, parsed.number);
  }
  if (greatest >= Number.MAX_SAFE_INTEGER) throw new Error("No se puede generar otro folio de orden.");
  return formatFolio(day, greatest + 1);
}

// Previous browser records used either a UUID or a global number as folio.
// Give them a date-scoped folio in creation order; operation snapshots receive
// the same value so idempotent retries keep the order's displayed identity.
function normalizeFolios(orders: KitchenOrder[], operations: Record<string, StoredOperation>) {
  const greatestByDay = new Map<string, number>();
  for (const order of orders) {
    const parsed = datedFolio(order.folio);
    if (parsed) greatestByDay.set(parsed.day, Math.max(greatestByDay.get(parsed.day) ?? 0, parsed.number));
  }
  const legacy = orders.filter((order) => datedFolio(order.folio) === null)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  const assigned = new Map<string, string>();
  for (const order of legacy) {
    const day = businessDay(new Date(order.createdAt));
    const greatest = greatestByDay.get(day) ?? 0;
    if (greatest >= Number.MAX_SAFE_INTEGER) throw new Error("No se puede generar otro folio de orden.");
    const number = greatest + 1;
    greatestByDay.set(day, number);
    assigned.set(order.id, formatFolio(day, number));
  }
  return {
    orders: orders.map((order) => ({ ...order, folio: assigned.get(order.id) ?? order.folio })),
    operations: Object.fromEntries(Object.entries(operations).map(([key, operation]) => [key, {
      ...operation,
      result: { ...operation.result, folio: assigned.get(operation.orderId) ?? operation.result.folio },
    }])) as Record<string, StoredOperation>,
  };
}

function readStore(): StoredOrders {
  if (typeof window === "undefined") return { version: 1, orders: [], sales: [], operations: {} };
  const raw = window.localStorage.getItem(orderStorageKey);
  if (!raw) return { version: 1, orders: [], sales: [], operations: {} };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("No se pudo leer el registro de órdenes de este dispositivo."); }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.orders)
    || !parsed.orders.every(isOrder) || !isRecord(parsed.operations)
    || (parsed.sales !== undefined && (!Array.isArray(parsed.sales) || !parsed.sales.every(isSale)))
    || !Object.values(parsed.operations).every((value) => isRecord(value)
      && typeof value.orderId === "string"
      && (value.kind === "confirm" || value.kind === "cancel" || value.kind === "cash" || value.kind === "transfer"
        || value.kind === "prepare" || value.kind === "deliver")
      && typeof value.signature === "string" && isOrder(value.result))) {
    throw new Error("El registro de órdenes de este dispositivo es inválido.");
  }
  const ids = parsed.orders.map((order: KitchenOrder) => order.id);
  const folios = parsed.orders.map((order: KitchenOrder) => order.folio);
  if (new Set(ids).size !== ids.length || new Set(folios).size !== folios.length) {
    throw new Error("El registro de órdenes contiene identificadores duplicados.");
  }
  const normalized = normalizeFolios(parsed.orders.map(normalizeOrder), parsed.operations as Record<string, StoredOperation>);
  const orders = normalized.orders;
  const sales: Sale[] = parsed.sales ?? [];
  const closed = orders.filter((order) => order.status === "closed");
  if (closed.length !== sales.length || new Set(sales.map((sale) => sale.orderId)).size !== sales.length
    || new Set(sales.filter((sale): sale is TransferSale => sale.method === "transfer").map((sale) => sale.concept)).size
      !== sales.filter((sale) => sale.method === "transfer").length
    || closed.some((order) => !sales.some((sale) => sale.orderId === order.id &&
      JSON.stringify(sale) === JSON.stringify(order.sale)
      && (sale.method !== "transfer" || isTransferConceptForOrder(sale.concept, order))))) {
    throw new Error("El registro de ventas de este dispositivo es inconsistente.");
  }
  return {
    version: 1, orders, sales,
    operations: normalized.operations,
  };
}

function writeStore(store: StoredOrders): void {
  if (typeof window === "undefined") throw new Error("Las órdenes de demostración requieren un navegador.");
  try { window.localStorage.setItem(orderStorageKey, JSON.stringify(store)); }
  catch { throw new Error("No se pudo guardar la orden en este dispositivo."); }
}

type MutationInput = OrderMutationInput | CashPaymentInput | TransferPaymentInput | SetLinePreparedInput | DeliverOrderInput;

function signature(input: MutationInput): string {
  if ("draft" in input) return JSON.stringify({ orderId: input.orderId, draft: input.draft });
  if ("receivedCents" in input) return JSON.stringify({ orderId: input.orderId, receivedCents: input.receivedCents });
  if ("lineId" in input) return JSON.stringify({ orderId: input.orderId, lineId: input.lineId, prepared: input.prepared });
  return JSON.stringify({ orderId: input.orderId });
}

function existingOperation(store: StoredOrders, kind: StoredOperation["kind"], input: MutationInput): KitchenOrder | null {
  const operation = store.operations[input.requestId];
  if (!operation) return null;
  if (operation.kind !== kind || operation.signature !== signature(input)) {
    throw new Error("El identificador de operación ya se usó para otra solicitud.");
  }
  if (!store.orders.some((candidate) => candidate.id === operation.orderId)) {
    throw new Error("El registro de órdenes es inconsistente.");
  }
  return normalizeOrder(operation.result);
}

function makeId(orders: KitchenOrder[]): string {
  let id = crypto.randomUUID();
  while (orders.some((candidate) => candidate.id === id)) id = crypto.randomUUID();
  return id;
}

function currentOrder(store: StoredOrders, input: OrderMutationInput): KitchenOrder | null {
  if (!input.orderId) return null;
  const order = store.orders.find((candidate) => candidate.id === input.orderId);
  if (!order) throw new Error("La orden ya no está disponible.");
  if (order.status === "cancelled") throw new Error("La orden está cancelada y no puede modificarse.");
  if (order.status === "closed") throw new Error("La orden está cerrada y no puede modificarse.");
  if (input.expectedRevision !== order.revision) throw new Error("La orden cambió. Actualiza la pantalla antes de continuar.");
  return order;
}

function saveOrder(store: StoredOrders, order: KitchenOrder, kind: StoredOperation["kind"], input: MutationInput, sale?: Sale): KitchenOrder {
  const next: StoredOrders = {
    version: 1,
    orders: [...store.orders.filter((candidate) => candidate.id !== order.id), order],
    sales: sale ? [...store.sales, sale] : store.sales,
    operations: { ...store.operations, [input.requestId]: { orderId: order.id, kind, signature: signature(input), result: order } },
  };
  writeStore(next);
  return structuredClone(order);
}

export async function listMockOrders(): Promise<KitchenOrder[]> {
  return structuredClone(readStore().orders);
}

export async function listMockSales(): Promise<Sale[]> {
  return structuredClone(readStore().sales);
}

export async function confirmMockOrder(input: OrderMutationInput, clock: () => Date = () => new Date()): Promise<KitchenOrder> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  const store = readStore();
  const replay = existingOperation(store, "confirm", input);
  if (replay) return structuredClone(replay);
  const existing = currentOrder(store, input);
  if (existing && !hasUnconfirmedChanges(input.draft, existing)) return structuredClone(existing);
  const date = clock();
  const now = date.toISOString();
  const id = existing?.id ?? makeId(store.orders);
  const revision = (existing?.revision ?? 0) + 1;
  const draft = structuredClone(input.draft);
  const comanda = createComanda(draft, revision, now);
  const order: KitchenOrder = {
    id, folio: existing?.folio ?? nextFolio(store.orders, date), status: "preparing", revision,
    draft, comanda, sale: null, preparedLineIds: [], deliveredAt: null,
    createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  return saveOrder(store, order, "confirm", input);
}

export async function cancelMockOrder(input: OrderMutationInput, clock: () => Date = () => new Date()): Promise<KitchenOrder> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  const store = readStore();
  const replay = existingOperation(store, "cancel", input);
  if (replay) return structuredClone(replay);
  const existing = currentOrder(store, input);
  const date = clock();
  const now = date.toISOString();
  const id = existing?.id ?? makeId(store.orders);
  const order: KitchenOrder = {
    id, folio: existing?.folio ?? nextFolio(store.orders, date), status: "cancelled",
    revision: (existing?.revision ?? 0) + 1,
    draft: structuredClone(input.draft), comanda: existing?.comanda ?? null, sale: null,
    preparedLineIds: existing?.preparedLineIds ?? [], deliveredAt: null,
    createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  return saveOrder(store, order, "cancel", input);
}

export async function payCashMockOrder(input: CashPaymentInput, clock: () => Date = () => new Date()): Promise<KitchenOrder> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  const store = readStore();
  const replay = existingOperation(store, "cash", input);
  if (replay) return structuredClone(replay);
  const existing = store.orders.find((candidate) => candidate.id === input.orderId);
  if (!existing) throw new Error("La orden ya no está disponible.");
  if (existing.status === "closed") throw new Error("La orden ya está cobrada.");
  if (existing.status === "cancelled") throw new Error("La orden cancelada no puede cobrarse.");
  if (!existing.comanda) throw new Error("Confirma la orden antes de cobrar.");
  if (existing.revision !== input.expectedRevision) throw new Error("La orden cambió. Actualiza la pantalla antes de cobrar.");
  if (hasUnconfirmedChanges(existing.draft, existing)) throw new Error("Confirma los cambios antes de cobrar.");
  const changeCents = calculateCashChangeCents(existing.comanda.totalCents, input.receivedCents);
  const paidAt = clock().toISOString();
  const sale: CashSale = {
    orderId: existing.id, method: "cash", totalCents: existing.comanda.totalCents,
    receivedCents: input.receivedCents, changeCents, paidAt,
  };
  const order: KitchenOrder = {
    ...existing, status: "closed", revision: existing.revision + 1,
    sale, updatedAt: paidAt,
  };
  return saveOrder(store, order, "cash", input, sale);
}

export async function payTransferMockOrder(input: TransferPaymentInput, clock: () => Date = () => new Date()): Promise<KitchenOrder> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  const store = readStore();
  const replay = existingOperation(store, "transfer", input);
  if (replay) return structuredClone(replay);
  const existing = store.orders.find((candidate) => candidate.id === input.orderId);
  if (!existing) throw new Error("La orden ya no está disponible.");
  if (existing.status === "closed") throw new Error("La orden ya está cobrada.");
  if (existing.status === "cancelled") throw new Error("La orden cancelada no puede cobrarse.");
  if (!existing.comanda) throw new Error("Confirma la orden antes de cobrar.");
  if (existing.revision !== input.expectedRevision) throw new Error("La orden cambió. Actualiza la pantalla antes de cobrar.");
  if (hasUnconfirmedChanges(existing.draft, existing)) throw new Error("Confirma los cambios antes de cobrar.");
  const concept = transferConceptForOrder(existing.folio);
  if (store.sales.some((sale) => sale.method === "transfer" && sale.concept === concept)) {
    throw new Error("El concepto de transferencia ya está en uso.");
  }
  const paidAt = clock().toISOString();
  const sale: TransferSale = {
    orderId: existing.id, method: "transfer", totalCents: existing.comanda.totalCents,
    concept, paidAt,
  };
  const order: KitchenOrder = {
    ...existing, status: "closed", revision: existing.revision + 1,
    sale, updatedAt: paidAt,
  };
  return saveOrder(store, order, "transfer", input, sale);
}

export async function setLinePreparedMockOrder(input: SetLinePreparedInput, clock: () => Date = () => new Date()): Promise<KitchenOrder> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  const store = readStore();
  const replay = existingOperation(store, "prepare", input);
  if (replay) return structuredClone(replay);
  const existing = store.orders.find((candidate) => candidate.id === input.orderId);
  if (!existing) throw new Error("La orden ya no está disponible.");
  if (existing.status === "cancelled") throw new Error("La orden está cancelada y no puede prepararse.");
  if (existing.deliveredAt) throw new Error("La orden ya fue entregada.");
  if (!existing.comanda) throw new Error("Confirma la orden antes de prepararla.");
  if (existing.revision !== input.expectedRevision) throw new Error("La orden cambió. Actualiza la pantalla antes de continuar.");
  if (!existing.comanda.lines.some((line) => line.id === input.lineId)) throw new Error("El producto ya no pertenece a esta comanda.");
  if (hasUnconfirmedChanges(existing.draft, existing)) throw new Error("Confirma los cambios antes de prepararlos.");
  const prepared = new Set(existing.preparedLineIds ?? []);
  if (input.prepared) prepared.add(input.lineId);
  else prepared.delete(input.lineId);
  if (prepared.size === (existing.preparedLineIds ?? []).length) {
    return saveOrder(store, existing, "prepare", input);
  }
  const now = clock().toISOString();
  const order: KitchenOrder = {
    ...existing, preparedLineIds: existing.comanda.lines.filter((line) => prepared.has(line.id)).map((line) => line.id),
    revision: existing.revision + 1, updatedAt: now,
  };
  return saveOrder(store, order, "prepare", input);
}

export async function deliverMockOrder(input: DeliverOrderInput, clock: () => Date = () => new Date()): Promise<KitchenOrder> {
  if (!input.requestId) throw new Error("Falta el identificador de la operación.");
  const store = readStore();
  const replay = existingOperation(store, "deliver", input);
  if (replay) return structuredClone(replay);
  const existing = store.orders.find((candidate) => candidate.id === input.orderId);
  if (!existing) throw new Error("La orden ya no está disponible.");
  if (existing.status === "cancelled") throw new Error("La orden cancelada no puede entregarse.");
  if (existing.deliveredAt) throw new Error("La orden ya fue entregada.");
  if (existing.status !== "closed" || !existing.sale || !existing.comanda) {
    throw new Error("Cobra la orden antes de entregarla.");
  }
  if (existing.revision !== input.expectedRevision) throw new Error("La orden cambió. Actualiza la pantalla antes de continuar.");
  const now = clock().toISOString();
  const order: KitchenOrder = { ...existing, deliveredAt: now, revision: existing.revision + 1, updatedAt: now };
  return saveOrder(store, order, "deliver", input);
}
