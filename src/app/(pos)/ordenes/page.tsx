"use client";

import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CancelOrderDialog } from "@/features/order/components/cancel-order-dialog";
import { OrderEditorDialog } from "@/features/order/components/order-editor-dialog";
import { isOrderActiveForPreparation, preparationProgress } from "@/features/order/preparation-rules";
import { hasUnconfirmedChanges } from "@/features/order/lifecycle-rules";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { useOrderLifecycle } from "@/features/order/use-order-lifecycle";
import type { KitchenOrder } from "@/features/order/types";
import { CashPaymentDialog } from "@/features/payment/components/cash-payment-dialog";
import { TicketDialog } from "@/features/payment/components/ticket-dialog";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
type Filter = "preparing" | "delivered" | "cancelled" | "all";
const filters: { key: Filter; label: string; empty: string }[] = [
  { key: "preparing", label: "En preparación", empty: "No hay órdenes en preparación." },
  { key: "delivered", label: "Entregadas", empty: "No hay órdenes entregadas." },
  { key: "cancelled", label: "Canceladas", empty: "No hay órdenes canceladas." },
  { key: "all", label: "Todas", empty: "No hay órdenes registradas." },
];

function matchesFilter(order: KitchenOrder, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "cancelled") return order.status === "cancelled";
  if (filter === "delivered") return order.status !== "cancelled" && Boolean(order.deliveredAt);
  return isOrderActiveForPreparation(order) || (order.status === "preparing" && !order.comanda);
}

function orderStatus(order: KitchenOrder, preparedCount: number, totalCount: number) {
  if (order.status === "cancelled") return { text: "Cancelada", tone: "neutral" as const };
  if (order.deliveredAt) return { text: "Entregada", tone: "neutral" as const };
  if (!order.comanda && order.status === "preparing") return { text: "Sin confirmar", tone: "warm" as const };
  if (order.status === "closed") return { text: "Pagada", tone: "neutral" as const };
  if (totalCount > 0 && preparedCount === totalCount) return { text: "Lista, llamar", tone: "ready" as const };
  return { text: "Preparando", tone: "warm" as const };
}

