"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { createSaleTicket } from "../rules";
import type { KitchenOrder, SaleTicket } from "@/features/order/types";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

function optionDetails(line: NonNullable<KitchenOrder["comanda"]>["lines"][number]): string[] {
  if (line.apiDetail) return [line.apiDetail];
  return line.productSnapshot.optionGroups.flatMap((group) => {
    const selected = (line.selection[group.id] ?? [])
      .map((id) => group.options.find((option) => option.id === id)?.label)
      .filter((label): label is string => !!label);
    return selected.length ? [`${group.label}: ${selected.join(", ")}`] : [];
  });
}

export function TicketDialog({ order, open, onClose }: {
  order: KitchenOrder | null;
  open: boolean;
  onClose: () => void;
}) {
  const [printError, setPrintError] = useState<string | null>(null);
  const [printMessage, setPrintMessage] = useState("");
  if (!order) return null;
  let ticket: SaleTicket | null = null;
  if (order.status === "closed" && order.sale && order.comanda) {
    try { ticket = createSaleTicket(order); } catch { ticket = null; }
  }

  function printTicket() {
    setPrintError(null);
    setPrintMessage("");
    try {
      if (typeof window.print !== "function") throw new Error("La impresión no está disponible en este navegador.");
      window.print();
      setPrintMessage("Se solicitó el diálogo de impresión. Confirma el resultado en tu impresora.");
    } catch {
      setPrintError("No se pudo abrir el diálogo de impresión. Puedes intentarlo otra vez; la venta ya quedó registrada.");
    }
  }

  return (
    <Dialog open={open} title="Ticket de venta" onClose={onClose} className="ticket-dialog">
      {!ticket ? <p role="alert" className="ticket-dialog__error">No se pudo mostrar el ticket de esta orden. La venta no se modificó.</p> : <>
      <p className="ticket-dialog__intro">Orden de {ticket.customerName} cobrada. La venta ya quedó registrada; imprimir no vuelve a cobrar.</p>
      <section className="ticket-paper" aria-label={`Ticket de venta de ${ticket.customerName}, folio ${shortOrderReference(ticket.folio)}${folioDateLabel(ticket.folio) ? ` del ${folioDateLabel(ticket.folio)}` : ""}`}>
        <header className="ticket-paper__header">
          <strong>LA ELOTIZA</strong>
          <span>Ticket de venta · Folio #{shortOrderReference(ticket.folio)}{folioDateLabel(ticket.folio) ? ` · ${folioDateLabel(ticket.folio)}` : ""}</span>
          <time dateTime={ticket.paidAt}>{new Date(ticket.paidAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}</time>
        </header>
        <p className="ticket-paper__customer">{ticket.customerName}</p>
        <ul className="ticket-paper__lines">
          {ticket.lines.map((line) => (
            <li key={line.id}>
              <strong>{line.quantity} × {line.productSnapshot.name}</strong>
              {optionDetails(line).map((detail) => <span key={detail}>{detail}</span>)}
              {line.note && <span>Indicación: {line.note}</span>}
            </li>
          ))}
        </ul>
        <dl className="ticket-paper__totals">
          <div><dt>Total</dt><dd>{currency.format(ticket.totalCents / 100)}</dd></div>
          <div><dt>Método</dt><dd>{ticket.method === "cash" ? "Efectivo" : "Transferencia"}</dd></div>
          {ticket.method === "cash" ? <>
            <div><dt>Recibido</dt><dd>{currency.format(ticket.receivedCents / 100)}</dd></div>
            <div><dt>Cambio</dt><dd>{currency.format(ticket.changeCents / 100)}</dd></div>
          </> : <div><dt>Concepto</dt><dd className="ticket-paper__concept">{ticket.concept}</dd></div>}
        </dl>
      </section>
      {printError && <p role="alert" className="ticket-dialog__error">{printError}</p>}
      {printMessage && <p role="status" className="ticket-dialog__status">{printMessage}</p>}
      </>}
      <div className="ticket-dialog__actions">
        <Button variant="outline" onClick={onClose}>Cerrar</Button>
        {ticket && <Button onClick={printTicket}>Imprimir ticket</Button>}
      </div>
    </Dialog>
  );
}
