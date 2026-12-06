import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { confirmMockOrder, listMockOrders, listMockSales, orderStorageKey, payCashMockOrder } from "@/features/order/mock-service";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import type { KitchenOrder } from "@/features/order/types";
import HomePage from "./(pos)/page";
import OrdersPage from "./(pos)/ordenes/page";

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

function renderWithQuery(ui: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
}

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
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

it("takes one confirmed order through cash payment to a locked ticket", async () => {
  const user = userEvent.setup();
  const entry = renderWithQuery(<HomePage />);
  await screen.findByRole("group", { name: "Categorías del menú" });
  const panel = screen.getByRole("complementary", { name: "Orden actual" });
  await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
  await user.click(screen.getByRole("button", { name: "Bebidas" }));
  await user.click(screen.getByRole("button", { name: /Agua natural, / }));
  await user.click(within(screen.getByRole("dialog", { name: "Agua natural" })).getByRole("button", { name: /Preparar/ }));
  await user.click(within(panel).getByRole("button", { name: "Confirmar orden" }));
  expect(await screen.findByText("Comanda enviada a cocina")).toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: "Comanda enviada a cocina" })).not.toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: "Cobrar orden" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Ver en Órdenes" })).toHaveAttribute("href", "/ordenes");
  expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("");
  expect(within(panel).getByText("Toca un producto para agregarlo.")).toBeInTheDocument();
  entry.unmount();
  const board = renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: /orden de Ana, folio/ });
  await user.click(within(card).getByRole("button", { name: /Cobrar orden de Ana, folio/ }));
  const payment = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  expect(within(payment).getByText(/15[.,]00/)).toBeInTheDocument();
  await user.type(within(payment).getByRole("textbox", { name: "Con cuánto paga" }), "20");
  expect(within(payment).getByRole("status", { name: /Cambio:/ })).toHaveTextContent(/5[.,]00/);
  await user.click(within(payment).getByRole("button", { name: "Confirmar cobro en efectivo" }));
  const ticket = await screen.findByRole("dialog", { name: "Ticket de venta" });
  expect(within(ticket).getByText("Ana")).toBeInTheDocument();
  expect(within(ticket).getByText("1 × Agua natural")).toBeInTheDocument();
  expect(within(ticket).getByText("Efectivo")).toBeInTheDocument();
  expect(await listMockSales()).toHaveLength(1);
  expect((await listMockOrders())[0]).toMatchObject({ status: "closed", sale: { totalCents: 1500, changeCents: 500 } });
  await user.click(within(ticket).getAllByRole("button", { name: "Cerrar" })[1]);
  await user.click(screen.getByRole("button", { name: "Todas" }));
  const paidCard = await screen.findByRole("article", { name: /orden de Ana, folio/ });
  await waitFor(() => expect(within(paidCard).getByText(/Pagada en efectivo/)).toBeInTheDocument());
  expect(within(paidCard).queryByRole("button", { name: /Cobrar orden/ })).not.toBeInTheDocument();
  expect(within(paidCard).queryByRole("button", { name: /Editar orden/ })).not.toBeInTheDocument();
  await user.click(within(paidCard).getByRole("button", { name: /Ver ticket de la orden de Ana, folio/ }));
  expect(screen.getByRole("dialog", { name: "Ticket de venta" })).toBeInTheDocument();
  expect(await listMockSales()).toHaveLength(1);
  board.unmount();
  renderWithQuery(<HomePage />);
  const closedPanel = await screen.findByRole("complementary", { name: "Orden actual" });
  expect(within(closedPanel).queryByRole("button", { name: /Cobrar orden/ })).not.toBeInTheDocument();
});

it("keeps a paid ticket accessible from the orders list without an edit action", async () => {
  const user = userEvent.setup();
  const first = renderWithQuery(<HomePage />);
  await screen.findByRole("group", { name: "Categorías del menú" });
  const panel = screen.getByRole("complementary", { name: "Orden actual" });
  await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
  await user.click(screen.getByRole("button", { name: "Bebidas" }));
  await user.click(screen.getByRole("button", { name: /Agua natural, / }));
  await user.click(within(screen.getByRole("dialog", { name: "Agua natural" })).getByRole("button", { name: /Preparar/ }));
  await user.click(within(panel).getByRole("button", { name: "Confirmar orden" }));
  expect(await screen.findByText("Comanda enviada a cocina")).toBeInTheDocument();
  first.unmount();
  const board = renderWithQuery(<OrdersPage />);
  const unpaidCard = await screen.findByRole("article", { name: /orden de Ana, folio/ });
  await user.click(within(unpaidCard).getByRole("button", { name: /Cobrar orden de Ana, folio/ }));
  await user.click(within(screen.getByRole("dialog", { name: "Cobrar orden de Ana" })).getByRole("button", { name: "Monto exacto" }));
  await user.click(within(screen.getByRole("dialog", { name: "Cobrar orden de Ana" })).getByRole("button", { name: "Confirmar cobro en efectivo" }));
  await screen.findByRole("dialog", { name: "Ticket de venta" });
  board.unmount();
  renderWithQuery(<OrdersPage />);
  await user.click(screen.getByRole("button", { name: "Todas" }));
  const card = await screen.findByRole("article", { name: /orden de Ana, folio/ });
  expect(within(card).getByText("Pagada")).toBeInTheDocument();
  expect(within(card).getByText(/Pagada en efectivo/)).toBeInTheDocument();
  expect(within(card).queryByRole("button", { name: /Editar orden/ })).not.toBeInTheDocument();
  await user.click(within(card).getByRole("button", { name: /Ver ticket de la orden de Ana, folio/ }));
  expect(screen.getByRole("dialog", { name: "Ticket de venta" })).toHaveTextContent("Agua natural");
  expect(await listMockSales()).toHaveLength(1);
});