function paymentLabel(order: KitchenOrder) {
  if (order.status === "cancelled") return "No se cobró";
  if (order.status !== "closed") return "Por cobrar";
  return order.sale?.method === "transfer" ? "Pagada por transferencia" : "Pagada en efectivo";
}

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
  const [filter, setFilter] = useState<Filter>("preparing");
  const [ticketOrder, setTicketOrder] = useState<KitchenOrder | null>(null);
  const [editorOrderId, setEditorOrderId] = useState<string | null>(null);
  const [paymentOrderId, setPaymentOrderId] = useState<string | null>(null);
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [paymentAttemptOrderId, setPaymentAttemptOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const visibleOrders = lifecycle.orders.filter((order) => matchesFilter(order, filter));
  const paymentOrder = lifecycle.orders.find((order) => order.id === paymentOrderId) ?? null;
  const editorOrder = lifecycle.orders.find((order) => order.id === editorOrderId) ?? null;
  const orderToCancel = lifecycle.orders.find((order) => order.id === cancelOrderId) ?? null;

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

  async function pay(order: KitchenOrder, method: "cash" | "transfer", receivedCents?: number) {
    if (order.status !== "preparing" || !order.comanda || hasUnconfirmedChanges(order.draft, order) || lifecycle.isPaying) return;
    setPaymentAttemptOrderId(order.id);
    try {
      const closed = method === "cash"
        ? await lifecycle.payCash(order.id, receivedCents ?? 0)
        : await lifecycle.payTransfer(order.id);
      setPaymentOrderId(null);
      setPaymentAttemptOrderId(null);
      setTicketOrder(closed);
      setFeedback({ kind: "success", message: `Se cobró ${orderDisplayName(closed)}. Puedes ver e imprimir el ticket.` });
    } catch {
      // The payment dialog shows the service error and remains open for retry.
    }
  }

  async function toggleLine(order: KitchenOrder, lineId: string, prepared: boolean) {
    setFeedback(null);
    setPendingOrderId(order.id);
    try {
      await lifecycle.setLinePrepared(order.id, lineId, prepared);
      setFeedback({ kind: "success", message: prepared ? `Producto marcado como listo en ${orderDisplayName(order)}.` : `Producto marcado como pendiente en ${orderDisplayName(order)}.` });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "No se pudo actualizar la preparación." });
    } finally {
      setPendingOrderId(null);
    }
  }

  async function deliver(order: KitchenOrder) {
    setFeedback(null);
    setPendingOrderId(order.id);
    try {
      await lifecycle.deliverOrder(order.id);
      setFeedback({ kind: "success", message: `Se entregó ${orderDisplayName(order)}.` });
    } catch (error) {
      setFeedback({ kind: "error", message: error instanceof Error ? error.message : "No se pudo entregar la orden." });
    } finally {
      setPendingOrderId(null);
    }
  }

  return (
    <main className="orders-screen">
      <header className="orders-screen__header">
        <h1 ref={headingRef} tabIndex={-1}>Órdenes</h1>
        <div role="group" aria-label="Filtrar órdenes" className="orders-filters">
          {filters.map(({ key, label }) => (
            <button key={key} type="button" className={`orders-filters__button ${filter === key ? "orders-filters__button--active" : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
      </header>
      {feedback?.kind === "success" ? <p role="status" className="orders-screen__feedback">{feedback.message}</p> : null}
      {feedback?.kind === "error" ? <p role="alert" className="orders-screen__feedback orders-screen__feedback--error">{feedback.message}</p> : null}
      {lifecycle.isLoading ? <p role="status" className="orders-screen__state">Cargando órdenes…</p> : null}
      {lifecycle.isError ? (
        <div role="alert" className="orders-screen__state">
          <p>No se pudieron cargar las órdenes.</p>
          <Button variant="outline" onClick={() => { void lifecycle.refresh(); }}>Reintentar</Button>
        </div>
      ) : null}
      {!lifecycle.isLoading && !lifecycle.isError && visibleOrders.length === 0 ? (
        <p role="status" className="orders-screen__state">{filters.find(({ key }) => key === filter)?.empty}</p>
      ) : null}
      {!lifecycle.isLoading && !lifecycle.isError && visibleOrders.length > 0 ? (
        <div className="orders-grid">
          {visibleOrders.map((order) => {
            const source = order.comanda ?? order.draft;
            const lines = source.lines;
            const { preparedCount, totalCount } = preparationProgress(order);
            const status = orderStatus(order, preparedCount, totalCount);
            const active = isOrderActiveForPreparation(order);
            const canPay = order.status === "preparing" && !!order.comanda && !hasUnconfirmedChanges(order.draft, order);
            const busy = lifecycle.isUpdatingPreparation && pendingOrderId === order.id;
            const productCount = lines.reduce((count, line) => count + line.quantity, 0);
            const folioDate = folioDateLabel(order.folio);
            const accessibleOrder = `orden de ${source.customerName || "cliente sin nombre"}, folio ${shortOrderReference(order.folio)}${folioDate ? ` del ${folioDate}` : ""}`;
            return (
              <article className={`orders-card ${active && totalCount > 0 && preparedCount === totalCount ? "orders-card--ready" : ""}`} key={order.id} aria-label={accessibleOrder}>
                <header className="orders-card__header">
                  <div>
                    <h2>{source.customerName || "Sin nombre"}</h2>
                    <p>Folio #{shortOrderReference(order.folio)}{folioDate ? ` · ${folioDate}` : ""} · {productCount} {productCount === 1 ? "producto" : "productos"} · {paymentLabel(order)}</p>
                  </div>
                  <Badge tone={status.tone}>{status.text}</Badge>
                </header>
                {lines.length > 0 ? (
                  <ul className="orders-card__lines">
                    {lines.map((line, index) => {
                      const prepared = (order.preparedLineIds ?? []).includes(line.id);
                      const details = line.apiDetail ? [line.apiDetail] : line.productSnapshot.optionGroups.flatMap((group) => {
                        const selected = (line.selection[group.id] ?? [])
                          .map((id) => group.options.find((option) => option.id === id)?.label)
                          .filter((label): label is string => Boolean(label));
                        return selected.length ? [`${group.label}: ${selected.join(", ")}`] : [];
                      });
                      const content = <>
                        <span className="orders-card__line-title">{line.quantity} × {line.productSnapshot.name}</span>
                        {details.map((detail) => <small key={detail}>{detail}</small>)}
                        {line.note ? <span className="orders-card__note">Indicación: {line.note}</span> : null}
                        <span className="orders-card__line-state">{prepared ? "Listo" : "Pendiente"}</span>
                      </>;
                      return (
                        <li key={line.id}>
                          {active ? (
                            <button
                              type="button"
                              className={`orders-card__line-button ${prepared ? "orders-card__line-button--prepared" : ""}`}
                              aria-label={`${prepared ? "Marcar pendiente" : "Marcar listo"}: ${line.productSnapshot.name}, producto ${index + 1}, ${accessibleOrder}`}
                              aria-pressed={prepared}
                              disabled={lifecycle.isUpdatingPreparation}
                              onClick={() => { void toggleLine(order, line.id, !prepared); }}
                            >
                              <span className="orders-card__line-mark" aria-hidden="true">{prepared ? "✓" : ""}</span>
                              <span className="orders-card__line-content">{content}</span>
                            </button>
                          ) : <div className="orders-card__line-readonly"><span className="orders-card__line-mark" aria-hidden="true">{prepared ? "✓" : ""}</span><span className="orders-card__line-content">{content}</span></div>}
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="orders-card__no-lines">Sin productos en la comanda.</p>}
                <div className="orders-card__summary">
                  <progress className="orders-card__progress" max={Math.max(totalCount, 1)} value={preparedCount} aria-label={`Preparación de la ${accessibleOrder}`} />
                  <div className="orders-card__summary-row"><span>{preparedCount} de {totalCount} listos</span><strong>{order.comanda ? currency.format(order.comanda.totalCents / 100) : "Sin comanda"}</strong></div>
                  {active || order.status === "preparing" ? (
                    <div className="orders-card__actions">
                      {order.status === "preparing" ? <Button variant="outline" aria-label={`Editar ${accessibleOrder}`} disabled={lifecycle.isPaying || lifecycle.isUpdatingPreparation} onClick={(event) => { editOpenerRef.current = event.currentTarget; setFeedback(null); setEditorOrderId(order.id); }}>Editar</Button> : null}
                      {canPay ? <Button aria-label={`Cobrar ${accessibleOrder}`} disabled={lifecycle.isPaying || lifecycle.isUpdatingPreparation} onClick={() => { setFeedback(null); setPaymentAttemptOrderId(null); setPaymentOrderId(order.id); }}>Cobrar</Button> : null}
                      {order.status === "preparing" && !canPay ? <p className="orders-card__payment-note">Confirma los cambios para poder cobrar.</p> : null}
                      {order.status === "closed" ? <Button variant="outline" aria-label={`Ver ticket de la ${accessibleOrder}`} onClick={() => setTicketOrder(order)}>Ver ticket</Button> : null}
                      {order.status === "closed" ? <Button variant="ink" disabled={lifecycle.isUpdatingPreparation || lifecycle.isPaying} onClick={() => { void deliver(order); }}>
                        {busy ? "Entregando…" : `Entregar a ${source.customerName || "cliente"}`}
                      </Button> : null}
                      {order.status === "preparing" ? <Button variant="danger" className="orders-card__cancel" aria-label={`Cancelar ${accessibleOrder}`} disabled={lifecycle.isSaving || lifecycle.isPaying || lifecycle.isUpdatingPreparation} onClick={(event) => { cancelOpenerRef.current = event.currentTarget; setFeedback(null); setCancelError(null); setCancelOrderId(order.id); }}>Cancelar orden</Button> : null}
                    </div>
                  ) : order.status === "closed" ? <div className="orders-card__actions"><Button variant="outline" aria-label={`Ver ticket de la ${accessibleOrder}`} onClick={() => setTicketOrder(order)}>Ver ticket</Button></div> : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
      {editorOrder && (
        <OrderEditorDialog key={editorOrder.id} order={editorOrder} onClose={() => setEditorOrderId(null)}
          onSaved={(folio, customerName) => { setEditorOrderId(null); setFeedback({ kind: "success", message: `Comanda de ${customerName} (folio ${shortOrderReference(folio)}${folioDateLabel(folio) ? ` del ${folioDateLabel(folio)}` : ""}) actualizada en cocina.` }); window.setTimeout(() => editOpenerRef.current?.focus(), 0); }} />
      )}
      {paymentOrder?.status === "preparing" && paymentOrder.comanda && !hasUnconfirmedChanges(paymentOrder.draft, paymentOrder) ? (
        <CashPaymentDialog key={paymentOrder.id} order={paymentOrder} open isPaying={lifecycle.isPaying} error={paymentAttemptOrderId === paymentOrder.id ? lifecycle.paymentError : null}
          onClose={() => setPaymentOrderId(null)} onPay={(receivedCents) => { void pay(paymentOrder, "cash", receivedCents); }}
          onPayTransfer={() => { void pay(paymentOrder, "transfer"); }} />
      ) : null}
      {orderToCancel?.status === "preparing" ? <CancelOrderDialog open folio={orderToCancel.folio} customerName={orderToCancel.comanda?.customerName || orderToCancel.draft.customerName}
        isSaving={lifecycle.isSaving} error={cancelError}
        onClose={closeCancel} onConfirm={() => { void cancel(orderToCancel); }} /> : null}
      <TicketDialog key={ticketOrder?.id ?? "none"} order={ticketOrder} open={!!ticketOrder} onClose={() => setTicketOrder(null)} />
    </main>
  );
}
