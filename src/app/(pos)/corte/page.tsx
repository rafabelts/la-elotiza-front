"use client";

import { useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { parseCashInputCents } from "@/features/payment/rules";
import { CloseReceipt, CloseRecord } from "@/features/shift/components/close-record";
import { useShiftClose } from "@/features/shift/use-shift-close";
import type { ShiftCloseRecord, ShiftTransferDetail } from "@/features/shift/types";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dateTime = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });
const money = (cents: number) => currency.format(cents / 100);
const signedMoney = (cents: number) => `${cents < 0 ? "−" : cents > 0 ? "+" : ""}${money(Math.abs(cents))}`;

function TransferTable({ transfers }: { transfers: ShiftTransferDetail[] }) {
  return <section className="shift-panel" aria-labelledby="shift-transfers-title">
    <h2 id="shift-transfers-title">Transferencias del turno</h2>
    <div className="shift-table-scroll" role="region" aria-label="Detalle de transferencias" tabIndex={0}>
      <table className="shift-table"><thead><tr><th scope="col">Concepto</th><th scope="col">Cliente</th><th scope="col">Monto</th></tr></thead>
        <tbody>{transfers.map((transfer) => <tr key={transfer.orderId}><td className="shift-table__concept">{transfer.concept}</td><td>{transfer.customerName || "Sin nombre"}</td><td className="shift-table__amount">{money(transfer.totalCents)}</td></tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export default function CashClosePage() {
  const shift = useShiftClose();
  const [fundInput, setFundInput] = useState("");
  const [countInput, setCountInput] = useState("");
  const [fundTouched, setFundTouched] = useState(false);
  const [countTouched, setCountTouched] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const [printedClose, setPrintedClose] = useState<ShiftCloseRecord | null>(null);
  const snapshot = shift.snapshot;
  const hasFund = snapshot?.openingFundCents !== null && snapshot?.openingFundCents !== undefined;
  const fundCents = parseCashInputCents(fundInput);
  const countCents = parseCashInputCents(countInput);
  const fundError = fundTouched && fundCents === null ? "Escribe un monto válido con hasta dos decimales." : null;
  const countError = countTouched && countCents === null ? "Escribe un monto válido con hasta dos decimales." : null;
  const expected = snapshot?.totals.expectedCashCents ?? null;
  const variance = expected !== null && countCents !== null ? countCents - expected : null;
  const closeHistory = snapshot?.closeHistory ?? [];

  async function openShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setFundTouched(true); setFeedback(null);
    if (fundCents === null) return;
    try { await shift.openShift(fundCents); setFundInput(""); setFundTouched(false); setFeedback("Fondo inicial guardado para este turno."); }
    catch { /* The hook exposes the service error. */ }
  }

  function print(record: ShiftCloseRecord) {
    setPrintError(null); setPrintMessage(null);
    flushSync(() => setPrintedClose(record));
    try {
      if (typeof window.print !== "function") throw new Error("La impresión no está disponible.");
      window.print();
      setPrintMessage("Se solicitó el diálogo de impresión. Confirma el resultado en tu impresora.");
    } catch { setPrintError("No se pudo abrir el diálogo de impresión. El corte quedó guardado; puedes volver a imprimirlo."); }
  }

  async function closeShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setCountTouched(true); setFeedback(null);
    if (countCents === null) return;
    try {
      const record = await shift.closeShift(countCents);
      setCountInput(""); setCountTouched(false);
      setFeedback("Corte guardado. Se solicitará el diálogo de impresión.");
      print(record);
    } catch { /* The hook exposes the service error. */ }
  }

  return <main className="shift-screen">
    <header className="shift-screen__header"><h1>Corte de caja</h1><p>{snapshot?.startedAt ? <>Turno iniciado el <time dateTime={snapshot.startedAt}>{dateTime.format(new Date(snapshot.startedAt))}</time></> : "Turno actual"}</p></header>
    {shift.isLoading ? <p role="status" className="shift-state">Cargando corte de caja…</p> : null}
    {shift.isError ? <div role="alert" className="shift-state"><p>No se pudo cargar el turno.</p><Button variant="outline" onClick={() => { void shift.refresh(); }}>Reintentar</Button></div> : null}
    {!shift.isLoading && !shift.isError && snapshot ? <>
      {feedback ? <p role="status" className="shift-feedback">{feedback}</p> : null}
      {shift.mutationError ? <p role="alert" className="shift-feedback shift-feedback--error">{shift.mutationError}</p> : null}
      <section className="shift-panel shift-count" aria-labelledby="shift-count-title"><h2 id="shift-count-title">Cuenta el efectivo</h2>
          {!hasFund ? <form noValidate onSubmit={(event) => { void openShift(event); }}>
            <div className="shift-count__entry">
            <p className="shift-count__hint">Registra el fondo inicial antes de cerrar el turno. Puede ser cero.</p>
            <label htmlFor="shift-fund">Fondo inicial</label>
            <input id="shift-fund" type="text" inputMode="decimal" autoComplete="off" value={fundInput} onChange={(event) => setFundInput(event.target.value)} onBlur={() => setFundTouched(true)} aria-invalid={!!fundError} aria-describedby={fundError ? "shift-fund-error" : "shift-fund-hint"} />
            {fundError ? <p id="shift-fund-error" className="shift-count__error">{fundError}</p> : <p id="shift-fund-hint" className="shift-count__hint">Pesos mexicanos, hasta dos decimales.</p>}
            <Button type="submit" variant="ink" disabled={shift.isOpening}>{shift.isOpening ? "Guardando fondo…" : "Guardar fondo inicial"}</Button>
            </div>
          </form> : <form noValidate onSubmit={(event) => { void closeShift(event); }}>
            <div className="shift-count__entry">
            <label htmlFor="shift-counted">Dinero en el cajón</label>
            <input id="shift-counted" type="text" inputMode="decimal" autoComplete="off" value={countInput} onChange={(event) => setCountInput(event.target.value)} onBlur={() => setCountTouched(true)} aria-invalid={!!countError} aria-describedby={countError ? "shift-counted-error" : "shift-counted-hint"} />
            {countError ? <p id="shift-counted-error" className="shift-count__error">{countError}</p> : <p id="shift-counted-hint" className="shift-count__hint">Pesos mexicanos, hasta dos decimales.</p>}
            <Button type="submit" variant="ink" disabled={shift.isClosing}>{shift.isClosing ? "Guardando corte…" : "Cerrar turno e imprimir"}</Button>
            </div>
            <div className="shift-count__reconciliation">
              <dl className="shift-count__summary"><div><dt>Debería haber</dt><dd>{expected === null ? "Pendiente" : money(expected)}</dd></div><div><dt>Contado</dt><dd>{countCents === null ? "Pendiente" : money(countCents)}</dd></div><div className="shift-count__difference"><dt>Diferencia</dt><dd>{variance === null ? "Pendiente" : signedMoney(variance)}</dd></div></dl>
              {variance !== null ? <p className="shift-count__hint">{variance === 0 ? "La caja coincide." : variance > 0 ? "Hay efectivo de más." : "Falta efectivo en el cajón."}</p> : null}
            </div>
          </form>}
      </section>
      <div className="shift-metrics" aria-label="Resumen del turno">
        <section className="shift-metric shift-metric--sales"><h2>Venta del turno</h2><strong>{money(snapshot.totals.totalSalesCents)}</strong><p>{snapshot.totals.saleCount} {snapshot.totals.saleCount === 1 ? "venta" : "ventas"}</p></section>
        <section className="shift-metric shift-metric--cash"><h2>Efectivo esperado</h2><strong>{expected === null ? "Pendiente" : money(expected)}</strong><p>{hasFund ? `Incluye fondo ${money(snapshot.openingFundCents ?? 0)}` : "Registra el fondo inicial"}</p></section>
        <section className="shift-metric shift-metric--transfer"><h2>Transferencias</h2><strong>{money(snapshot.totals.transferSalesCents)}</strong><p>{snapshot.transferSales.length} {snapshot.transferSales.length === 1 ? "transferencia" : "transferencias"}</p></section>
      </div>
      {snapshot.transferSales.length > 0 ? <TransferTable transfers={snapshot.transferSales} /> : null}
      {closeHistory.length > 0 ? <section className="shift-history" aria-labelledby="shift-history-title">
        <h2 id="shift-history-title">Cortes guardados</h2>
        <div className="shift-history__list">{closeHistory.slice(0, 3).map((record) => <CloseRecord key={record.id} record={record} onPrint={() => print(record)}
          printError={printedClose?.id === record.id ? printError : null} printMessage={printedClose?.id === record.id ? printMessage : null} />)}</div>
        <div className="shift-history__footer"><Link href="/corte/historial" className="shift-history__all">Ver todos</Link></div>
      </section> : null}
    </> : null}
    <div className="shift-print-host" aria-hidden="true">{printedClose ? <CloseReceipt record={printedClose} /> : null}</div>
  </main>;
}
