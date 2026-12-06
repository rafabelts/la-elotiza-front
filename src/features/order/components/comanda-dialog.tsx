"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { folioDateLabel, shortOrderReference } from "../display";
import type { KitchenOrder } from "../types";

export function ComandaDialog({ order, open, pendingChanges = false, onClose }: { order: KitchenOrder | null; open: boolean; pendingChanges?: boolean; onClose: () => void }) {
  if (!order?.comanda) return null;
  const { comanda } = order;
  const reference = shortOrderReference(order.folio);
  const date = folioDateLabel(order.folio);
  return (
    <Dialog open={open} title={pendingChanges ? "Última comanda confirmada" : "Comanda enviada a cocina"} onClose={onClose} className="comanda-dialog">
      <p className="comanda-dialog__hint">Orden de {comanda.customerName} · Folio #{reference}{date ? ` · ${date}` : ""} · revisión {comanda.revision}. {pendingChanges ? "Los cambios actuales aún no se enviaron a cocina." : "Puedes editarla antes del cobro; confirma los cambios para actualizar cocina."}</p>
      <section aria-label={`Comanda de ${comanda.customerName}, folio ${reference}${date ? ` del ${date}` : ""}`} className="comanda-paper">
        <div className="comanda-paper__eyebrow"><span>Comanda cocina</span><strong>Folio #{reference}{date ? ` · ${date}` : ""}</strong></div>
        <h3>{comanda.customerName}</h3>
        <ul>
          {comanda.lines.map((line) => (
            <li key={line.id}>
              <strong>{line.quantity} × {line.productSnapshot.name}</strong>
              {line.apiDetail ? <span>{line.apiDetail}</span> : line.productSnapshot.optionGroups.map((group) => {
                const selected = (line.selection[group.id] ?? []).map((id) => group.options.find((option) => option.id === id)?.label).filter(Boolean);
                return selected.length ? <span key={group.id}>{group.label}: {selected.join(", ")}</span> : null;
              })}
              {line.note && <em>Indicación: {line.note}</em>}
            </li>
          ))}
        </ul>
      </section>
      <div className="comanda-dialog__actions"><Button variant="outline" onClick={onClose}>Seguir editando</Button></div>
    </Dialog>
  );
}
