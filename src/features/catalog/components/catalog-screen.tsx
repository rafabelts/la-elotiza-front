"use client";

import { isMockData } from "@/lib/api/config";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { OrderPanel } from "@/features/order/components/order-panel";
import { CancelOrderDialog } from "@/features/order/components/cancel-order-dialog";
import { ComandaDialog } from "@/features/order/components/comanda-dialog";
import { TicketDialog } from "@/features/payment/components/ticket-dialog";
import { hasUnconfirmedChanges } from "@/features/order/lifecycle-rules";
import { shortOrderReference } from "@/features/order/display";
import { useDraftOrder } from "@/features/order/use-draft-order";
import { useOrderLifecycle } from "@/features/order/use-order-lifecycle";
import type { Catalog, CatalogCategory, CatalogProduct, ProductSelection } from "../types";
import { ProductConfiguratorDialog } from "./product-configurator-dialog";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const subscribeToUrl = () => () => {};
const getOrderIdFromUrl = () => new URLSearchParams(window.location.search).get("order");
const getServerOrderId = () => null;

const categoryClasses = new Map([
  ["esquites", "catalog-card--esquites"],
  ["elotes", "catalog-card--elotes"],
  ["especiales", "catalog-card--especiales"],
  ["bebidas", "catalog-card--bebidas"],
]);

function categoryClass(category: CatalogCategory): string {
  const name = category.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return categoryClasses.get(category.id) ?? categoryClasses.get(name) ?? "catalog-card--especiales";
}

export type PreparedConfiguration = {
  product: CatalogProduct;
  selection: ProductSelection;
  quantity: number;
  note: string;
  totalPriceCents: number;
};

type SavedMenuStatus = {
  savedAt: number;
  isRefreshing: boolean;
  onRetry: () => void;
};

type RecentConfirmation = { folio: string; customerName: string; updated: boolean };

