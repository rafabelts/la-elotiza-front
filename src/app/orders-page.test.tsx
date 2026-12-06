import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { cancelMockOrder, confirmMockOrder, listMockOrders, orderStorageKey, payCashMockOrder } from "@/features/order/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { resetOrderService, setOrderService } from "@/features/order/service";
import type { KitchenOrder } from "@/features/order/types";
import OrdersPage from "./(pos)/ordenes/page";
import HomePage from "./(pos)/page";

function renderWithQuery(ui: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
}

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
    this.querySelector<HTMLButtonElement>("button")?.focus();
  }) });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  }) });
});

afterEach(() => {
  resetOrderService();
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

it("recovers a saved API draft without a comanda and allows confirming it from the board", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const confirmed = await confirmMockOrder({ draft, requestId: "recovery-fixture" });
  let saved: KitchenOrder = { ...confirmed, id: "7", folio: "7", revision: 0, comanda: null };
  const confirm = vi.fn(async () => { saved = { ...confirmed, id: "7", folio: "7" }; return saved; });
  setOrderService({ list: async () => [saved], confirm, cancel: vi.fn() });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: "orden de Ana, folio 7" });
  expect(card).toHaveTextContent("Sin confirmar");
  expect(within(card).queryByRole("button", { name: /Cobrar/ })).not.toBeInTheDocument();
  expect(within(card).queryByRole("button", { name: /Marcar/ })).not.toBeInTheDocument();
  await user.click(within(card).getByRole("button", { name: "Editar orden de Ana, folio 7" }));
  const editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  const panel = await within(editor).findByRole("complementary", { name: "Orden actual" });
  expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
  const confirmButton = within(panel).getByRole("button", { name: "Confirmar cambios" });
  expect(confirmButton).toBeEnabled();
  await user.click(confirmButton);
  await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ orderId: "7", expectedRevision: 0, draft })));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar orden de Ana" })).not.toBeInTheDocument());
});

it("can cancel an empty API draft left behind by an interrupted save", async () => {
  let saved: KitchenOrder = { id: "8", folio: "8", revision: 0, status: "preparing", comanda: null,
    draft: { customerName: "Ana", lines: [] }, createdAt: "2026-12-06T12:00:00Z", updatedAt: "2026-12-06T12:00:00Z" };
  const cancel = vi.fn(async () => { saved = { ...saved, status: "cancelled" }; return saved; });
  setOrderService({ list: async () => [saved], confirm: vi.fn(), cancel });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: "orden de Ana, folio 8" });
  await user.click(within(card).getByRole("button", { name: "Cancelar orden de Ana, folio 8" }));
  const dialog = screen.getByRole("dialog", { name: "¿Cancelar la orden de Ana?" });
  await user.click(within(dialog).getByRole("button", { name: "Sí, cancelar orden" }));
  await waitFor(() => expect(cancel).toHaveBeenCalledWith(expect.objectContaining({ orderId: "8", expectedRevision: 0 })));
  await waitFor(() => expect(screen.queryByRole("article", { name: "orden de Ana, folio 8" })).not.toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Canceladas" }));
  expect(await screen.findByRole("article", { name: "orden de Ana, folio 8" })).toHaveTextContent("Cancelada");
});

it("distinguishes two customers with the same name and daily number by date", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Rafa");
  const first = await confirmMockOrder({ draft, requestId: "rafa-december" },
    () => new Date("2026-01-01T05:59:00.000Z"));
  const second = await confirmMockOrder({ draft, requestId: "rafa-january" },
    () => new Date("2026-01-01T06:01:00.000Z"));
  expect(shortOrderReference(first.folio)).toBe("0001");
  expect(shortOrderReference(second.folio)).toBe("0001");

  renderWithQuery(<OrdersPage />);
  const firstCard = await screen.findByRole("article", { name: "orden de Rafa, folio 0001 del 31/12/2025" });
  const secondCard = screen.getByRole("article", { name: "orden de Rafa, folio 0001 del 01/01/2026" });
  expect(firstCard).toHaveTextContent("Folio #0001 · 31/12/2025");
  expect(secondCard).toHaveTextContent("Folio #0001 · 01/01/2026");
  expect(firstCard).not.toBe(secondCard);
});

