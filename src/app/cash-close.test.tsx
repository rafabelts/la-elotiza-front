import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { readMockCatalog } from "@/features/catalog/mock-service";
import { confirmMockOrder, payTransferMockOrder } from "@/features/order/mock-service";
import { addDraftLine, createDraft, setCustomerName } from "@/features/order/rules";
import { closeMockShift, getMockShiftSnapshot, openMockShift, shiftStorageKey } from "@/features/shift/mock-service";
import { salesSignature } from "@/features/shift/rules";
import CashClosePage from "./(pos)/corte/page";
import CashCloseHistoryPage from "./(pos)/corte/historial/page";

function renderWithQuery(ui: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
}

beforeEach(() => window.localStorage.clear());

async function seedCuts(count: number) {
  for (let index = 0; index < count; index += 1) {
    const openingFundCents = (index + 1) * 1000;
    const opened = await openMockShift({ openingFundCents, expectedRevision: 0, requestId: `open-${index}` },
      () => new Date(Date.UTC(2026, 11, 5, 12 + index)));
    await closeMockShift({ shiftId: opened.id ?? "", expectedRevision: opened.revision,
      expectedSalesSignature: salesSignature(opened.sales), countedCashCents: openingFundCents,
      requestId: `close-${index}` }, () => new Date(Date.UTC(2026, 11, 5, 12 + index, 30)));
  }
}

