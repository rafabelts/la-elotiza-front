"use client";

import Link from "next/link";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { CloseReceipt, CloseRecord } from "@/features/shift/components/close-record";
import type { ShiftCloseRecord } from "@/features/shift/types";
import { useShiftClose } from "@/features/shift/use-shift-close";

export default function CashCloseHistoryPage() {
  const shift = useShiftClose();
  const [printedClose, setPrintedClose] = useState<ShiftCloseRecord | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const records = shift.snapshot?.closeHistory ?? [];

  function print(record: ShiftCloseRecord) {
    setPrintError(null);
    setPrintMessage(null);
    flushSync(() => setPrintedClose(record));
    try {
      if (typeof window.print !== "function") throw new Error("La impresión no está disponible.");
      window.print();
      setPrintMessage("Se solicitó el diálogo de impresión. Confirma el resultado en tu impresora.");
    } catch {
      setPrintError("No se pudo abrir el diálogo de impresión. El corte quedó guardado; puedes volver a imprimirlo.");
    }
  }

  return <main className="shift-screen">
    <header className="shift-screen__header shift-history-page__header">
      <div><h1>Historial de cortes</h1><p>Consulta y vuelve a imprimir los cortes guardados en este dispositivo.</p></div>
      <Link href="/corte" className="shift-history-page__back">Volver a Corte</Link>
    </header>
    {shift.isLoading ? <p role="status" className="shift-state">Cargando historial de cortes…</p> : null}
    {shift.isError ? <div role="alert" className="shift-state"><p>No se pudo cargar el historial de cortes.</p><Button variant="outline" onClick={() => { void shift.refresh(); }}>Reintentar</Button></div> : null}
    {!shift.isLoading && !shift.isError && records.length === 0 ? <p role="status" className="shift-state">Aún no hay cortes guardados.</p> : null}
    {!shift.isLoading && !shift.isError && records.length > 0 ? <div className="shift-history__list">
      {records.map((record) => <CloseRecord key={record.id} headingLevel={2} record={record} onPrint={() => print(record)}
        printError={printedClose?.id === record.id ? printError : null} printMessage={printedClose?.id === record.id ? printMessage : null} />)}
    </div> : null}
    <div className="shift-print-host" aria-hidden="true">{printedClose ? <CloseReceipt record={printedClose} /> : null}</div>
  </main>;
}
