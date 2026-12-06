"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { buildWhatsAppShareUrl, calculateCashChangeCents, parseCashInputCents, transferConceptForOrder } from "../rules";
import type { KitchenOrder } from "@/features/order/types";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

export function CashPaymentDialog({ order, open, isPaying, error, onClose, onPay, onPayTransfer }: {
  order: KitchenOrder;
  open: boolean;
  isPaying: boolean;
  error: string | null;
  onClose: () => void;
  onPay: (receivedCents: number) => void;
  onPayTransfer?: () => void;
}) {
  const fieldId = useId();
  const [received, setReceived] = useState("");
  const [method, setMethod] = useState<"cash" | "transfer">("cash");
  const [handoffMessage, setHandoffMessage] = useState("");
  const [handoffError, setHandoffError] = useState("");
  const totalCents = order.comanda?.totalCents ?? 0;
  const customerName = order.comanda?.customerName || order.draft.customerName || "cliente sin nombre";
  const concept = order.transferDetails?.concept ?? transferConceptForOrder(order.folio);
  const receivedCents = parseCashInputCents(received);
  const isUnderpaid = receivedCents !== null && receivedCents < totalCents;
  const amountError = received.trim() === "" ? null
    : receivedCents === null ? "Escribe un monto válido con hasta dos decimales."
      : isUnderpaid ? "El efectivo recibido debe cubrir el total." : null;
  const changeCents = receivedCents !== null && !isUnderpaid
    ? calculateCashChangeCents(totalCents, receivedCents) : null;
  const canPayCash = order.status === "preparing" && !!order.comanda && receivedCents !== null && !amountError && !isPaying;
  const canPayTransfer = order.status === "preparing" && !!order.comanda && !!onPayTransfer && !isPaying;

  function selectMethod(next: "cash" | "transfer") {
    setMethod(next);
    setHandoffMessage("");
    setHandoffError("");
  }

  async function copyConcept() {
    setHandoffMessage("");
    setHandoffError("");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(concept);
      setHandoffMessage("Concepto copiado. Compártelo con el cliente.");
    } catch {
      setHandoffError("No se pudo copiar el concepto. Puedes seleccionarlo y copiarlo manualmente.");
    }
  }

  function openWhatsApp() {
    setHandoffMessage("");
    setHandoffError("");
    let opened: Window | null = null;
    try {
      const url = order.transferDetails?.whatsappUrl ?? buildWhatsAppShareUrl({ folio: order.folio, totalCents, concept });
      opened = window.open("", "_blank");
      if (!opened) throw new Error("Popup blocked");
      opened.opener = null;
      opened.location.replace(url);
      setHandoffMessage("Se abrió una ventana para compartir por WhatsApp. Elige al destinatario y envía el mensaje allí.");
    } catch {
      try { opened?.close(); } catch { /* The failed handoff is already reported below. */ }
      setHandoffError("No se pudo abrir WhatsApp. Copia el concepto para compartirlo con el cliente.");
    }
  }

  return (
    <Dialog open={open} title={`Cobrar orden de ${customerName}`} onClose={onClose} closeDisabled={isPaying} className="cash-dialog">
      <p className="cash-dialog__reference">Folio #{shortOrderReference(order.folio)}{folioDateLabel(order.folio) ? ` · ${folioDateLabel(order.folio)}` : ""}</p>
      <div className="cash-dialog__summary">
        <span>Total de la venta</span>
        <strong>{currency.format(totalCents / 100)}</strong>
      </div>
      {onPayTransfer ? <div className="cash-dialog__method" role="group" aria-label="Forma de pago">
        <button type="button" aria-pressed={method === "cash"} disabled={isPaying} onClick={() => selectMethod("cash")}>Efectivo</button>
        <button type="button" aria-pressed={method === "transfer"} disabled={isPaying} onClick={() => selectMethod("transfer")}>Transferencia</button>
      </div> : <div className="cash-dialog__method" role="group" aria-label="Forma de pago"><span>Efectivo</span></div>}
      {method === "cash" ? <><Field
        id={fieldId}
        label="Con cuánto paga"
        hint="Ingresa el monto en pesos. Se aceptan hasta dos decimales."
        error={amountError ?? undefined}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={received}
        disabled={isPaying}
        onChange={(event) => setReceived(event.target.value)}
        className="cash-dialog__input"
      />
      <Button variant="outline" className="cash-dialog__exact" disabled={isPaying}
        onClick={() => setReceived((totalCents / 100).toFixed(2))}>Monto exacto</Button>
      <div className="cash-dialog__change">
        <span>Cambio</span>
        <output aria-live="polite" aria-atomic="true" aria-label={`Cambio: ${changeCents === null ? "pendiente" : currency.format(changeCents / 100)}`}>
          {changeCents === null ? "—" : currency.format(changeCents / 100)}
        </output>
      </div>
      </> : <div className="transfer-dialog__details">
        <p className="transfer-dialog__label">Concepto para el cliente</p>
        <p className="transfer-dialog__concept" aria-label={`Concepto de transferencia: ${concept}`}>{concept}</p>
        <p className="transfer-dialog__hint">El cliente debe usar este concepto al transferir. Confirma el pago solo después de comprobarlo.</p>
        <div className="transfer-dialog__share-actions">
          <Button variant="outline" disabled={isPaying} onClick={() => { void copyConcept(); }}>Copiar concepto</Button>
          <Button variant="outline" disabled={isPaying} onClick={openWhatsApp}>Abrir WhatsApp</Button>
        </div>
        {handoffMessage && <p role="status" className="transfer-dialog__feedback">{handoffMessage}</p>}
        {handoffError && <p role="alert" className="cash-dialog__error">{handoffError}</p>}
      </div>}
      {error && <p role="alert" className="cash-dialog__error">{error}</p>}
      <div className="cash-dialog__actions">
        <Button variant="ghost" disabled={isPaying} onClick={onClose}>Volver</Button>
        <Button disabled={method === "cash" ? !canPayCash : !canPayTransfer} onClick={() => {
          if (method === "transfer") onPayTransfer?.();
          else if (receivedCents !== null) onPay(receivedCents);
        }}>
          {isPaying ? "Registrando cobro…" : method === "cash" ? "Confirmar cobro en efectivo" : "Registrar transferencia como pagada"}
        </Button>
      </div>
    </Dialog>
  );
}