it("opens an empty shift with zero fund, validates the count, saves close, and invokes print afterward", async () => {
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementation(() => {
    expect(window.localStorage.getItem(shiftStorageKey)).toContain('"closes":[{');
    expect(document.querySelector(".shift-print-host .shift-print")).toHaveTextContent("Diferencia de caja");
  });
  try {
    renderWithQuery(<CashClosePage />);
    expect(await screen.findByRole("heading", { name: "Venta del turno" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar fondo inicial" }));
    expect(screen.getByText(/Escribe un monto válido/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Fondo inicial" }), "0");
    await user.click(screen.getByRole("button", { name: "Guardar fondo inicial" }));
    expect(await screen.findByRole("textbox", { name: "Dinero en el cajón" })).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Dinero en el cajón" }), "-1");
    await user.click(screen.getByRole("button", { name: "Cerrar turno e imprimir" }));
    expect(screen.getByText(/Escribe un monto válido/)).toBeInTheDocument();
    expect(print).not.toHaveBeenCalled();
    await user.clear(screen.getByRole("textbox", { name: "Dinero en el cajón" }));
    await user.type(screen.getByRole("textbox", { name: "Dinero en el cajón" }), "0");
    await user.click(screen.getByRole("button", { name: "Cerrar turno e imprimir" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    const previousClose = screen.getByRole("region", { name: /Corte cerrado el/ });
    expect(screen.getByRole("heading", { name: "Cortes guardados" })).toBeInTheDocument();
    expect(within(previousClose).getByText("Ventas (0)", { selector: "span" })).toBeInTheDocument();
    const detailsButton = within(previousClose).getByRole("button", { name: /^Ver detalle del corte cerrado el/ });
    expect(detailsButton).toHaveAttribute("aria-expanded", "false");
    expect(within(previousClose).queryByRole("article", { name: "Corte de caja imprimible" })).not.toBeInTheDocument();
    expect(within(previousClose).queryByRole("button", { name: /^Imprimir corte cerrado el/ })).not.toBeInTheDocument();
    detailsButton.focus();
    await user.keyboard("{Enter}");
    expect(within(previousClose).getByRole("button", { name: /^Ocultar detalle del corte cerrado el/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(previousClose).getByRole("article", { name: "Corte de caja imprimible" })).toHaveTextContent("Diferencia de caja");
    await user.click(within(previousClose).getByRole("button", { name: /^Ocultar detalle del corte cerrado el/ }));
    expect(within(previousClose).getByRole("button", { name: /^Ver detalle del corte cerrado el/ })).toHaveAttribute("aria-expanded", "false");
    expect(await getMockShiftSnapshot()).toMatchObject({ id: null, lastClose: { countedCashCents: 0, varianceCents: 0 } });
    expect(screen.getByText(/Se solicitó el diálogo de impresión/)).toBeInTheDocument();
  } finally { print.mockRestore(); }
});

it("renders transfer details with headers and preserves the close for reprint after print failure and reload", async () => {
  const catalog = await readMockCatalog();
  const draft = setCustomerName(addDraftLine(createDraft(), catalog,
    { productId: "agua", selection: {}, quantity: 1, note: "" }, "line"), "Beto");
  const order = await confirmMockOrder({ draft, requestId: "confirm" });
  await payTransferMockOrder({ orderId: order.id, expectedRevision: 1, requestId: "pay" });
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementationOnce(() => { throw new Error("printer unavailable"); }).mockImplementation(() => {});
  try {
    const first = renderWithQuery(<CashClosePage />);
    const region = await screen.findByRole("region", { name: "Detalle de transferencias" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("columnheader", { name: "Concepto" })).toBeInTheDocument();
    expect(within(region).getByRole("columnheader", { name: "Cliente" })).toBeInTheDocument();
    expect(within(region).getByText("Beto")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Fondo inicial" }), "10");
    await user.click(screen.getByRole("button", { name: "Guardar fondo inicial" }));
    await user.type(await screen.findByRole("textbox", { name: "Dinero en el cajón" }), "10");
    await user.click(screen.getByRole("button", { name: "Cerrar turno e imprimir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/El corte quedó guardado/);
    expect((await getMockShiftSnapshot()).lastClose?.transferSales[0].customerName).toBe("Beto");
    first.unmount();
    renderWithQuery(<CashClosePage />);
    const previousClose = await screen.findByRole("region", { name: /Corte cerrado el/ });
    expect(within(previousClose).getByText("Ventas (1)", { selector: "span" })).toBeInTheDocument();
    await user.click(within(previousClose).getByRole("button", { name: /^Ver detalle del corte cerrado el/ }));
    expect(within(previousClose).getByRole("article", { name: "Corte de caja imprimible" })).toHaveTextContent(`LE-${order.folio.slice(1)}`);
    await user.click(within(previousClose).getByRole("button", { name: /^Imprimir corte cerrado el/ }));
    expect(print).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Se solicitó el diálogo de impresión/)).toBeInTheDocument();
  } finally { print.mockRestore(); }
});

it("keeps every saved cut available and prints the selected historical record", async () => {
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  try {
    renderWithQuery(<CashClosePage />);
    await screen.findByRole("textbox", { name: "Fondo inicial" });
    for (const amount of ["10", "20"]) {
      await user.type(screen.getByRole("textbox", { name: "Fondo inicial" }), amount);
      await user.click(screen.getByRole("button", { name: "Guardar fondo inicial" }));
      await user.type(await screen.findByRole("textbox", { name: "Dinero en el cajón" }), amount);
      await user.click(screen.getByRole("button", { name: "Cerrar turno e imprimir" }));
      await screen.findByRole("textbox", { name: "Fondo inicial" });
    }
    const history = await getMockShiftSnapshot();
    expect(history.closeHistory).toHaveLength(2);
    expect(history.closeHistory.map((record) => record.openingFundCents)).toEqual([2000, 1000]);
    const cards = screen.getAllByRole("region", { name: /Corte cerrado el/ });
    expect(cards).toHaveLength(2);
    await user.click(within(cards[1]).getByRole("button", { name: /^Ver detalle del corte cerrado el/ }));
    await user.click(within(cards[1]).getByRole("button", { name: /^Imprimir corte cerrado el/ }));
    expect(document.querySelector(".shift-print-host .shift-print")).toHaveTextContent("$10.00");
    expect(print).toHaveBeenCalledTimes(3);
  } finally { print.mockRestore(); }
});

it("shows corrupt shift storage as a retryable load error", async () => {
  window.localStorage.setItem(shiftStorageKey, "invalid");
  renderWithQuery(<CashClosePage />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("No se pudo cargar el turno");
  expect(within(alert).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
});

it.each([0, 1, 3, 4])("previews at most three of %i saved cuts with access to the full history", async (count) => {
  await seedCuts(count);
  renderWithQuery(<CashClosePage />);
  await screen.findByRole("heading", { name: "Corte de caja" });
  await waitFor(() => expect(screen.queryAllByRole("region", { name: /Corte cerrado el/ })).toHaveLength(Math.min(count, 3)));
  const allLink = screen.queryByRole("link", { name: "Ver todos" });
  if (count === 0) {
    expect(allLink).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cortes guardados" })).not.toBeInTheDocument();
  } else {
    expect(allLink).toHaveAttribute("href", "/corte/historial");
    const cards = screen.getAllByRole("region", { name: /Corte cerrado el/ });
    const newest = (await getMockShiftSnapshot()).closeHistory[0];
    const closeDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(newest.closedAt));
    expect(cards[0]).toHaveAccessibleName(`Corte cerrado el ${closeDate}`);
  }
  const countPanel = screen.getByRole("region", { name: "Cuenta el efectivo" });
  const metrics = screen.getByRole("heading", { name: "Venta del turno" });
  expect(countPanel.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("shows all saved cuts in history and prints the selected older cut", async () => {
  await seedCuts(4);
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementation(() => {
    expect(document.querySelector(".shift-print-host .shift-print")).toHaveTextContent("Fondo inicial");
    expect(document.querySelector(".shift-print-host .shift-print")).toHaveTextContent("$10.00");
  });
  try {
    renderWithQuery(<CashCloseHistoryPage />);
    expect(await screen.findByRole("heading", { name: "Historial de cortes" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a Corte" })).toHaveAttribute("href", "/corte");
    const cards = await screen.findAllByRole("region", { name: /Corte cerrado el/ });
    expect(cards).toHaveLength(4);
    const newest = (await getMockShiftSnapshot()).closeHistory[0];
    const closeDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(newest.closedAt));
    expect(cards[0]).toHaveAccessibleName(`Corte cerrado el ${closeDate}`);
    await user.click(within(cards[3]).getByRole("button", { name: /^Ver detalle del corte cerrado el/ }));
    expect(within(cards[3]).getByRole("button", { name: /^Ocultar detalle del corte cerrado el/ })).toHaveAttribute("aria-expanded", "true");
    await user.click(within(cards[3]).getByRole("button", { name: /^Imprimir corte cerrado el/ }));
    expect(print).toHaveBeenCalledOnce();
    expect(within(cards[3]).getByRole("status")).toHaveTextContent(/Se solicitó el diálogo de impresión/);
  } finally { print.mockRestore(); }
});

it("reports an empty history without offering a print action", async () => {
  renderWithQuery(<CashCloseHistoryPage />);
  expect(await screen.findByText("Aún no hay cortes guardados.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Imprimir corte cerrado el/ })).not.toBeInTheDocument();
});
