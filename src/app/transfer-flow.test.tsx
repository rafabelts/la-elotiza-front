import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listMockOrders, listMockSales } from "@/features/order/mock-service";
import { transferConceptForOrder } from "@/features/payment/rules";
import HomePage from "./(pos)/page";
import OrdersPage from "./(pos)/ordenes/page";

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
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

it("takes one confirmed order through transfer payment to a locked, reopenable ticket", async () => {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const entry = render(<QueryClientProvider client={client}><HomePage /></QueryClientProvider>);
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
  expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("");
  entry.unmount();
  render(<QueryClientProvider client={client}><OrdersPage /></QueryClientProvider>);
  const card = await screen.findByRole("article", { name: /orden de Ana, folio/ });
  await user.click(within(card).getByRole("button", { name: /Cobrar orden de Ana, folio/ }));
  const payment = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  await user.click(within(payment).getByRole("button", { name: "Transferencia" }));
  const concept = transferConceptForOrder((await listMockOrders())[0].folio);
  expect(within(payment).getByText(concept)).toBeInTheDocument();
  await user.click(within(payment).getByRole("button", { name: "Registrar transferencia como pagada" }));
  const ticket = await screen.findByRole("dialog", { name: "Ticket de venta" });
  expect(ticket).toHaveTextContent("Transferencia");
  expect(ticket).toHaveTextContent(concept);
  expect(ticket).toHaveTextContent("Ana");
  expect(await listMockSales()).toHaveLength(1);
  expect((await listMockOrders())[0]).toMatchObject({ status: "closed", sale: { method: "transfer", concept } });
  await user.click(within(ticket).getAllByRole("button", { name: "Cerrar" })[1]);
  await user.click(screen.getByRole("button", { name: "Todas" }));
  const paidCard = await screen.findByRole("article", { name: /orden de Ana, folio/ });
  expect(within(paidCard).queryByRole("button", { name: /Cobrar orden/ })).not.toBeInTheDocument();
  expect(within(paidCard).getByText(/transferencia/i)).toBeInTheDocument();
  await user.click(within(paidCard).getByRole("button", { name: /Ver ticket de la orden de Ana, folio/ }));
  expect(screen.getByRole("dialog", { name: "Ticket de venta" })).toHaveTextContent(concept);
  expect(await listMockSales()).toHaveLength(1);
});
