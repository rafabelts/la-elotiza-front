"use client";

import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CancelOrderDialog } from "@/features/order/components/cancel-order-dialog";
import { OrderEditorDialog } from "@/features/order/components/order-editor-dialog";
import { CashPaymentDialog } from "@/features/payment/components/cash-payment-dialog";
import { TicketDialog } from "@/features/payment/components/ticket-dialog";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { hasUnconfirmedChanges } from "@/features/order/lifecycle-rules";
import { useOrderLifecycle } from "@/features/order/use-order-lifecycle";
import type { KitchenOrder } from "@/features/order/types";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
type Filter = "preparing" | "cancelled" | "all";
const filters: { key: Filter; label: string; empty: string }[] = [
  { key: "preparing", label: "En preparación", empty: "No hay órdenes en preparación." },
  { key: "cancelled", label: "Canceladas", empty: "No hay órdenes canceladas." },
  { key: "all", label: "Todas", empty: "No hay órdenes registradas." },
];

function orderDisplayName(order: KitchenOrder) {
  const customerName = order.comanda?.customerName || order.draft.customerName || "cliente sin nombre";
  const date = folioDateLabel(order.folio);
  return `la orden de ${customerName} (folio ${shortOrderReference(order.folio)}${date ? ` del ${date}` : ""})`;
}

type Feedback = { kind: "success" | "error"; message: string };

