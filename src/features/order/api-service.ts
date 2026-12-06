import { apiRequest, ApiError } from "@/lib/api/client";
import { cents, readApiCatalog } from "@/features/catalog/api-service";
import type { Catalog, CatalogProduct } from "@/features/catalog/types";
import type { DraftLine, KitchenOrder, Sale } from "./types";
import type { OrderMutationInput, OrderService } from "./service";

export interface ApiItem {
  id: number; producto_id: number; presentacion_id: number | null; nombre: string;
  presentacion: string; modificadores: { id: number; grupo: string; nombre: string; precio: number }[];
  cantidad: number; nota: string; detalle: string; precio_unitario: number; importe: number; preparado: boolean;
}
export interface ApiOrder {
  id: number; folio: string; cliente: string; estado: "abierta" | "cerrada" | "cancelada";
  comanda_al_dia: boolean; confirmada: boolean; entregada: boolean; creada_en: string; cancelada_en: string | null;
  total: number; items: ApiItem[];
  comanda: { version: number; cliente: string; generada_en: string; texto: string; lineas: { item_id: number; cantidad: number; nombre: string; detalle: string; nota: string }[] } | null;
  pago: { metodo: "efectivo" | "transferencia"; total: number; recibido: number | null; cambio: number | null; concepto: string | null; registrado_en: string } | null;
}
export function mapApiSale(order: ApiOrder): Sale | null {
  const payment = order.pago;
  if (!payment) return null;
  const base = { orderId: String(order.id), totalCents: cents(payment.total), paidAt: payment.registrado_en };
  return payment.metodo === "efectivo"
    ? { ...base, method: "cash", receivedCents: cents(payment.recibido ?? payment.total), changeCents: cents(payment.cambio ?? 0) }
    : { ...base, method: "transfer", concept: payment.concepto ?? "" };
}
function mapLine(item: ApiItem, catalog: Catalog): DraftLine {
  const product = catalog.products.find((p) => p.id === String(item.producto_id));
  const fallback: CatalogProduct = {
    id: String(item.producto_id), categoryId: "archived", name: item.nombre,
    description: item.detalle, basePriceCents: cents(item.precio_unitario), allowsSpecialInstructions: true, optionGroups: [],
  };
  const selection: Record<string, string[]> = {};
  if (item.presentacion_id !== null && product) selection.size = [String(item.presentacion_id)];
  for (const group of product?.optionGroups ?? []) {
    if (group.id === "size") continue;
    if (group.appliesToSizeId && group.appliesToSizeId !== String(item.presentacion_id)) continue;
    selection[group.id] = group.options.filter((option) => item.modificadores.some((m) => String(m.id) === option.id)).map((o) => o.id);
  }
  return { apiDetail: item.detalle, id: String(item.id), productId: String(item.producto_id), productSnapshot: { ...(product ?? fallback), name: item.nombre, pricingSnapshot: { selection: structuredClone(selection), unitPriceCents: cents(item.precio_unitario) } }, selection, quantity: item.cantidad, note: item.nota };
}
export function mapApiOrder(order: ApiOrder, catalog: Catalog): KitchenOrder {
  const lines = order.items.map((item) => mapLine(item, catalog));
  return {
    id: String(order.id), folio: order.folio,
    status: order.estado === "cancelada" ? "cancelled" : order.estado === "cerrada" ? "closed" : "preparing",
    revision: order.comanda?.version ?? 0,
    pendingConfirmation: Boolean(order.comanda && !order.comanda_al_dia),
    draft: { customerName: order.cliente, lines },
    comanda: order.comanda ? { customerName: order.comanda.cliente, lines: order.comanda.lineas.map((savedLine) => {
      const matching = lines.find((line) => line.id === String(savedLine.item_id));
      return { ...(matching ?? { id: String(savedLine.item_id), productId: "archived", selection: {},
        productSnapshot: { id: "archived", categoryId: "archived", name: savedLine.nombre, description: savedLine.detalle,
          basePriceCents: 0, allowsSpecialInstructions: true, optionGroups: [] } }),
        quantity: savedLine.cantidad, note: savedLine.nota, apiDetail: savedLine.detalle,
        productSnapshot: { ...(matching?.productSnapshot ?? { id: "archived", categoryId: "archived", description: "",
          basePriceCents: 0, allowsSpecialInstructions: true, optionGroups: [] }), name: savedLine.nombre } };
    }), totalCents: cents(order.total), revision: order.comanda.version, confirmedAt: order.comanda.generada_en } : null,
    sale: mapApiSale(order), preparedLineIds: order.items.filter((i) => i.preparado).map((i) => String(i.id)),
    deliveredAt: order.entregada ? order.pago?.registrado_en ?? order.creada_en : null,
    createdAt: order.creada_en, updatedAt: order.cancelada_en ?? order.pago?.registrado_en ?? order.comanda?.generada_en ?? order.creada_en,
  };
}
async function hydrate(order: ApiOrder, catalog?: Catalog): Promise<KitchenOrder> {
  const result = mapApiOrder(order, catalog ?? await readApiCatalog());
  if (order.comanda && order.estado === "abierta" && order.comanda_al_dia) {
    const details = await apiRequest<{ concepto: string; mensaje: string; whatsapp_url: string }>(`/ordenes/${order.id}/transferencia`);
    result.transferDetails = { concept: details.concepto, message: details.mensaje, whatsappUrl: details.whatsapp_url };
  }
  return result;
}
export async function listApiOrders(): Promise<KitchenOrder[]> {
  // The API lists orders only for an open shift. Do not mask other failures.
  try {
    await apiRequest("/turnos/actual");
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
  const [orders, catalog] = await Promise.all([apiRequest<ApiOrder[]>("/ordenes?filtro=todas"), readApiCatalog()]);
  return Promise.all(orders.map((order) => hydrate(order, catalog)));
}
const pendingDrafts = new Map<string, number>();
async function saveDraft(input: OrderMutationInput): Promise<number> {
  let id = input.orderId ? Number(input.orderId) : pendingDrafts.get(input.requestId);
  if (!id) {
    const order = await apiRequest<ApiOrder>("/ordenes", { method: "POST", body: { cliente: input.draft.customerName } });
    id = order.id;
    pendingDrafts.set(input.requestId, id);
  }
  const saved = await apiRequest<ApiOrder>(`/ordenes/${id}`);
  if (input.expectedRevision !== undefined && input.expectedRevision !== (saved.comanda?.version ?? 0)) {
    throw new Error("La orden cambió. Actualiza la pantalla antes de confirmar.");
  }
  if (saved.estado !== "abierta") throw new Error("La orden ya no se puede editar. Actualiza la pantalla.");
  await apiRequest(`/ordenes/${id}`, { method: "PATCH", body: { cliente: input.draft.customerName } });
  const desiredIds = new Set(input.draft.lines.map((line) => line.id));
  for (const item of saved.items) {
    if (!desiredIds.has(String(item.id))) await apiRequest(`/ordenes/${id}/items/${item.id}`, { method: "DELETE" });
  }
  for (const line of input.draft.lines) {
    const modifiers = [...new Set(Object.entries(line.selection).filter(([key]) => key !== "size").flatMap(([, values]) => values).map(Number))];
    const personalization = { presentacion_id: line.selection.size?.[0] ? Number(line.selection.size[0]) : null, modificadores: modifiers };
    if (saved.items.some((item) => String(item.id) === line.id)) {
      const previous = saved.items.find((item) => String(item.id) === line.id);
      const changedPersonalization = previous?.presentacion_id !== personalization.presentacion_id
        || JSON.stringify(previous.modificadores.map((m) => m.id).sort((a, b) => a - b)) !== JSON.stringify([...modifiers].sort((a, b) => a - b));
      if (changedPersonalization || previous?.cantidad !== line.quantity || previous?.nota !== line.note) {
        await apiRequest(`/ordenes/${id}/items/${line.id}`, { method: "PATCH", body: {
          cantidad: line.quantity, nota: line.note, ...(changedPersonalization ? { personalizacion: personalization } : {}),
        } });
      }
    } else {
      await apiRequest(`/ordenes/${id}/items`, { method: "POST", body: { producto_id: Number(line.productId), cantidad: line.quantity, nota: line.note, ...personalization } });
    }
  }
  return id;
}
async function mutateAndRead(id: string, path: string, method: string, body?: unknown): Promise<KitchenOrder> {
  await apiRequest(`/ordenes/${id}${path}`, { method, body: body ?? {} });
  return hydrate(await apiRequest<ApiOrder>(`/ordenes/${id}`));
}
export const apiOrderService: OrderService = {
  list: listApiOrders,
  listSales: async () => (await listApiOrders()).flatMap((o) => o.sale ? [o.sale] : []),
  confirm: async (input) => {
    const id = await saveDraft(input);
    const result = await mutateAndRead(String(id), "/confirmar", "POST");
    pendingDrafts.delete(input.requestId);
    return result;
  },
  cancel: async (input) => {
    const id = input.orderId ?? String(await saveDraft(input));
    return mutateAndRead(id, "/cancelar", "POST");
  },
  payCash: (input) => mutateAndRead(input.orderId, "/cobro", "POST", { metodo: "efectivo", recibido: input.receivedCents / 100 }),
  payTransfer: (input) => mutateAndRead(input.orderId, "/cobro", "POST", { metodo: "transferencia" }),
  setLinePrepared: (input) => mutateAndRead(input.orderId, `/items/${input.lineId}/preparado`, "PUT", { preparado: input.prepared }),
  deliver: (input) => mutateAndRead(input.orderId, "/entrega", "PUT", { entregada: true }),
};