export function CatalogScreen({ catalog, savedMenu }: { catalog: Catalog; savedMenu?: SavedMenuStatus }) {
  const [categoryId, setCategoryId] = useState(catalog.categories[0]?.id ?? "");
  const [activeProduct, setActiveProduct] = useState<CatalogProduct | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [recentConfirmation, setRecentConfirmation] = useState<RecentConfirmation | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [clearedRequestedOrder, setClearedRequestedOrder] = useState(false);
  const orderIdFromUrl = useSyncExternalStore(subscribeToUrl, getOrderIdFromUrl, getServerOrderId);
  const requestedOrderId = clearedRequestedOrder ? null : orderIdFromUrl;
  const [comandaOpen, setComandaOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [hydratedOrderId, setHydratedOrderId] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const order = useDraftOrder(catalog);
  const lifecycle = useOrderLifecycle();
  const activeOrder = lifecycle.orders.find((item) => item.id === (activeOrderId ?? requestedOrderId)) ?? null;
  const isOpeningOrder = Boolean(requestedOrderId && hydratedOrderId !== requestedOrderId);
  const isClosed = activeOrder?.status === "closed";
  const confirmationState = isClosed ? "closed" : activeOrder?.comanda
    ? hasUnconfirmedChanges(order.draft, activeOrder) ? "pending" : "confirmed"
    : "draft";

  useEffect(() => {
    if (recentConfirmation) confirmationRef.current?.focus();
  }, [recentConfirmation]);

  useEffect(() => {
    if (!requestedOrderId || lifecycle.isLoading || hydratedOrderId === requestedOrderId) return;
    const savedOrder = lifecycle.orders.find((item) => item.id === requestedOrderId && (item.status === "preparing" || item.status === "closed"));
    if (!savedOrder) return;
    queueMicrotask(() => {
      order.loadDraft(savedOrder.draft);
      setHydratedOrderId(savedOrder.id);
    });
  }, [requestedOrderId, hydratedOrderId, lifecycle.isLoading, lifecycle.orders, order]);

  function clearCurrentOrder() {
    order.resetDraft();
    setActiveOrderId(null);
    setClearedRequestedOrder(true);
    setHydratedOrderId(null);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }

  async function confirmOrder() {
    if (isOpeningOrder || !order.canConfirm || lifecycle.isSaving || confirmationState === "confirmed" || isClosed) return;
    try {
      const saved = await lifecycle.confirm(order.draft, activeOrderId ?? requestedOrderId ?? undefined);
      clearCurrentOrder();
      setActionMessage("");
      setRecentConfirmation({ folio: saved.folio, customerName: saved.comanda?.customerName ?? saved.draft.customerName, updated: saved.revision > 1 });
    } catch {
      // The service error remains visible in the order panel; retain the draft for retry.
    }
  }

  async function cancelOrder() {
    if (isOpeningOrder || lifecycle.isSaving || isClosed) return;
    try {
      const cancelled = await lifecycle.cancel(order.draft, activeOrderId ?? requestedOrderId ?? undefined);
      clearCurrentOrder();
      setCancelOpen(false);
      setRecentConfirmation(null);
      setActionMessage(`Orden #${shortOrderReference(cancelled.folio)} de ${cancelled.draft.customerName || "cliente sin nombre"} cancelada. No cuenta en ventas ni en el corte de caja.`);
    } catch {
      // Keep the dialog and the draft open so the cancellation can be retried.
    }
  }

  const editingLine = editingLineId
    ? order.lines.find((view) => view.line.id === editingLineId)
    : undefined;
  const initial = editingLine
    ? {
        product: activeProduct ?? editingLine.product,
        selection: editingLine.line.selection,
        quantity: editingLine.line.quantity,
        note: editingLine.line.note,
        totalPriceCents: editingLine.totalPriceCents,
      }
    : undefined;

  useEffect(() => {
    if (!activeProduct) openerRef.current?.focus();
  }, [activeProduct]);
  const category = catalog.categories.find((item) => item.id === categoryId) ?? catalog.categories[0];
  const products = catalog.products.filter((item) => item.categoryId === category?.id);

  return (
    <div className="catalog-layout">
      <section aria-labelledby="catalog-heading" className="catalog-main">
        <div className="catalog-intro">
          <div>
            <h1 id="catalog-heading" className="text-2xl font-extrabold tracking-[-0.01em]">Tomar orden</h1>
            <p className="mt-1 text-sm text-muted">Elige productos, personalízalos y revisa tu orden.</p>
          </div>
          <div className="catalog-intro__actions">
            <a href="#orden-actual" className="catalog-order-link">Ver orden · {order.itemCount} {order.itemCount === 1 ? "producto" : "productos"}</a>
            {isMockData() && <p className="catalog-provisional">Menú y precios de demostración</p>}
          </div>
        </div>

        {recentConfirmation && (
          <div ref={confirmationRef} role="status" tabIndex={-1} className="catalog-confirmation">
            <div>
              <strong>{recentConfirmation.updated ? "Comanda actualizada en cocina" : "Comanda enviada a cocina"}</strong>
              <p>Orden #{shortOrderReference(recentConfirmation.folio)} de {recentConfirmation.customerName}. Ya puedes tomar otra orden.</p>
            </div>
            <div className="catalog-confirmation__actions">
              <Link href="/ordenes">Ver en Órdenes</Link>
            </div>
          </div>
        )}

        {savedMenu && (
          <div className="catalog-saved-menu" role="status">
            <div>
              <p className="catalog-saved-menu__title">Mostrando menú guardado en este dispositivo</p>
              <p>Los precios pueden estar desactualizados. Última actualización: <time dateTime={new Date(savedMenu.savedAt).toISOString()}>{new Date(savedMenu.savedAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}</time>.</p>
            </div>
            <Button variant="outline" disabled={savedMenu.isRefreshing} onClick={savedMenu.onRetry}>
              {savedMenu.isRefreshing ? "Actualizando…" : "Reintentar actualización"}
            </Button>
          </div>
        )}

        {catalog.categories.length > 0 ? (
          <>
            <div role="group" aria-label="Categorías del menú" className="catalog-filters">
              {catalog.categories.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  aria-pressed={item.id === category?.id}
                  onClick={() => setCategoryId(item.id)}
                  className={`catalog-filter ${item.id === category?.id ? `catalog-filter--active ${categoryClass(item)}` : ""}`}
                >
                  {item.name}
                </button>
              ))}
            </div>
            {products.length > 0 ? (
              <div className="catalog-grid" aria-label={`Productos de ${category.name}`}>
                {products.map((product) => {
                  const sizeGroup = product.optionGroups.find((group) => group.priceRole === "base");
                  const startingPrice = sizeGroup?.options.length
                    ? Math.min(...sizeGroup.options.map((option) => option.priceCents))
                    : product.basePriceCents;
                  return (
                    <button
                      type="button"
                      disabled={isOpeningOrder || lifecycle.isSaving || isClosed}
                      key={product.id}
                      className={`catalog-card ${categoryClass(category)}`}
                      onClick={(event) => { openerRef.current = event.currentTarget; setEditingLineId(null); setActiveProduct(product); }}
                      aria-label={`${product.name}, ${sizeGroup ? "desde " : ""}${currency.format(startingPrice / 100)}. Personalizar`}
                    >
                      <span className="catalog-card__name">{product.name}</span>
                      <span className="catalog-card__description">{product.description}</span>
                      <span className="catalog-card__price">{sizeGroup ? "desde " : ""}{currency.format(startingPrice / 100)}</span>
                    </button>
                  );
                })}
              </div>
            ) : <p className="catalog-empty" role="status">No hay productos en esta categoría.</p>}
          </>
        ) : <p className="catalog-empty" role="status">El menú aún no tiene categorías.</p>}

        {actionMessage && <p role="status" className="catalog-action-message">{actionMessage}</p>}
        {requestedOrderId && !lifecycle.isLoading && !activeOrder && !lifecycle.isError && (
          <div role="alert" className="catalog-action-message">No se encontró la orden. <Button variant="outline" onClick={clearCurrentOrder}>Empezar nueva orden</Button></div>
        )}
        {requestedOrderId && lifecycle.isError && (
          <div role="alert" className="catalog-action-message">No se pudo abrir la orden. <Button variant="outline" onClick={() => { void lifecycle.refresh(); }}>Reintentar</Button> <Button variant="ghost" onClick={clearCurrentOrder}>Empezar nueva orden</Button></div>
        )}
      </section>
      {isOpeningOrder ? <aside className="order-panel order-panel__opening" role="status">{lifecycle.isLoading ? "Abriendo orden…" : lifecycle.isError ? "La orden no está disponible." : !activeOrder ? "La orden no está disponible." : "Preparando orden para edición…"}</aside> : <OrderPanel
        customerName={order.draft.customerName}
        lines={order.lines}
        itemCount={order.itemCount}
        totalCents={order.totalCents}
        draftIssue={order.draftIssue}
        mutationError={order.mutationError ?? lifecycle.mutationError ?? (lifecycle.isError ? "No se pudieron cargar las órdenes. Reintenta antes de confirmar." : null)}
        orderFolio={activeOrder?.folio}
        confirmationState={confirmationState}
        isSaving={lifecycle.isSaving}
        onConfirm={lifecycle.isLoading || lifecycle.isError ? undefined : () => { void confirmOrder(); }}
        onViewComanda={activeOrder?.status === "preparing" && activeOrder.comanda ? () => { setComandaOpen(true); } : undefined}
        onViewTicket={isClosed ? () => setTicketOpen(true) : undefined}
        onCancelOrder={isClosed ? undefined : () => { setCancelOpen(true); }}
        onCustomerNameChange={(name) => { if (lifecycle.isSaving || isClosed) return; setRecentConfirmation(null); order.setCustomerName(name); }}
        onEditLine={(lineId) => {
          if (lifecycle.isSaving || isClosed) return;
          const view = order.lines.find((item) => item.line.id === lineId);
          if (!view) return;
          openerRef.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
          setActionMessage("");
          setEditingLineId(lineId);
          setActiveProduct(catalog.products.find((product) => product.id === view.line.productId) ?? view.product);
        }}
        onSetLineQuantity={(lineId, quantity) => {
          if (lifecycle.isSaving || isClosed) return;
          if (order.setLineQuantity(lineId, quantity)) setActionMessage("");
        }}
        onRemoveLine={(lineId) => {
          if (lifecycle.isSaving || isClosed) return;
          if (!order.removeLine(lineId)) return;
          setActionMessage("Producto quitado de la orden.");
        }}
        onResetDraft={() => {
          clearCurrentOrder();
          setRecentConfirmation(null);
          setActionMessage("Puedes empezar una nueva orden.");
        }}
      />}
      <ComandaDialog order={activeOrder} open={comandaOpen} pendingChanges={confirmationState === "pending"} onClose={() => setComandaOpen(false)} />
      <TicketDialog order={activeOrder} open={ticketOpen} onClose={() => setTicketOpen(false)} />
      <CancelOrderDialog open={cancelOpen} folio={activeOrder?.folio} customerName={order.draft.customerName} isSaving={lifecycle.isSaving} error={lifecycle.mutationError} onClose={() => setCancelOpen(false)} onConfirm={() => { void cancelOrder(); }} />
      {activeProduct && (
        <ProductConfiguratorDialog
          key={editingLineId ?? activeProduct.id}
          product={activeProduct}
          onClose={() => { setActiveProduct(null); setEditingLineId(null); }}
          error={order.mutationError}
          onAccept={(configuration) => {
            const input = {
              productId: configuration.product.id,
              selection: configuration.selection,
              quantity: configuration.quantity,
              note: configuration.note,
            };
            const saved = editingLineId
              ? order.updateLine(editingLineId, input)
              : order.addLine(input);
            if (!saved) return;
            setRecentConfirmation(null);
            setActionMessage(editingLineId ? "" : "Producto agregado al borrador.");
            setActiveProduct(null);
            setEditingLineId(null);
          }}
          initial={initial}
        />
      )}
    </div>
  );
}