export default function OrdersPage() {
  const lifecycle = useOrderLifecycle();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const editOpenerRef = useRef<HTMLButtonElement | null>(null);
  const cancelOpenerRef = useRef<HTMLButtonElement | null>(null);
  const paymentOpenerRef = useRef<HTMLButtonElement | null>(null);
  const ticketOpenerRef = useRef<HTMLButtonElement | null>(null);
  const [filter, setFilter] = useState<Filter>("preparing");
  const [editorOrderId, setEditorOrderId] = useState<string | null>(null);
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [paymentOrderId, setPaymentOrderId] = useState<string | null>(null);
  const [paymentAttemptOrderId, setPaymentAttemptOrderId] = useState<string | null>(null);
  const [ticketOrder, setTicketOrder] = useState<KitchenOrder | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const visibleOrders = lifecycle.orders.filter((order) => filter === "all" || (filter === "preparing" ? order.status === "preparing" : order.status === "cancelled"));
  const editorOrder = lifecycle.orders.find((order) => order.id === editorOrderId) ?? null;
  const orderToCancel = lifecycle.orders.find((order) => order.id === cancelOrderId) ?? null;
  const orderToPay = lifecycle.orders.find((order) => order.id === paymentOrderId) ?? null;

  async function pay(order: KitchenOrder, method: "cash" | "transfer", receivedCents?: number) {
    if (method === "cash" && receivedCents === undefined) return;
    setPaymentAttemptOrderId(order.id);
    try {
      const paid = method === "cash"
        ? await lifecycle.payCash(order.id, receivedCents ?? 0)
        : await lifecycle.payTransfer(order.id);
      setPaymentOrderId(null);
      setPaymentAttemptOrderId(null);
      setFilter("all");
      setTicketOrder(paid);
      setFeedback({ kind: "success", message: `Se cobró ${orderDisplayName(paid)} por ${method === "cash" ? "efectivo" : "transferencia"}.` });
    } catch {
      // The payment error remains in the dialog for retry.
    }
  }

  async function cancel(order: KitchenOrder) {
    setFeedback(null);
    setCancelError(null);
    try {
      await lifecycle.cancel(order.draft, order.id);
      setCancelOrderId(null);
      setFeedback({ kind: "success", message: `Se canceló ${orderDisplayName(order)}.` });
      window.setTimeout(() => {
        if (cancelOpenerRef.current?.isConnected) cancelOpenerRef.current.focus();
        else headingRef.current?.focus();
      }, 0);
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : "No se pudo cancelar la orden.");
    }
  }

  function closeCancel() {
    if (lifecycle.isSaving) return;
    setCancelOrderId(null);
    setCancelError(null);
    window.setTimeout(() => cancelOpenerRef.current?.focus(), 0);
  }

  return <main className="orders-screen">
    <header className="orders-screen__header">
      <h1 ref={headingRef} tabIndex={-1}>Órdenes</h1>
      <div role="group" aria-label="Filtrar órdenes" className="orders-filters">
        {filters.map(({ key, label }) => <button key={key} type="button" className={`orders-filters__button ${filter === key ? "orders-filters__button--active" : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
      </div>
    </header>
    {feedback?.kind === "success" ? <p role="status" className="orders-screen__feedback">{feedback.message}</p> : null}
    {feedback?.kind === "error" ? <p role="alert" className="orders-screen__feedback orders-screen__feedback--error">{feedback.message}</p> : null}
    {lifecycle.isLoading ? <p role="status" className="orders-screen__state">Cargando órdenes…</p> : null}
    {lifecycle.isError ? <div role="alert" className="orders-screen__state"><p>No se pudieron cargar las órdenes.</p><Button variant="outline" onClick={() => { void lifecycle.refresh(); }}>Reintentar</Button></div> : null}
    {!lifecycle.isLoading && !lifecycle.isError && visibleOrders.length === 0 ? <p role="status" className="orders-screen__state">{filters.find(({ key }) => key === filter)?.empty}</p> : null}
    {!lifecycle.isLoading && !lifecycle.isError && visibleOrders.length > 0 ? <div className="orders-grid">
      {visibleOrders.map((order) => {
        const source = order.comanda ?? order.draft;
        const hasPendingChanges = order.status === "preparing" && !!order.comanda && hasUnconfirmedChanges(order.draft, order);
        const lines = source.lines;
        const productCount = lines.reduce((count, line) => count + line.quantity, 0);
        const folioDate = folioDateLabel(order.folio);
        const accessibleOrder = `orden de ${source.customerName || "cliente sin nombre"}, folio ${shortOrderReference(order.folio)}${folioDate ? ` del ${folioDate}` : ""}`;
        return <article className="orders-card" key={order.id} aria-label={accessibleOrder}>
          <header className="orders-card__header"><div><h2>{source.customerName || "Sin nombre"}</h2><p>Folio #{shortOrderReference(order.folio)}{folioDate ? ` · ${folioDate}` : ""} · {productCount} {productCount === 1 ? "producto" : "productos"}</p></div><Badge tone={order.status === "preparing" ? "warm" : "neutral"}>{order.status === "cancelled" ? "Cancelada" : order.status === "closed" ? "Pagada" : "Preparando"}</Badge></header>
          {lines.length > 0 ? <ul className="orders-card__lines">{lines.map((line) => {
            const details = line.productSnapshot.optionGroups.flatMap((group) => {
              const selected = (line.selection[group.id] ?? []).map((id) => group.options.find((option) => option.id === id)?.label).filter((label): label is string => Boolean(label));
              return selected.length ? [`${group.label}: ${selected.join(", ")}`] : [];
            });
            return <li key={line.id}><div className="orders-card__line-readonly"><span className="orders-card__line-content"><span className="orders-card__line-title">{line.quantity} × {line.productSnapshot.name}</span>{details.map((detail) => <small key={detail}>{detail}</small>)}{line.note ? <span className="orders-card__note">Indicación: {line.note}</span> : null}</span></div></li>;
          })}</ul> : <p className="orders-card__no-lines">Sin productos en la comanda.</p>}
          <div className="orders-card__summary"><div className="orders-card__summary-row"><span>{order.status === "cancelled" ? "Orden cancelada" : order.status === "closed" ? order.sale?.method === "transfer" ? "Pagada por transferencia" : "Pagada en efectivo" : "Por cobrar"}</span><strong>{order.comanda ? currency.format(order.comanda.totalCents / 100) : "Sin comanda"}</strong></div>
            {order.status === "preparing" ? <div className="orders-card__actions">
              {order.comanda ? <Button variant="outline" aria-label={`Editar ${accessibleOrder}`} disabled={lifecycle.isSaving} onClick={(event) => { editOpenerRef.current = event.currentTarget; setFeedback(null); setEditorOrderId(order.id); }}>Editar</Button> : null}
              {order.comanda && !hasPendingChanges ? <Button aria-label={`Cobrar ${accessibleOrder}`} disabled={lifecycle.isSaving || lifecycle.isPaying} onClick={(event) => { paymentOpenerRef.current = event.currentTarget; setFeedback(null); setPaymentAttemptOrderId(null); setPaymentOrderId(order.id); }}>Cobrar</Button> : null}
              {hasPendingChanges ? <p className="orders-card__payment-notice">Confirma los cambios para poder cobrar.</p> : null}
              <Button variant="danger" className="orders-card__cancel" aria-label={`Cancelar ${accessibleOrder}`} disabled={lifecycle.isSaving} onClick={(event) => { cancelOpenerRef.current = event.currentTarget; setFeedback(null); setCancelError(null); setCancelOrderId(order.id); }}>Cancelar orden</Button>
            </div> : order.status === "closed" && order.sale ? <div className="orders-card__actions"><Button variant="outline" aria-label={`Ver ticket de la ${accessibleOrder}`} onClick={(event) => { ticketOpenerRef.current = event.currentTarget; setTicketOrder(order); }}>Ver ticket</Button></div> : null}
          </div>
        </article>;
      })}
    </div> : null}
    {editorOrder && <OrderEditorDialog key={editorOrder.id} order={editorOrder} onClose={() => setEditorOrderId(null)} onSaved={(folio, customerName) => { setEditorOrderId(null); setFeedback({ kind: "success", message: `Comanda de ${customerName} (folio ${shortOrderReference(folio)}${folioDateLabel(folio) ? ` del ${folioDateLabel(folio)}` : ""}) actualizada en cocina.` }); window.setTimeout(() => editOpenerRef.current?.focus(), 0); }} />}
    {orderToCancel?.status === "preparing" ? <CancelOrderDialog open folio={orderToCancel.folio} customerName={orderToCancel.comanda?.customerName || orderToCancel.draft.customerName} isSaving={lifecycle.isSaving} error={cancelError} onClose={closeCancel} onConfirm={() => { void cancel(orderToCancel); }} /> : null}
    {orderToPay?.status === "preparing" ? <CashPaymentDialog key={orderToPay.id} order={orderToPay} open isPaying={lifecycle.isPaying} error={paymentAttemptOrderId === orderToPay.id ? lifecycle.paymentError : null} onClose={() => { if (lifecycle.isPaying) return; setPaymentOrderId(null); window.setTimeout(() => paymentOpenerRef.current?.focus(), 0); }} onPay={(receivedCents) => { void pay(orderToPay, "cash", receivedCents); }} onPayTransfer={() => { void pay(orderToPay, "transfer"); }} /> : null}
    <TicketDialog order={ticketOrder} open={ticketOrder !== null} onClose={() => { setTicketOrder(null); window.setTimeout(() => (ticketOpenerRef.current ?? paymentOpenerRef.current)?.focus(), 0); }} />
  </main>;
}
