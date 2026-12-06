import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiOrder } from "./api-service";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({ ...await original<typeof import("@/lib/api/client")>(), apiRequest: request }));
import { apiOrderService, listApiOrders, mapApiOrder } from "./api-service";
import { createSaleTicket } from "@/features/payment/rules";
import { calculateTotalPriceCents, calculateUnitPriceCents } from "@/features/catalog/rules";

const order: ApiOrder = {
  id: 7, folio: "0612-0007", cliente: "Ana", estado: "cerrada", comanda_al_dia: true,
  confirmada: true, entregada: false, creada_en: "2026-12-06T12:00:00Z", cancelada_en: null,
  total: 40.25, items: [{ id: 9, producto_id: 3, presentacion_id: null, nombre: "Agua", presentacion: "", modificadores: [], cantidad: 1,
    nota: "Sin hielo", detalle: "Como viene", precio_unitario: 40.25, importe: 40.25, preparado: true }],
  comanda: { version: 1, cliente: "Ana", generada_en: "2026-12-06T12:01:00Z", texto: "Comanda", lineas: [{ item_id: 9, cantidad: 1, nombre: "Agua", detalle: "Como viene", nota: "Sin hielo" }] },
  pago: { metodo: "efectivo", total: 40.25, recibido: 50, cambio: 9.75, concepto: null, registrado_en: "2026-12-06T12:05:00Z" },
};

beforeEach(() => {
  request.mockReset();
  request.mockImplementation(async (path: string) => {
    if (path === "/turnos/actual") return { id: 1 };
    if (path === "/ordenes?filtro=todas") return [structuredClone(order)];
    if (path === "/ordenes/7") return structuredClone(order);
    if (path === "/menu") return [];
    if (path === "/ordenes/7/cobro") return {};
    if (path === "/ordenes/7/transferencia") throw new ApiError(409, "La orden ya está cerrada");
    throw new Error(`Unexpected API call ${path}`);
  });
});

describe("API order integration", () => {
  it("lists paid orders without requesting a payment-only transfer endpoint", async () => {
    const orders = await listApiOrders();
    expect(orders[0]).toMatchObject({ status: "closed", preparedLineIds: ["9"], sale: { totalCents: 4025, receivedCents: 5000, changeCents: 975 } });
    expect(request.mock.calls.some(([path]) => path.endsWith("/transferencia"))).toBe(false);
  });

  it("converts cash input cents to API pesos and returns the persisted closed order", async () => {
    const result = await apiOrderService.payCash?.({ orderId: "7", receivedCents: 5000, expectedRevision: 1, requestId: "cash" });
    expect(request).toHaveBeenCalledWith("/ordenes/7/cobro", expect.objectContaining({ method: "POST", body: { metodo: "efectivo", recibido: 50 } }));
    expect(result?.sale).toMatchObject({ method: "cash", totalCents: 4025 });
  });

  it("keeps stored order prices when catalog prices change", () => {
    const result = mapApiOrder(order, { categories: [], products: [{ id: "3", categoryId: "1", name: "Agua nueva", description: "", basePriceCents: 9900, allowsSpecialInstructions: true, optionGroups: [] }] });
    const line = result.comanda?.lines[0];
    if (!line) throw new Error("Expected saved receipt line");
    expect(calculateUnitPriceCents(line.productSnapshot, line.selection)).toBe(4025);
    expect(calculateTotalPriceCents(line.productSnapshot, line.selection, line.quantity)).toBe(4025);
    expect(line.productSnapshot.name).toBe("Agua");
  });

  it("builds a transfer ticket from the stored API payment after the transfer endpoint closes", async () => {
    const paid: ApiOrder = { ...order, pago: { ...order.pago!, metodo: "transferencia", recibido: null, cambio: null, concepto: "ELO-0612-0007-ANA" } };
    const mapped = mapApiOrder(paid, { categories: [], products: [] });
    expect(createSaleTicket(mapped)).toMatchObject({ concept: "ELO-0612-0007-ANA", totalCents: 4025 });
  });
});
