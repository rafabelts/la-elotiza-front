"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ShiftCloseRecord } from "../types";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dateTime = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });
const accessibleDateTime = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "medium" });
const money = (cents: number) => currency.format(cents / 100);
const signedMoney = (cents: number) => `${cents < 0 ? "−" : cents > 0 ? "+" : ""}${money(Math.abs(cents))}`;

export function CloseReceipt({ record }: { record: ShiftCloseRecord }) {
  return <article className="shift-print" aria-label="Corte de caja imprimible">
    <header className="shift-print__header"><strong>LA ELOTIZA</strong><h3>Corte de caja</h3><p>Turno <time dateTime={record.startedAt}>{dateTime.format(new Date(record.startedAt))}</time> – <time dateTime={record.closedAt}>{dateTime.format(new Date(record.closedAt))}</time></p></header>
    <dl className="shift-print__totals">
      <div><dt>Ventas ({record.totals.saleCount})</dt><dd>{money(record.totals.totalSalesCents)}</dd></div>
      <div><dt>Ventas en efectivo</dt><dd>{money(record.totals.cashSalesCents)}</dd></div>
      <div><dt>Transferencias</dt><dd>{money(record.totals.transferSalesCents)}</dd></div>
      <div><dt>Fondo inicial</dt><dd>{money(record.openingFundCents)}</dd></div>
      <div><dt>Efectivo esperado</dt><dd>{money(record.totals.expectedCashCents)}</dd></div>
      <div><dt>Efectivo contado</dt><dd>{money(record.countedCashCents)}</dd></div>
      <div className="shift-print__variance"><dt>Diferencia de caja</dt><dd>{signedMoney(record.varianceCents)}</dd></div>
    </dl>
    {record.transferSales.length ? <section className="shift-print__transfers" aria-label="Transferencias del corte"><h4>Transferencias</h4><ul>{record.transferSales.map((transfer) => <li key={transfer.orderId}><span>{transfer.concept} · {transfer.customerName || "Sin nombre"}</span><strong>{money(transfer.totalCents)}</strong></li>)}</ul></section> : null}
  </article>;
}

export function CloseRecord({ record, onPrint, printError, printMessage, headingLevel = 3 }: { record: ShiftCloseRecord; onPrint: () => void; printError: string | null; printMessage: string | null; headingLevel?: 2 | 3 }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = `shift-close-details-${record.id}`;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const closedAtLabel = accessibleDateTime.format(new Date(record.closedAt));
  return <section className="shift-close-record" aria-label={`Corte cerrado el ${dateTime.format(new Date(record.closedAt))}`}>
    <div className="shift-close-record__summary">
      <div className="shift-close-record__identity">
        <Heading><time dateTime={record.closedAt}>{dateTime.format(new Date(record.closedAt))}</time></Heading>
        <p>{record.totals.saleCount} {record.totals.saleCount === 1 ? "venta" : "ventas"}</p>
      </div>
      <div className="shift-close-record__figures">
        <p><span>Ventas ({record.totals.saleCount})</span><strong>{money(record.totals.totalSalesCents)}</strong></p>
        <p><span>Diferencia de caja</span><strong>{signedMoney(record.varianceCents)}</strong></p>
      </div>
      <Button variant="outline" aria-label={`${expanded ? "Ocultar detalle" : "Ver detalle"} del corte cerrado el ${closedAtLabel}`} aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded((current) => !current)}>{expanded ? "Ocultar detalle" : "Ver detalle"}</Button>
    </div>
    {printError ? <p role="alert" className="shift-feedback shift-feedback--error">{printError}</p> : null}
    {printMessage ? <p role="status" className="shift-feedback">{printMessage}</p> : null}
    <div id={detailsId} className="shift-close-record__details" hidden={!expanded}>
      <div className="shift-close-record__actions"><Button variant="outline" aria-label={`Imprimir corte cerrado el ${closedAtLabel}`} onClick={onPrint}>Imprimir corte</Button></div>
      <CloseReceipt record={record} />
    </div>
  </section>;
}
