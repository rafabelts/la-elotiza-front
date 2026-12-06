"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useCatalog } from "@/features/catalog/use-catalog";
import { ProductConfiguratorDialog } from "@/features/catalog/components/product-configurator-dialog";
import type { Catalog, CatalogProduct } from "@/features/catalog/types";
import { folioDateLabel, shortOrderReference } from "../display";
import { hasUnconfirmedChanges } from "../lifecycle-rules";
import type { KitchenOrder } from "../types";
import { useDraftOrder } from "../use-draft-order";
import { useOrderLifecycle } from "../use-order-lifecycle";
import { OrderPanel } from "./order-panel";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

type Props = {
  order: KitchenOrder;
  onClose: () => void;
  onSaved: (folio: string, customerName: string) => void;
};

export function OrderEditorDialog({ order, onClose, onSaved }: Props) {
  const catalog = useCatalog();
  const customerName = order.comanda?.customerName || order.draft.customerName;
  const title = `Editar orden de ${customerName}`;

  if (catalog.isPending) {
    return <Dialog open title={title} onClose={onClose} className="order-editor-dialog"><p role="status">Cargando menú para editar la orden de {customerName}…</p></Dialog>;
  }
  if (catalog.isError) {
    return (
      <Dialog open title={title} onClose={onClose} className="order-editor-dialog">
        <div role="alert" className="order-editor__state">
          <p>No se pudo cargar el menú para editar la orden.</p>
          <Button variant="outline" onClick={() => { void catalog.refetch(); }}>Reintentar</Button>
        </div>
      </Dialog>
    );
  }
  return <LoadedOrderEditor order={order} catalog={catalog.data.catalog} onClose={onClose} onSaved={onSaved} />;
}

function LoadedOrderEditor({ order, catalog, onClose, onSaved }: Props & { catalog: Catalog }) {
  const draft = useDraftOrder(catalog, order.draft);
  const lifecycle = useOrderLifecycle();
  const [categoryId, setCategoryId] = useState(catalog.categories[0]?.id ?? "");
  const [activeProduct, setActiveProduct] = useState<CatalogProduct | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const [saveAttempted, setSaveAttempted] = useState(false);
  const editable = order.status === "preparing" && Boolean(order.comanda);
  const changed = hasUnconfirmedChanges(draft.draft, order);
  const category = catalog.categories.find((item) => item.id === categoryId) ?? catalog.categories[0];
  const products = catalog.products.filter((item) => item.categoryId === category?.id);
  const editingView = editingLineId ? draft.lines.find((item) => item.line.id === editingLineId) : undefined;
  const initial = editingView ? {
    product: activeProduct ?? editingView.product,
    selection: editingView.line.selection,
    quantity: editingView.line.quantity,
    note: editingView.line.note,
    totalPriceCents: editingView.totalPriceCents,
  } : undefined;
  const customerName = order.comanda?.customerName || order.draft.customerName;

  useEffect(() => {
    if (!activeProduct) openerRef.current?.focus();
  }, [activeProduct]);

  async function save() {
    if (!editable || !changed || !draft.canConfirm || lifecycle.isSaving) return;
    setSaveAttempted(true);
    try {
      const saved = await lifecycle.confirm(draft.draft, order.id);
      onSaved(saved.folio, saved.comanda?.customerName ?? saved.draft.customerName);
    } catch {
      // Keep the edited draft and error visible for retry.
    }
  }

  return (
    <>
      <Dialog open title={`Editar orden de ${customerName}`} onClose={onClose} className="order-editor-dialog" closeDisabled={lifecycle.isSaving}>
        {!editable ? (
          <div role="alert" className="order-editor__state">
            <p>Esta orden ya no está disponible para editar.</p>
            <Button variant="outline" onClick={onClose}>Volver a Órdenes</Button>
          </div>
        ) : (
          <>
            <p className="order-editor__hint">Folio #{shortOrderReference(order.folio)}{folioDateLabel(order.folio) ? ` · ${folioDateLabel(order.folio)}` : ""} · Revisa los cambios y confirma para actualizar la comanda en cocina.</p>
            <div className="order-editor__layout">
              <section aria-label="Agregar productos a la orden" className="order-editor__catalog">
                <h3>Agregar productos</h3>
                {catalog.categories.length > 0 ? (
                  <>
                    <div role="group" aria-label="Categorías del menú" className="order-editor__filters">
                      {catalog.categories.map((item) => (
                        <button key={item.id} type="button" aria-pressed={item.id === category?.id}
                          className={`order-editor__filter${item.id === category?.id ? " order-editor__filter--active" : ""}`}
                          disabled={lifecycle.isSaving} onClick={() => setCategoryId(item.id)}>{item.name}</button>
                      ))}
                    </div>
                    {products.length > 0 ? <div className="order-editor__products">
                      {products.map((product) => {
                        const sizeGroup = product.optionGroups.find((group) => group.priceRole === "base");
                        const startingPrice = sizeGroup?.options.length
                          ? Math.min(...sizeGroup.options.map((option) => option.priceCents)) : product.basePriceCents;
                        return <button key={product.id} type="button" className="order-editor__product" disabled={lifecycle.isSaving}
                          onClick={(event) => { openerRef.current = event.currentTarget; setEditingLineId(null); setActiveProduct(product); }}
                          aria-label={`Agregar ${product.name}, desde ${currency.format(startingPrice / 100)}`}>
                          <strong>{product.name}</strong><span>desde {currency.format(startingPrice / 100)}</span>
                        </button>;
                      })}
                    </div> : <p role="status" className="order-editor__empty">No hay productos en esta categoría.</p>}
                  </>
                ) : <p role="status" className="order-editor__empty">El menú aún no tiene categorías.</p>}
              </section>
              <OrderPanel embeddedEditor customerName={draft.draft.customerName} lines={draft.lines}
                itemCount={draft.itemCount} totalCents={draft.totalCents} draftIssue={draft.draftIssue}
                mutationError={draft.mutationError ?? (saveAttempted ? lifecycle.mutationError : null)}
                confirmationState={changed ? "pending" : "confirmed"}
                isSaving={lifecycle.isSaving}
                onConfirm={changed && draft.canConfirm ? () => { void save(); } : undefined}
                onCustomerNameChange={(name) => { if (!lifecycle.isSaving) draft.setCustomerName(name); }}
                onEditLine={(lineId) => {
                  if (lifecycle.isSaving) return;
                  const view = draft.lines.find((item) => item.line.id === lineId);
                  if (!view) return;
                  openerRef.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
                  setEditingLineId(lineId);
                  setActiveProduct(view.product);
                }}
                onSetLineQuantity={(lineId, quantity) => { if (!lifecycle.isSaving) draft.setLineQuantity(lineId, quantity); }}
                onRemoveLine={(lineId) => { if (!lifecycle.isSaving) draft.removeLine(lineId); }}
                onResetDraft={() => {}}
              />
            </div>
          </>
        )}
      </Dialog>
      {activeProduct && (
        <ProductConfiguratorDialog key={editingLineId ?? activeProduct.id} product={activeProduct}
          initial={initial} error={draft.mutationError}
          onClose={() => { setActiveProduct(null); setEditingLineId(null); }}
          onAccept={(configuration) => {
            if (lifecycle.isSaving) return;
            const input = { productId: configuration.product.id, selection: configuration.selection,
              quantity: configuration.quantity, note: configuration.note };
            const saved = editingLineId ? draft.updateLine(editingLineId, input) : draft.addLine(input);
            if (saved) { setActiveProduct(null); setEditingLineId(null); }
          }} />
      )}
    </>
  );
}
