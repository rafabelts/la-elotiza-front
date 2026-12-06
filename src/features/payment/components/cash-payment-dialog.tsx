"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { calculateCashChangeCents, parseCashInputCents } from "../rules";
import type { KitchenOrder } from "@/features/order/types";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

export function CashPaymentDialog({ order, open, isPaying, error, onClose, onPay }: {
  order: KitchenOrder;
  open: boolean;
  isPaying: boolean;
  error: string | null;
  onClose: () => void;
  onPay: (receivedCents: number) => void;
}) {
  const fieldId = useId();
  const [received, setReceived] = useState("");
  const totalCents = order.comanda?.totalCents ?? 0;
  const customerName = order.comanda?.customerName || order.draft.customerName || "cliente sin nombre";
  const receivedCents = parseCashInputCents(received);
  const isUnderpaid = receivedCents !== null && receivedCents < totalCents;
  const amountError = received.trim() === "" ? null
    : receivedCents === null ? "Escribe un monto válido con hasta dos decimales."
      : isUnderpaid ? "El efectivo recibido debe cubrir el total." : null;
  const changeCents = receivedCents !== null && !isUnderpaid
    ? calculateCashChangeCents(totalCents, receivedCents) : null;
  const canPayCash = order.status === "preparing" && !!order.comanda && receivedCents !== null && !amountError && !isPaying;

  return (
    <Dialog open={open} title={`Cobrar orden de ${customerName}`} onClose={onClose} closeDisabled={isPaying} className="cash-dialog">
      <p className="cash-dialog__reference">Folio #{shortOrderReference(order.folio)}{folioDateLabel(order.folio) ? ` · ${folioDateLabel(order.folio)}` : ""}</p>
      <div className="cash-dialog__summary">
        <span>Total de la venta</span>
        <strong>{currency.format(totalCents / 100)}</strong>
      </div>
      <p className="cash-dialog__method">Pago en efectivo</p>
      <Field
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
      {error && <p role="alert" className="cash-dialog__error">{error}</p>}
      <div className="cash-dialog__actions">
        <Button variant="ghost" disabled={isPaying} onClick={onClose}>Volver</Button>
        <Button disabled={!canPayCash} onClick={() => { if (receivedCents !== null) onPay(receivedCents); }}>
          {isPaying ? "Registrando cobro…" : "Confirmar cobro en efectivo"}
        </Button>
      </div>
    </Dialog>
  );
}
