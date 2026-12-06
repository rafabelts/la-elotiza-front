import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog } from "@/features/catalog/types";
import { catalogStorageKey } from "@/features/catalog/cache";
import { resetCatalogReadService, setCatalogReadService } from "@/features/catalog/service";
import { resetOrderService, setOrderService } from "@/features/order/service";
import { listMockOrders } from "@/features/order/mock-service";
import { shortOrderReference } from "@/features/order/display";
import type { KitchenOrder } from "@/features/order/types";
import HomePage from "./(pos)/page";

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><HomePage /></QueryClientProvider>);
}

describe("catalog page", () => {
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
    resetCatalogReadService();
    resetOrderService();
    window.localStorage.clear();
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  });

  it("loads the mock catalog, filters categories, and prepares a drink without special instructions", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByText("Cargando menú…")).toBeInTheDocument();
    const categories = await screen.findByRole("group", { name: "Categorías del menú" });
    expect(within(categories).getByRole("button", { name: "Esquites" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Esquite tradicional, desde/ })).toBeInTheDocument();
    await user.click(within(categories).getByRole("button", { name: "Bebidas" }));
    expect(within(categories).getByRole("button", { name: "Bebidas" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Esquite tradicional, desde/ })).not.toBeInTheDocument();
    const water = screen.getByRole("button", { name: /Agua natural, / });
    await user.click(water);
    const dialog = screen.getByRole("dialog", { name: "Agua natural" });
    expect(within(dialog).getByRole("button", { name: /Preparar/ })).toBeEnabled();
    expect(within(dialog).queryByRole("textbox", { name: "Indicación especial" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Aumentar cantidad" }));
    expect(within(dialog).getByRole("button", { name: /Preparar/ })).toHaveTextContent(/30[.,]00/);
    await user.click(within(dialog).getByRole("button", { name: /Preparar/ }));
    expect(screen.getByRole("complementary", { name: "Orden actual" })).toHaveTextContent("2 × Agua natural");
    expect(screen.getByRole("complementary", { name: "Orden actual" })).toHaveTextContent(/30[.,]00/);
    expect(water).toHaveFocus();
  });

  it("keeps category colors for API IDs and supplies a palette for unknown categories", async () => {
    const catalog: Catalog = {
      categories: [{ id: "101", name: "Esquites" }, { id: "909", name: "Temporada" }],
      products: [
        { id: "201", categoryId: "101", name: "Esquite API", description: "Del menú", basePriceCents: 4500, allowsSpecialInstructions: true, optionGroups: [] },
        { id: "202", categoryId: "909", name: "Especial de temporada", description: "Del menú", basePriceCents: 6000, allowsSpecialInstructions: true, optionGroups: [] },
      ],
    };
    setCatalogReadService({ readCatalog: async () => catalog });
    const user = userEvent.setup();
    renderPage();
    const categories = await screen.findByRole("group", { name: "Categorías del menú" });
    expect(within(categories).getByRole("button", { name: "Esquites" })).toHaveClass("catalog-filter--active", "catalog-card--esquites");
    expect(screen.getByRole("button", { name: /Esquite API, / })).toHaveClass("catalog-card--esquites");
    await user.click(within(categories).getByRole("button", { name: "Temporada" }));
    const activeFilter = within(categories).getByRole("button", { name: "Temporada" });
    expect(activeFilter).toHaveAttribute("aria-pressed", "true");
    const product = screen.getByRole("button", { name: /Especial de temporada, / });
    const fallbackPalette = [...product.classList].find((name) => /^catalog-card--(esquites|elotes|especiales|bebidas)$/.test(name));
    expect(fallbackPalette).toBeDefined();
    if (!fallbackPalette) throw new Error("Expected category fallback palette");
    expect(activeFilter).toHaveClass(fallbackPalette);
    expect(screen.queryByRole("button", { name: /Esquite API, / })).not.toBeInTheDocument();
    expect(catalog.categories.map((category) => category.id)).toEqual(["101", "909"]);
    expect(catalog.products.map((item) => item.categoryId)).toEqual(["101", "909"]);
  });

  it("retains special instructions for food products, including food listed under Bebidas", async () => {
    const user = userEvent.setup();
    renderPage();
    const categories = await screen.findByRole("group", { name: "Categorías del menú" });
    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    const esquiteDialog = screen.getByRole("dialog", { name: "Esquite tradicional" });
    await user.type(within(esquiteDialog).getByRole("textbox", { name: "Indicación especial" }), "Poco limón");
    await user.click(within(esquiteDialog).getByRole("button", { name: /Preparar/ }));
    expect(screen.getByRole("complementary", { name: "Orden actual" })).toHaveTextContent("Indicación: Poco limón");

    await user.click(within(categories).getByRole("button", { name: "Bebidas" }));
    await user.click(screen.getByRole("button", { name: /Bolsa de sabritas, / }));
    const chipsDialog = screen.getByRole("dialog", { name: "Bolsa de sabritas" });
    expect(within(chipsDialog).getByRole("textbox", { name: "Indicación especial" })).toBeInTheDocument();
  });

  it("adds distinct configured lines, edits notes and options, and updates draft totals after quantity and removal", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    const panel = screen.getByRole("complementary", { name: "Orden actual" });
    expect(within(panel).getByText("Toca un producto para agregarlo.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Confirmar orden" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    let dialog = screen.getByRole("dialog", { name: "Esquite tradicional" });
    await user.type(within(dialog).getByRole("textbox", { name: "Indicación especial" }), "Sin chile");
    await user.click(within(dialog).getByRole("button", { name: /Preparar/ }));
    expect(within(panel).getByText("Indicación: Sin chile")).toBeInTheDocument();
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveAttribute("aria-invalid", "true");
    expect(within(panel).getByText("Falta el nombre para llamar al cliente.")).toBeInTheDocument();
    expect(within(panel).getByRole("status", { name: /Total de la orden/ })).toHaveTextContent(/40[.,]00/);

    await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).not.toHaveAttribute("aria-invalid", "true");
    expect(within(panel).queryByText("Borrador listo para confirmar.")).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /Aumentar cantidad de Esquite tradicional/ }));
    expect(within(panel).getByRole("status", { name: /Total de la orden/ })).toHaveTextContent(/80[.,]00/);

    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    dialog = screen.getByRole("dialog", { name: "Esquite tradicional" });
    await user.click(within(dialog).getByRole("button", { name: /Preparar/ }));
    expect(within(panel).getAllByRole("button", { name: /Editar Esquite tradicional/ })).toHaveLength(2);
    expect(screen.getByText("Producto agregado al borrador.")).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: /Editar Esquite tradicional, línea 1/ }));
    expect(screen.queryByText("Producto agregado al borrador.")).not.toBeInTheDocument();
    dialog = screen.getByRole("dialog", { name: "Esquite tradicional" });
    expect(within(dialog).getByRole("textbox", { name: "Indicación especial" })).toHaveValue("Sin chile");
    await user.click(within(dialog).getByRole("button", { name: /12 oz/ }));
    await user.clear(within(dialog).getByRole("textbox", { name: "Indicación especial" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Indicación especial" }), "Poco limón");
    await user.click(within(dialog).getByRole("button", { name: /Preparar/ }));
    expect(screen.queryByText("Producto actualizado en el borrador.")).not.toBeInTheDocument();
    expect(within(panel).getByText("Indicación: Poco limón")).toBeInTheDocument();
    expect(within(panel).queryByText("Indicación: Sin chile")).not.toBeInTheDocument();
    expect(within(panel).getByRole("status", { name: /Total de la orden/ })).toHaveTextContent(/136[.,]00/);

    await user.click(within(panel).getByRole("button", { name: /Quitar Esquite tradicional, línea 2/ }));
    expect(within(panel).getByRole("status", { name: /Total de la orden/ })).toHaveTextContent(/96[.,]00/);
    await user.click(within(panel).getByRole("button", { name: /Disminuir cantidad de Esquite tradicional, línea 1/ }));
    expect(within(panel).getByRole("status", { name: /Total de la orden/ })).toHaveTextContent(/48[.,]00/);
    await user.click(within(panel).getByRole("button", { name: /Disminuir cantidad de Esquite tradicional, línea 1/ }));
    expect(within(panel).getByText("Toca un producto para agregarlo.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Confirmar orden" })).toBeDisabled();
  });

  it("cancels an unconfirmed draft explicitly and clears the active order", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    const panel = screen.getByRole("complementary", { name: "Orden actual" });
    await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    await user.click(within(screen.getByRole("dialog", { name: "Esquite tradicional" })).getByRole("button", { name: /Preparar/ }));
    expect(within(panel).queryByText("Borrador listo para confirmar.")).not.toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Confirmar orden" })).toBeEnabled();
    await user.click(within(panel).getByRole("button", { name: "Cancelar orden" }));
    const cancelDialog = screen.getByRole("dialog", { name: /Cancelar la orden/ });
    expect(within(cancelDialog).getByText(/No se cobrará ni contará/)).toBeInTheDocument();
    await user.click(within(cancelDialog).getByRole("button", { name: "Volver" }));
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
    await user.click(within(panel).getByRole("button", { name: "Cancelar orden" }));
    await user.click(within(screen.getByRole("dialog", { name: /Cancelar la orden/ })).getByRole("button", { name: "Sí, cancelar orden" }));
    expect(await screen.findByText(/No cuenta en ventas ni en el corte de caja/)).toBeInTheDocument();
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("");
    expect(within(panel).getByText("Toca un producto para agregarlo.")).toBeInTheDocument();
    expect(within(panel).getByRole("status", { name: /Total de la orden/ })).toHaveTextContent(/0[.,]00/);
  });

  it("clears the draft after confirmation and lets staff reopen, preview, and reconfirm the same order", async () => {
    const user = userEvent.setup();
    const firstPage = renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    const panel = screen.getByRole("complementary", { name: "Orden actual" });
    await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    const configurator = screen.getByRole("dialog", { name: "Esquite tradicional" });
    await user.type(within(configurator).getByRole("textbox", { name: "Indicación especial" }), "Sin chile");
    await user.click(within(configurator).getByRole("button", { name: /Preparar/ }));
    await user.click(within(panel).getByRole("button", { name: "Confirmar orden" }));
    expect(await screen.findByText("Comanda enviada a cocina")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Comanda enviada a cocina" })).not.toBeInTheDocument();
    const [confirmed] = await listMockOrders();
    expect(confirmed).toMatchObject({ status: "preparing", revision: 1 });
    const confirmation = screen.getByText(`Orden #${shortOrderReference(confirmed.folio)} de Ana. Ya puedes tomar otra orden.`);
    expect(confirmation).toBeInTheDocument();
    expect(confirmed.folio).toMatch(/^#\d{8}-\d{4,}$/);
    expect(confirmation).not.toHaveTextContent(confirmed.id);
    expect(screen.getByText("Comanda enviada a cocina").closest('[role="status"]')).toHaveFocus();
    expect(screen.getByRole("link", { name: "Ver en Órdenes" })).toHaveAttribute("href", "/ordenes");
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("");
    expect(within(panel).getByText("Toca un producto para agregarlo.")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Confirmar orden" })).toBeDisabled();

    firstPage.unmount();
    window.history.replaceState(null, "", `/?order=${encodeURIComponent(confirmed.id)}`);
    renderPage();
    const reopened = await screen.findByRole("complementary", { name: "Orden actual" });
    expect(within(reopened).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
    expect(within(reopened).getByText("En preparación")).toBeInTheDocument();
    await user.click(within(reopened).getByRole("button", { name: "Ver comanda" }));
    const comanda = screen.getByRole("dialog", { name: "Comanda enviada a cocina" });
    expect(within(comanda).getByText("Indicación: Sin chile")).toBeInTheDocument();
    await user.click(within(comanda).getByRole("button", { name: "Seguir editando" }));
    await user.click(within(reopened).getByRole("button", { name: /Aumentar cantidad de Esquite tradicional/ }));
    expect(within(reopened).getByText("Cambios sin confirmar")).toBeInTheDocument();
    await user.click(within(reopened).getByRole("button", { name: "Ver comanda" }));
    const oldComanda = screen.getByRole("dialog", { name: "Última comanda confirmada" });
    expect(within(oldComanda).getByText(/Los cambios actuales aún no se enviaron/)).toBeInTheDocument();
    expect(within(oldComanda).getByText("1 × Esquite tradicional")).toBeInTheDocument();
    await user.click(within(oldComanda).getByRole("button", { name: "Seguir editando" }));
    await user.click(within(reopened).getByRole("button", { name: "Confirmar cambios" }));
    expect(await screen.findByText("Comanda actualizada en cocina")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Comanda enviada a cocina" })).not.toBeInTheDocument();
    expect(within(reopened).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("");
    expect(window.location.search).toBe("");
    const [revised] = await listMockOrders();
    expect(revised.id).toBe(confirmed.id);
    expect(revised.folio).toBe(confirmed.folio);
    expect(revised.revision).toBe(2);
    expect(revised.comanda?.lines[0].quantity).toBe(2);
  });

  it("preserves the draft on failed confirmation and blocks edits while saving", async () => {
    let rejectConfirmation: ((reason: Error) => void) | undefined;
    setOrderService({
      list: async () => [],
      confirm: () => new Promise<KitchenOrder>((_resolve, reject) => { rejectConfirmation = reject; }),
      cancel: async () => { throw new Error("unexpected"); },
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    const panel = screen.getByRole("complementary", { name: "Orden actual" });
    await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    await user.click(within(screen.getByRole("dialog", { name: "Esquite tradicional" })).getByRole("button", { name: /Preparar/ }));
    await user.click(within(panel).getByRole("button", { name: "Confirmar orden" }));

    expect(await within(panel).findByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toBeDisabled();
    expect(within(panel).getByRole("button", { name: /Editar Esquite tradicional/ })).toBeDisabled();
    expect(within(panel).getByRole("button", { name: /Aumentar cantidad de Esquite tradicional/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Esquite tradicional, desde/ })).toBeDisabled();

    rejectConfirmation?.(new Error("No se pudo guardar la orden."));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("No se pudo guardar la orden.");
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
    expect(within(panel).getByText("1 × Esquite tradicional")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Confirmar orden" })).toBeEnabled();
    expect(screen.queryByText("Comanda enviada a cocina")).not.toBeInTheDocument();
  });

  it("cancels a confirmed order only after explicit consent", async () => {
    const user = userEvent.setup();
    const firstPage = renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    const panel = screen.getByRole("complementary", { name: "Orden actual" });
    await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
    await user.click(screen.getByRole("button", { name: /Esquite tradicional, desde/ }));
    await user.click(within(screen.getByRole("dialog", { name: "Esquite tradicional" })).getByRole("button", { name: /Preparar/ }));
    await user.click(within(panel).getByRole("button", { name: "Confirmar orden" }));
    expect(await screen.findByText("Comanda enviada a cocina")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Comanda enviada a cocina" })).not.toBeInTheDocument();
    const [confirmed] = await listMockOrders();
    firstPage.unmount();
    window.history.replaceState(null, "", `/?order=${encodeURIComponent(confirmed.id)}`);
    renderPage();
    const reopened = await screen.findByRole("complementary", { name: "Orden actual" });
    await user.click(within(reopened).getByRole("button", { name: "Cancelar orden" }));
    const cancelDialog = screen.getByRole("dialog", { name: "¿Cancelar la orden de Ana?" });
    expect(within(cancelDialog).getByText(/avisa a cocina/)).toBeInTheDocument();
    await user.click(within(cancelDialog).getByRole("button", { name: "Volver" }));
    expect(within(reopened).getByText("En preparación")).toBeInTheDocument();
    await user.click(within(reopened).getByRole("button", { name: "Cancelar orden" }));
    await user.click(within(screen.getByRole("dialog", { name: "¿Cancelar la orden de Ana?" })).getByRole("button", { name: "Sí, cancelar orden" }));
    expect(await screen.findByText(/No cuenta en ventas ni en el corte de caja/)).toBeInTheDocument();
    expect(within(reopened).getByRole("button", { name: "Confirmar orden" })).toBeDisabled();
  });

  it("keeps cancellation open and announces a save failure for retry", async () => {
    setOrderService({ list: async () => [], confirm: async () => { throw new Error("unexpected"); },
      cancel: async () => { throw new Error("No se pudo guardar la cancelación."); } });
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    const panel = screen.getByRole("complementary", { name: "Orden actual" });
    await user.type(within(panel).getByRole("textbox", { name: "Nombre del cliente" }), "Ana");
    await user.click(within(panel).getByRole("button", { name: "Cancelar orden" }));
    const dialog = screen.getByRole("dialog", { name: /Cancelar la orden/ });
    await user.click(within(dialog).getByRole("button", { name: "Sí, cancelar orden" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No se pudo guardar la cancelación.");
    expect(within(dialog).getByRole("button", { name: "Sí, cancelar orden" })).toBeEnabled();
    expect(within(panel).getByRole("textbox", { name: "Nombre del cliente" })).toHaveValue("Ana");
  });

  it("blocks required choices and reflects size and paid options in the total", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    await user.click(screen.getByRole("button", { name: /Sabriesquite, desde/ }));
    const dialog = screen.getByRole("dialog", { name: "Sabriesquite" });
    const prepare = within(dialog).getByRole("button", { name: /Preparar/ });
    expect(prepare).toBeDisabled();
    expect(within(dialog).getByText("Elige una opción obligatoria.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Tostitos Verdes/ })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: /20 oz/ }));
    expect(within(dialog).getByRole("button", { name: /Tostitos Verdes/ })).toBeEnabled();
    await user.click(within(dialog).getByRole("button", { name: /Tostitos Verdes/ }));
    expect(prepare).toBeEnabled();
    expect(prepare).toHaveTextContent(/90[.,]00/);
    await user.click(within(dialog).getByRole("button", { name: /^Tocino, / }));
    expect(prepare).toHaveTextContent(/130[.,]00/);
    await user.click(within(dialog).getByRole("button", { name: /12 oz/ }));
    expect(within(dialog).getByRole("button", { name: /Tostitos Verdes/ })).toBeDisabled();
    expect(prepare).toBeDisabled();
  });

  it("requires two distinct Supremo choices before preparing", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("group", { name: "Categorías del menú" });
    await user.click(screen.getByRole("button", { name: "Especiales" }));
    await user.click(screen.getByRole("button", { name: /Charolazo Supremo, / }));
    const dialog = screen.getByRole("dialog", { name: "Charolazo Supremo" });
    const wholeChips = within(dialog).getByRole("group", { name: /Sabritas enteras/ });
    const prepare = within(dialog).getByRole("button", { name: /Preparar/ });
    expect(prepare).toBeDisabled();
    await user.click(within(wholeChips).getByRole("button", { name: "Takis" }));
    expect(prepare).toBeDisabled();
    await user.click(within(wholeChips).getByRole("button", { name: "Ruffles" }));
    expect(prepare).toBeEnabled();
    expect(within(wholeChips).getByRole("button", { name: "Chips" })).toBeDisabled();
  });

  it("shows empty categories and recovers from a read error", async () => {
    setCatalogReadService({ readCatalog: vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ categories: [], products: [] } satisfies Catalog) });
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el menú");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("El menú aún no tiene categorías.")).toBeInTheDocument();
  });

  it("shows an empty state for a category with no products", async () => {
    setCatalogReadService({ readCatalog: async () => ({ categories: [{ id: "esquites", name: "Esquites" }], products: [] }) });
    renderPage();
    expect(await screen.findByText("No hay productos en esta categoría.")).toBeInTheDocument();
  });

  it("keeps the last fetched menu available after remount when the catalog read fails", async () => {
    const readCatalog = vi.fn().mockResolvedValueOnce({
      categories: [{ id: "bebidas", name: "Bebidas" }],
      products: [],
    } satisfies Catalog).mockRejectedValueOnce(new Error("connection lost"));
    setCatalogReadService({ readCatalog });

    const firstPage = renderPage();
    expect(await screen.findByRole("group", { name: "Categorías del menú" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bebidas" })).toBeInTheDocument();
    firstPage.unmount();

    renderPage();
    expect(await screen.findByText(/Mostrando menú guardado en este dispositivo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bebidas" })).toBeInTheDocument();
    expect(readCatalog).toHaveBeenCalledTimes(2);
  });

  it("refreshes a saved menu and removes its stale notice when the read recovers", async () => {
    const user = userEvent.setup();
    const readCatalog = vi.fn()
      .mockResolvedValueOnce({ categories: [{ id: "bebidas", name: "Bebidas" }], products: [] } satisfies Catalog)
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValueOnce({ categories: [{ id: "elotes", name: "Elotes" }], products: [] } satisfies Catalog);
    setCatalogReadService({ readCatalog });

    const firstPage = renderPage();
    await screen.findByRole("button", { name: "Bebidas" });
    firstPage.unmount();
    renderPage();
    expect(await screen.findByText(/Mostrando menú guardado en este dispositivo/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reintentar actualización" }));
    expect(await screen.findByRole("button", { name: "Elotes" })).toBeInTheDocument();
    expect(screen.queryByText(/Mostrando menú guardado en este dispositivo/)).not.toBeInTheDocument();
    expect(readCatalog).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["malformed JSON", "{not-json"],
    ["invalid catalog data", JSON.stringify({
      schemaVersion: 1,
      savedAt: Date.now(),
      catalog: { categories: [{ id: "bebidas", name: "Bebidas" }], products: "invalid" },
    })],
  ])("does not show %s as a saved menu", async (_description, snapshot) => {
    window.localStorage.setItem(catalogStorageKey, snapshot);
    setCatalogReadService({ readCatalog: async () => { throw new Error("connection lost"); } });

    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el menú");
    expect(screen.queryByText(/Mostrando menú guardado en este dispositivo/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
