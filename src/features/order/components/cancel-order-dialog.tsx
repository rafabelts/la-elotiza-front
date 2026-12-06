"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { folioDateLabel, shortOrderReference } from "../display";

export function CancelOrderDialog({ open, folio, customerName, isSaving, error, onClose, onConfirm }: {
  open: boolean;
  folio?: string;
  customerName?: string;
  isSaving: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} title={`¿Cancelar la orden${customerName?.trim() ? ` de ${customerName.trim()}` : ""}?`} onClose={onClose} closeDisabled={isSaving} className="cancel-dialog">
      {folio && <p className="cancel-dialog__reference">Folio #{shortOrderReference(folio)}{folioDateLabel(folio) ? ` · ${folioDateLabel(folio)}` : ""}</p>}
      <p className="cancel-dialog__description">No se cobrará ni contará en las ventas o el corte de caja. Si la comanda ya se envió, avisa a cocina que no la prepare.</p>
      {error && <p role="alert" className="cancel-dialog__error">{error}</p>}
      <div className="cancel-dialog__actions">
        <Button variant="ghost" disabled={isSaving} onClick={onClose}>Volver</Button>
        <Button variant="ink" disabled={isSaving} onClick={onConfirm}>{isSaving ? "Cancelando…" : "Sí, cancelar orden"}</Button>
      </div>
    </Dialog>
  );
}
