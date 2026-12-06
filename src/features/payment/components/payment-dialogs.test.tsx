import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { confirmMockOrder, listMockSales, payCashMockOrder } from "@/features/order/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import type { KitchenOrder } from "@/features/order/types";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { CashPaymentDialog } from "./cash-payment-dialog";
import { TicketDialog } from "./ticket-dialog";

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

async function preparedOrder(): Promise<KitchenOrder> {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 2, note: "" }, "water"), "Ana");
  return confirmMockOrder({ draft, requestId: "prepare" });
}

beforeEach(() => {
  window.localStorage.clear();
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
  vi.unstubAllGlobals();
});

it("announces validation and exact change before submitting integer cents", async () => {
  const user = userEvent.setup();
  const order = await preparedOrder();
  const onPay = vi.fn();
  render(<CashPaymentDialog order={order} open isPaying={false} error={null} onClose={vi.fn()} onPay={onPay} />);
  const dialog = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  expect(within(dialog).getByText(/30[.,]00/)).toBeInTheDocument();
  const amount = within(dialog).getByRole("textbox", { name: "Con cuánto paga" });
  const confirm = within(dialog).getByRole("button", { name: "Confirmar cobro en efectivo" });
  expect(confirm).toBeDisabled();
  await user.type(amount, "29.99");
  expect(amount).toHaveAttribute("aria-invalid", "true");
  expect(within(dialog).getByRole("alert")).toHaveTextContent(/cubrir el total/);
  expect(confirm).toBeDisabled();
  await user.clear(amount);
  await user.type(amount, "50,05");
  expect(within(dialog).getByRole("status", { name: /Cambio:/ })).toHaveTextContent(/20[.,]05/);
  await user.click(confirm);
  expect(onPay).toHaveBeenCalledExactlyOnceWith(5005);
});

it("shows the service error for retry and supports exact amount", async () => {
  const user = userEvent.setup();
  const order = await preparedOrder();
  render(<CashPaymentDialog order={order} open isPaying={false} error="No se pudo guardar la venta." onClose={vi.fn()} onPay={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  expect(within(dialog).getByRole("alert")).toHaveTextContent("No se pudo guardar la venta.");
  await user.click(within(dialog).getByRole("button", { name: "Monto exacto" }));
  expect(within(dialog).getByRole("textbox", { name: "Con cuánto paga" })).toHaveValue("30.00");
  expect(within(dialog).getByRole("button", { name: "Confirmar cobro en efectivo" })).toBeEnabled();
});

it("prints a persisted ticket on demand and recovers after print failure without another sale", async () => {
  const user = userEvent.setup();
  const prepared = await preparedOrder();
  const closed = await payCashMockOrder({ orderId: prepared.id, expectedRevision: 1, receivedCents: 5000, requestId: "pay" });
  const print = vi.fn().mockImplementationOnce(() => { throw new Error("printer unavailable"); });
  vi.stubGlobal("print", print);
  render(<TicketDialog order={closed} open onClose={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "Ticket de venta" });
  const ticket = within(dialog).getByRole("region", { name: `Ticket de venta de Ana, folio ${shortOrderReference(closed.folio)} del ${folioDateLabel(closed.folio)}` });
  expect(ticket).toHaveTextContent("Ana");
  expect(ticket).toHaveTextContent("2 × Agua natural");
  expect(ticket).toHaveTextContent("Efectivo");
  expect(ticket).toHaveTextContent(/30[.,]00/);
  const button = within(dialog).getByRole("button", { name: "Imprimir ticket" });
  await user.click(button);
  expect(within(dialog).getByRole("alert")).toHaveTextContent(/intentarlo otra vez/);
  expect(await listMockSales()).toHaveLength(1);
  await user.click(button);
  expect(print).toHaveBeenCalledTimes(2);
  expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  expect(within(dialog).getByRole("status")).toHaveTextContent(/Se solicitó el diálogo de impresión/);
  expect(await listMockSales()).toHaveLength(1);
});