it("lists confirmed orders once, separates cancelled orders, and edits in place", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 2, note: "" }, "water"), "Ana");
  const active = await confirmMockOrder({ draft, requestId: "confirm-active" });
  await cancelMockOrder({ draft, requestId: "cancel-draft" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(active.folio)} del ${folioDateLabel(active.folio)}` });
  expect(card).toHaveTextContent("2 × Agua natural");
  expect(card).toHaveTextContent(`Folio #${shortOrderReference(active.folio)}`);
  expect(card).not.toHaveTextContent(active.folio);
  expect(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(active.folio)} del ${folioDateLabel(active.folio)}` })).toHaveTextContent("Editar");
  await user.click(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(active.folio)} del ${folioDateLabel(active.folio)}` }));
  const editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  expect(within(editor).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
  expect(editor).toHaveTextContent(`Folio #${shortOrderReference(active.folio)}`);
  expect(editor).not.toHaveTextContent(active.folio);
  expect(within(editor).queryByRole("button", { name: "Cerrar sin guardar" })).not.toBeInTheDocument();
  expect(window.location.pathname).toBe("/");
  await user.click(within(editor).getByRole("button", { name: "Cerrar" }));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "Canceladas" }));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByText("Cancelada")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Editar orden/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Todas" }));
  expect(screen.getAllByRole("article")).toHaveLength(2);
});