it("reopens a closed order URL in read-only mode after navigation", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const confirmed = await confirmMockOrder({ draft, requestId: "direct-confirm" });
  const closed = await payCashMockOrder({ orderId: confirmed.id, expectedRevision: 1,
    receivedCents: 2000, requestId: "direct-pay" });
  window.history.replaceState(null, "", `/?order=${encodeURIComponent(closed.id)}`);
  renderWithQuery(<HomePage />);
  const panel = await screen.findByRole("complementary", { name: "Orden actual" });
  expect(within(panel).getByText("Pagada")).toBeInTheDocument();
  expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toBeDisabled();
  expect(within(panel).queryByRole("button", { name: "Cobrar orden" })).not.toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: "Cancelar orden" })).not.toBeInTheDocument();
  await userEvent.setup().click(within(panel).getByRole("button", { name: "Ver ticket" }));
  expect(screen.getByRole("dialog", { name: "Ticket de venta" })).toHaveTextContent("Ana");
});

it("does not offer payment for a confirmed order with unconfirmed changes", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const confirmed = await confirmMockOrder({ draft, requestId: "pending-confirm" });
  const stored = JSON.parse(window.localStorage.getItem(orderStorageKey) ?? "") as { orders: KitchenOrder[] };
  stored.orders[0].draft = { ...draft, customerName: "Beto" };
  window.localStorage.setItem(orderStorageKey, JSON.stringify(stored));

  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(confirmed.folio)} del ${folioDateLabel(confirmed.folio)}` });
  expect(within(card).getByText("Confirma los cambios para poder cobrar.")).toBeInTheDocument();
  expect(within(card).queryByRole("button", { name: /Cobrar orden/ })).not.toBeInTheDocument();
  expect(within(card).getByRole("button", { name: `Editar orden de Ana, folio ${shortOrderReference(confirmed.folio)} del ${folioDateLabel(confirmed.folio)}` })).toBeInTheDocument();
  expect(await listMockSales()).toHaveLength(0);
});

it("keeps payment open after a failed write and succeeds on retry without a duplicate sale", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "water"), "Ana");
  const confirmed = await confirmMockOrder({ draft, requestId: "retry-confirm" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const card = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(confirmed.folio)} del ${folioDateLabel(confirmed.folio)}` });
  await user.click(within(card).getByRole("button", { name: `Cobrar orden de Ana, folio ${shortOrderReference(confirmed.folio)} del ${folioDateLabel(confirmed.folio)}` }));
  const payment = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  await user.click(within(payment).getByRole("button", { name: "Monto exacto" }));
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  try {
    await user.click(within(payment).getByRole("button", { name: "Confirmar cobro en efectivo" }));
    expect(await within(payment).findByRole("alert")).toHaveTextContent("No se pudo guardar");
    expect(await listMockSales()).toHaveLength(0);
  } finally { write.mockRestore(); }
  await user.click(within(payment).getByRole("button", { name: "Confirmar cobro en efectivo" }));
  expect(await screen.findByRole("dialog", { name: "Ticket de venta" })).toHaveTextContent("Ana");
  expect(await listMockSales()).toHaveLength(1);
});

it("does not carry a failed payment message to a different order", async () => {
  const catalog = await readMockCatalog();
  const firstDraft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "first"), "Ana");
  const secondDraft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "second"), "Beto");
  const first = await confirmMockOrder({ draft: firstDraft, requestId: "first-confirm" });
  const second = await confirmMockOrder({ draft: secondDraft, requestId: "second-confirm" });
  const user = userEvent.setup();
  renderWithQuery(<OrdersPage />);
  const firstCard = await screen.findByRole("article", { name: `orden de Ana, folio ${shortOrderReference(first.folio)} del ${folioDateLabel(first.folio)}` });
  await user.click(within(firstCard).getByRole("button", { name: `Cobrar orden de Ana, folio ${shortOrderReference(first.folio)} del ${folioDateLabel(first.folio)}` }));
  const firstPayment = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  await user.click(within(firstPayment).getByRole("button", { name: "Monto exacto" }));
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  try {
    await user.click(within(firstPayment).getByRole("button", { name: "Confirmar cobro en efectivo" }));
    expect(await within(firstPayment).findByRole("alert")).toHaveTextContent("No se pudo guardar");
  } finally { write.mockRestore(); }
  await user.click(within(firstPayment).getByRole("button", { name: "Volver" }));
  const secondCard = screen.getByRole("article", { name: `orden de Beto, folio ${shortOrderReference(second.folio)} del ${folioDateLabel(second.folio)}` });
  await user.click(within(secondCard).getByRole("button", { name: `Cobrar orden de Beto, folio ${shortOrderReference(second.folio)} del ${folioDateLabel(second.folio)}` }));
  const secondPayment = screen.getByRole("dialog", { name: "Cobrar orden de Beto" });
  expect(within(secondPayment).queryByRole("alert")).not.toBeInTheDocument();
});
