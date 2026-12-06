import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { confirmMockOrder, listMockSales, payTransferMockOrder } from "@/features/order/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import type { KitchenOrder } from "@/features/order/types";
import { folioDateLabel, shortOrderReference } from "@/features/order/display";
import { transferConceptForOrder } from "../rules";
import { CashPaymentDialog } from "./cash-payment-dialog";
import { TicketDialog } from "./ticket-dialog";

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

async function preparedOrder(): Promise<KitchenOrder> {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 2, note: "" }, "water"), "Ana");
  return confirmMockOrder({ draft, requestId: "prepare-transfer" });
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
  if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
  vi.unstubAllGlobals();
});

it("switches payment methods and copies the visible concept, with manual recovery on failure", async () => {
  const user = userEvent.setup();
  const order = await preparedOrder();
  const concept = transferConceptForOrder(order.folio);
  const onPayCash = vi.fn();
  const onPayTransfer = vi.fn();
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<CashPaymentDialog order={order} open isPaying={false} error={null}
    onClose={vi.fn()} onPay={onPayCash} onPayTransfer={onPayTransfer} />);
  const dialog = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  const methods = within(dialog).getByRole("group", { name: "Forma de pago" });
  expect(within(methods).getByRole("button", { name: "Efectivo" })).toHaveAttribute("aria-pressed", "true");
  await user.click(within(methods).getByRole("button", { name: "Transferencia" }));
  expect(within(methods).getByRole("button", { name: "Transferencia" })).toHaveAttribute("aria-pressed", "true");
  expect(within(dialog).queryByRole("textbox", { name: "Con cuánto paga" })).not.toBeInTheDocument();
  expect(within(dialog).getByText(concept)).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Registrar transferencia como pagada" })).toBeEnabled();
  await user.click(within(dialog).getByRole("button", { name: "Copiar concepto" }));
  await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent(/Concepto copiado/));
  expect(writeText).toHaveBeenCalledExactlyOnceWith(concept);
  await user.click(within(dialog).getByRole("button", { name: "Copiar concepto" }));
  await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent(/copiarlo manualmente/));
  await user.click(within(dialog).getByRole("button", { name: "Registrar transferencia como pagada" }));
  expect(onPayTransfer).toHaveBeenCalledOnce();
  expect(onPayCash).not.toHaveBeenCalled();
  await user.click(within(methods).getByRole("button", { name: "Efectivo" }));
  expect(within(dialog).getByRole("textbox", { name: "Con cuánto paga" })).toBeInTheDocument();
  expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
});

it("isolates a new WhatsApp tab before navigation and never claims delivery", async () => {
  const user = userEvent.setup();
  const order = await preparedOrder();
  const replace = vi.fn();
  const close = vi.fn();
  const popup = { opener: window, location: { replace }, close };
  const open = vi.fn().mockReturnValue(popup);
  vi.stubGlobal("open", open);
  render(<CashPaymentDialog order={order} open isPaying={false} error={null}
    onClose={vi.fn()} onPay={vi.fn()} onPayTransfer={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  await user.click(within(dialog).getByRole("button", { name: "Transferencia" }));
  await user.click(within(dialog).getByRole("button", { name: "Abrir WhatsApp" }));
  expect(open).toHaveBeenCalledExactlyOnceWith("", "_blank");
  expect(popup.opener).toBeNull();
  expect(replace).toHaveBeenCalledOnce();
  const url = new URL(replace.mock.calls[0][0] as string);
  expect(url.origin).toBe("https://wa.me");
  expect(url.searchParams.get("text")).toContain(transferConceptForOrder(order.folio));
  expect(within(dialog).getByRole("status")).toHaveTextContent(/Elige al destinatario y envía/);
  expect(within(dialog).getByRole("status")).not.toHaveTextContent(/enviado|entregado|recibido/i);
  expect(close).not.toHaveBeenCalled();
});

it("reports blocked popups and navigation failures without claiming the message was sent", async () => {
  const user = userEvent.setup();
  const order = await preparedOrder();
  const close = vi.fn();
  const open = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce({ opener: window,
    location: { replace: vi.fn(() => { throw new Error("navigation blocked"); }) }, close })
    .mockImplementationOnce(() => { throw new Error("popup unavailable"); });
  vi.stubGlobal("open", open);
  render(<CashPaymentDialog order={order} open isPaying={false} error={null}
    onClose={vi.fn()} onPay={vi.fn()} onPayTransfer={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "Cobrar orden de Ana" });
  await user.click(within(dialog).getByRole("button", { name: "Transferencia" }));
  const share = within(dialog).getByRole("button", { name: "Abrir WhatsApp" });
  await user.click(share);
  expect(within(dialog).getByRole("alert")).toHaveTextContent(/No se pudo abrir WhatsApp/);
  expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
  await user.click(share);
  expect(close).toHaveBeenCalledOnce();
  expect(within(dialog).getByRole("alert")).toHaveTextContent(/Copia el concepto/);
  expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
  await user.click(share);
  expect(within(dialog).getByRole("alert")).toHaveTextContent(/No se pudo abrir WhatsApp/);
  expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
});

it("shows the transfer method and concept on a printable ticket without creating another sale", async () => {
  const user = userEvent.setup();
  const prepared = await preparedOrder();
  const paid = await payTransferMockOrder({ orderId: prepared.id, expectedRevision: 1, requestId: "pay-transfer" });
  const print = vi.fn();
  vi.stubGlobal("print", print);
  render(<TicketDialog order={paid} open onClose={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "Ticket de venta" });
  const paper = within(dialog).getByRole("region", { name: `Ticket de venta de Ana, folio ${shortOrderReference(paid.folio)} del ${folioDateLabel(paid.folio)}` });
  expect(paper).toHaveTextContent("Transferencia");
  expect(paper).toHaveTextContent(transferConceptForOrder(prepared.folio));
  expect(paper).not.toHaveTextContent("Recibido");
  await user.click(within(dialog).getByRole("button", { name: "Imprimir ticket" }));
  expect(print).toHaveBeenCalledOnce();
  expect(within(dialog).getByRole("status")).toHaveTextContent(/diálogo de impresión/);
  expect(await listMockSales()).toHaveLength(1);
});