it("offers cancellation on a confirmed card, requires confirmation, and moves it to Canceladas", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const order = await confirmMockOrder({ draft, requestId: "cancel-from-board" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const accessibleOrder = `orden de Ana, folio ${shortOrderReference(order.folio)} del ${folioDateLabel(order.folio)}`;
  const card = await screen.findByRole("article", { name: accessibleOrder });
  const opener = within(card).getByRole("button", { name: `Cancelar ${accessibleOrder}` });
  expect(opener).toHaveTextContent("Cancelar orden");
  await user.click(opener);
  let dialog = screen.getByRole("dialog", { name: "¿Cancelar la orden de Ana?" });
  expect(dialog).toHaveTextContent(`Folio #${shortOrderReference(order.folio)}`);
  expect((await listMockOrders())[0].status).toBe("preparing");
  await user.click(within(dialog).getByRole("button", { name: "Volver" }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  await waitFor(() => expect(opener).toHaveFocus());
  expect((await listMockOrders())[0].status).toBe("preparing");

  await user.click(opener);
  dialog = screen.getByRole("dialog", { name: "¿Cancelar la orden de Ana?" });
  await user.click(within(dialog).getByRole("button", { name: "Sí, cancelar orden" }));
  await waitFor(() => expect(screen.queryByRole("article", { name: accessibleOrder })).not.toBeInTheDocument());
  expect(screen.getByText(/Se canceló la orden de Ana/)).toHaveAttribute("role", "status");
  expect((await listMockOrders())[0]).toMatchObject({ id: order.id, status: "cancelled" });
  await user.click(screen.getByRole("button", { name: "Canceladas" }));
  const cancelledCard = screen.getByRole("article", { name: accessibleOrder });
  expect(cancelledCard).toHaveTextContent("Cancelada");
  expect(within(cancelledCard).queryByRole("button", { name: /Cancelar|Editar/ })).not.toBeInTheDocument();
});

it("keeps the cancellation confirmation open after a failed write, then retries", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const order = await confirmMockOrder({ draft, requestId: "cancel-retry" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(order.folio)} del ${folioDateLabel(order.folio)}` });
  await user.click(within(card).getByRole("button", { name: /Cancelar orden de Ana/ }));
  const dialog = screen.getByRole("dialog", { name: "¿Cancelar la orden de Ana?" });
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  try {
    await user.click(within(dialog).getByRole("button", { name: "Sí, cancelar orden" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No se pudo guardar la orden");
    expect((await listMockOrders())[0].status).toBe("preparing");
  } finally { write.mockRestore(); }
  await user.click(within(dialog).getByRole("button", { name: "Sí, cancelar orden" }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect((await listMockOrders())[0].status).toBe("cancelled");
});

it("reopens a persisted confirmed order at its edit URL", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const active = await confirmMockOrder({ draft, requestId: "confirm-active" });
  window.history.replaceState(null, "", `/?order=${encodeURIComponent(active.id)}`);
  renderWithQuery(<HomePage />);
  const panel = await screen.findByRole("complementary", { name: "Orden actual" });
  expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
  expect(within(panel).getByText("1 × Agua natural")).toBeInTheDocument();
  expect(within(panel).getByText(new RegExp(`Folio #${shortOrderReference(active.folio)}`))).toBeInTheDocument();
  expect(within(panel).getByText("En preparación")).toBeInTheDocument();
});

it("edits customer, quantity, options and note in a dialog, then updates the same comanda", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "esq", selection: { size: ["9 oz"] }, quantity: 1, note: "Sin chile" }, "esquite"), "Ana");
  const original = await confirmMockOrder({ draft, requestId: "edit-confirm" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` });
  const editButton = within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` });
  await user.click(editButton);
  const editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  const panel = within(editor).getByRole("complementary", { name: "Orden actual" });
  expect(within(panel).getByText("Sin cambios por confirmar.")).toBeInTheDocument();
  await user.clear(within(panel).getByRole("textbox", { name: "Nombre del cliente" }));
  await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Beto");
  await user.click(within(panel).getByRole("button", { name: /Aumentar cantidad de Esquite tradicional/ }));
  await user.click(within(panel).getByRole("button", { name: /Editar Esquite tradicional, línea 1/ }));
  const configurator = screen.getByRole("dialog", { name: "Esquite tradicional" });
  expect(within(configurator).getByRole("textbox", { name: "Indicación especial" })).toHaveValue("Sin chile");
  await user.click(within(configurator).getByRole("button", { name: /12 oz/ }));
  await user.clear(within(configurator).getByRole("textbox", { name: "Indicación especial" }));
  await user.type(within(configurator).getByRole("textbox", { name: "Indicación especial" }), "Poco limón");
  await user.click(within(configurator).getByRole("button", { name: /Preparar/ }));
  expect(within(panel).getByText("Indicación: Poco limón")).toBeInTheDocument();
  expect(within(panel).getByRole("button", { name: "Confirmar cambios" })).toBeEnabled();
  await user.click(within(panel).getByRole("button", { name: "Confirmar cambios" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar orden de Ana" })).not.toBeInTheDocument());
  expect(editButton).toHaveFocus();
  const stored = (await listMockOrders())[0];
  expect(stored).toMatchObject({ id: original.id, folio: original.folio, revision: 2,
    comanda: { customerName: "Beto", totalCents: 9600 } });
  expect(stored.comanda?.lines[0]).toMatchObject({ quantity: 2, note: "Poco limón", selection: { size: ["12 oz"] } });
  expect(screen.getByRole("article", { name: `orden de Beto, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` })).toHaveTextContent("2 × Esquite tradicional");
  expect(window.location.pathname).toBe("/");
});

it("can add and remove products locally, and closing the editor discards unsaved changes", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const original = await confirmMockOrder({ draft, requestId: "discard-confirm" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` });
  await user.click(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` }));
  let editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  await user.click(within(editor).getByRole("button", { name: /Agregar Esquite tradicional/ }));
  const product = screen.getByRole("dialog", { name: "Esquite tradicional" });
  await user.click(within(product).getByRole("button", { name: /9 oz/ }));
  await user.click(within(product).getByRole("button", { name: /Preparar/ }));
  const panel = within(editor).getByRole("complementary", { name: "Orden actual" });
  expect(within(panel).getByText("1 × Esquite tradicional")).toBeInTheDocument();
  await user.click(within(panel).getByRole("button", { name: /Quitar Agua natural, línea 1/ }));
  expect(within(panel).queryByText("1 × Agua natural")).not.toBeInTheDocument();
  await user.click(within(editor).getByRole("button", { name: "Cerrar" }));
  expect((await listMockOrders())[0].comanda?.lines.map((line) => line.productId)).toEqual(["agua"]);
  await user.click(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` }));
  editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  expect(within(editor).getByText("1 × Agua natural")).toBeInTheDocument();
  expect(within(editor).queryByText("1 × Esquite tradicional")).not.toBeInTheDocument();
});

it("keeps changes and the dialog open after a failed save, then retries successfully", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const original = await confirmMockOrder({ draft, requestId: "retry-confirm" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` });
  await user.click(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` }));
  const editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  const panel = within(editor).getByRole("complementary", { name: "Orden actual" });
  await user.click(within(panel).getByRole("button", { name: /Aumentar cantidad de Agua natural/ }));
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  try {
    await user.click(within(panel).getByRole("button", { name: "Confirmar cambios" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No se pudo guardar la orden");
    expect(within(panel).getByText("2 × Agua natural")).toBeInTheDocument();
    expect((await listMockOrders())[0].revision).toBe(1);
  } finally { write.mockRestore(); }
  await user.click(within(panel).getByRole("button", { name: "Confirmar cambios" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar orden de Ana" })).not.toBeInTheDocument());
  expect((await listMockOrders())[0]).toMatchObject({ id: original.id, revision: 2 });
});

it("blocks editing and dismissal while reconfirmation is saving", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const original = await confirmMockOrder({ draft, requestId: "pending-edit-confirm" });
  let releaseSave: (() => void) | undefined;
  setOrderService({
    list: listMockOrders,
    cancel: cancelMockOrder,
    confirm: (input) => new Promise((resolve, reject) => {
      releaseSave = () => { void confirmMockOrder(input).then(resolve, reject); };
    }),
  });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` });
  await user.click(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(original.folio)} del ${folioDateLabel(original.folio)}` }));
  const editor = await screen.findByRole("dialog", { name: "Editar orden de Ana" });
  const panel = within(editor).getByRole("complementary", { name: "Orden actual" });
  await user.click(within(panel).getByRole("button", { name: /Aumentar cantidad de Agua natural/ }));
  await user.click(within(panel).getByRole("button", { name: "Confirmar cambios" }));
  expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toBeDisabled();
  expect(within(panel).getByRole("button", { name: /Aumentar cantidad de Agua natural/ })).toBeDisabled();
  expect(within(editor).getByRole("button", { name: /Agregar Esquite tradicional/ })).toBeDisabled();
  expect(within(editor).getByRole("button", { name: "Cerrar" })).toBeDisabled();
  const escape = new Event("cancel", { bubbles: true, cancelable: true });
  editor.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(true);
  expect(releaseSave).toBeDefined();
  releaseSave?.();
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar orden de Ana" })).not.toBeInTheDocument());
  expect((await listMockOrders())[0]).toMatchObject({ id: original.id, revision: 2 });
});

it("shows malformed mock storage as an error instead of an empty board", async () => {
  window.localStorage.setItem(orderStorageKey, "invalid");
  renderWithQuery(<OrdersPage />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("No se pudieron cargar las órdenes");
  expect(within(alert).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
});

it("shows only active work on the preparation board and supports line progress and delivery", async () => {
  const catalog = await readMockCatalog();
  let draft = setCustomerName(createDraft(), "Ana");
  draft = addDraftLine(draft, catalog, { productId: "agua", selection: {}, quantity: 2, note: "" }, "first");
  draft = addDraftLine(draft, catalog, { productId: "agua", selection: {}, quantity: 1, note: "Sin hielo" }, "second");
  const order = await confirmMockOrder({ draft, requestId: "prep-board-confirm" });
  const user = userEvent.setup();
  const board = renderWithQuery(<OrdersPage />);
  const accessibleOrder = `orden de Ana, folio ${shortOrderReference(order.folio)} del ${folioDateLabel(order.folio)}`;
  const card = await screen.findByRole("article", { name: accessibleOrder });

  expect(screen.getByRole("button", { name: "En preparación" })).toHaveAttribute("aria-pressed", "true");
  const readyButtons = within(card).getAllByRole("button", { name: /Marcar listo: Agua natural/ });
  expect(readyButtons).toHaveLength(2);
  await user.click(readyButtons[0]);
  await waitFor(() => expect(within(card).getByText("1 de 2 listos")).toBeInTheDocument());
  expect(within(card).getByRole("progressbar", { name: `Preparación de la ${accessibleOrder}` })).toHaveAttribute("value", "1");
  expect((await listMockOrders())[0].preparedLineIds).toEqual(["first"]);
  await user.click(within(card).getByRole("button", { name: new RegExp(`Marcar pendiente: Agua natural, producto 1`) }));
  await waitFor(() => expect(within(card).getByText("0 de 2 listos")).toBeInTheDocument());

  // Preparation progress does not gate delivery: payment does. Once paid, the order can be delivered.
  board.unmount();
  const paid = await payCashMockOrder({ orderId: order.id, expectedRevision: 3, receivedCents: 5000, requestId: "prep-board-pay" });
  expect(paid.status).toBe("closed");
  renderWithQuery(<OrdersPage />);
  const paidCard = await screen.findByRole("article", { name: accessibleOrder });
  await user.click(within(paidCard).getByRole("button", { name: "Entregar a Ana" }));
  await waitFor(() => expect(screen.queryByRole("article", { name: accessibleOrder })).not.toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Entregadas" }));
  const delivered = screen.getByRole("article", { name: accessibleOrder });
  expect(within(delivered).getByText("Entregada")).toBeInTheDocument();
  expect(within(delivered).queryByRole("button", { name: /Marcar listo|Marcar pendiente|Entregar a/ })).not.toBeInTheDocument();
  expect((await listMockOrders())[0].deliveredAt).toBeTruthy();
});

it("keeps a failed ready toggle pending and excludes cancelled orders from preparation", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const order = await confirmMockOrder({ draft, requestId: "prep-error-confirm" });
  const user = userEvent.setup();
  const board = renderWithQuery(<OrdersPage />);
  const accessibleOrder = `orden de Ana, folio ${shortOrderReference(order.folio)} del ${folioDateLabel(order.folio)}`;
  const card = await screen.findByRole("article", { name: accessibleOrder });
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  try {
    await user.click(within(card).getByRole("button", { name: /Marcar listo: Agua natural/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar");
  } finally { write.mockRestore(); }
  expect(within(card).getByText("0 de 1 listos")).toBeInTheDocument();
  expect((await listMockOrders())[0].preparedLineIds).toEqual([]);

  board.unmount();
  await cancelMockOrder({ draft, orderId: order.id, expectedRevision: 1, requestId: "prep-cancel" });
  renderWithQuery(<OrdersPage />);
  expect(await screen.findByText("No hay órdenes en preparación.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Canceladas" }));
  const cancelled = screen.getByRole("article", { name: accessibleOrder });
  expect(within(cancelled).getByText("Cancelada")).toBeInTheDocument();
  expect(within(cancelled).queryByRole("button", { name: /Marcar listo|Marcar pendiente|Entregar a/ })).not.toBeInTheDocument();
});
