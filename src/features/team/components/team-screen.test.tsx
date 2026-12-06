import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const team = vi.hoisted(() => ({
  members: [
    { id: "ana", name: "Ana", role: "encargado" as const },
    { id: "luis", name: "Luis", role: "cajero" as const },
  ],
  isLoading: false,
  isError: false,
  isAdding: false,
  isRemoving: false,
  mutationError: null as string | null,
  refresh: vi.fn(),
  addMember: vi.fn(),
  removeMember: vi.fn(),
}));
vi.mock("@/features/team/use-team-administration", () => ({ useTeamAdministration: () => team }));

import { TeamScreen } from "./team-screen";

describe("team administration screen", () => {
  const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
  const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
      this.querySelector<HTMLButtonElement>("button")?.focus();
    }) });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    }) });
    vi.clearAllMocks();
    team.members = [
      { id: "ana", name: "Ana", role: "encargado" },
      { id: "luis", name: "Luis", role: "cajero" },
    ];
    team.isLoading = false;
    team.isError = false;
    team.isAdding = false;
    team.isRemoving = false;
    team.mutationError = null;
  });

  afterEach(() => {
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, "showModal", originalShowModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  });

  it("renders staff without PINs, validates fields, and submits the selected role", async () => {
    const user = userEvent.setup();
    team.addMember.mockResolvedValue({ ok: true, members: team.members });
    render(<TeamScreen currentStaffId="ana" />);
    expect(screen.getByText("Tú")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar acceso a Luis" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar acceso a Ana" })).not.toBeInTheDocument();
    expect(screen.queryByText(/4837|6249/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Agregar persona" }));
    const name = screen.getByRole("textbox", { name: "Nombre" });
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Escribe el nombre de la persona.")).toHaveAttribute("id", "team-name-error");
    await user.type(name, "Carmen");
    await user.click(screen.getByRole("button", { name: "Agregar persona" }));
    const pin = screen.getByLabelText("PIN de 4 dígitos");
    expect(pin).toHaveFocus();
    expect(pin).toHaveAttribute("type", "password");
    expect(pin).toHaveAttribute("aria-invalid", "true");
    await user.type(pin, "12a34");
    await user.click(screen.getByRole("radio", { name: "Encargado" }));
    expect(screen.getByRole("radio", { name: "Encargado" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Agregar persona" }));
    await waitFor(() => expect(team.addMember).toHaveBeenCalledWith({ name: "Carmen", pin: "1234", role: "encargado" }));
    expect(pin).toHaveValue("");
    expect(await screen.findByRole("status")).toHaveTextContent("Carmen puede iniciar sesión");
  });

  it("shows duplicate-name feedback by the field and requires confirmation before removal", async () => {
    const user = userEvent.setup();
    team.addMember.mockResolvedValue({ ok: false, code: "conflict", field: "name", message: "Ya existe una persona con ese nombre." });
    team.removeMember.mockResolvedValue({ ok: true, members: [team.members[0]] });
    render(<TeamScreen currentStaffId="ana" />);
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Luis");
    await user.type(screen.getByLabelText("PIN de 4 dígitos"), "1234");
    await user.click(screen.getByRole("button", { name: "Agregar persona" }));
    expect(await screen.findByText("Ya existe una persona con ese nombre.")).toHaveAttribute("id", "team-name-error");
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveAttribute("aria-invalid", "true");
    await user.click(screen.getByRole("button", { name: "Quitar acceso a Luis" }));
    const dialog = screen.getByRole("dialog", { name: "Quitar acceso" });
    expect(team.removeMember).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Conservar acceso" }));
    expect(team.removeMember).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Quitar acceso a Luis" }));
    await user.click(within(screen.getByRole("dialog", { name: "Quitar acceso" })).getByRole("button", { name: "Quitar acceso" }));
    await waitFor(() => expect(team.removeMember).toHaveBeenCalledWith("luis"));
    expect(await screen.findByRole("status")).toHaveTextContent("Se quitó el acceso de Luis");
  });

  it("renders loading, empty and recoverable list-error states", async () => {
    const user = userEvent.setup();
    team.isLoading = true;
    const view = render(<TeamScreen currentStaffId="ana" />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando equipo");
    team.isLoading = false;
    team.isError = true;
    view.rerender(<TeamScreen currentStaffId="ana" />);
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo cargar el equipo");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(team.refresh).toHaveBeenCalledOnce();
    team.isError = false;
    team.members = [];
    view.rerender(<TeamScreen currentStaffId="ana" />);
    expect(screen.getByRole("status")).toHaveTextContent("Aún no hay personas con acceso");
  });

  it("keeps removal available after a service failure and announces the error", async () => {
    const user = userEvent.setup();
    team.removeMember.mockResolvedValue({ ok: false, code: "unavailable", message: "No se pudo quitar el acceso." });
    render(<TeamScreen currentStaffId="ana" />);
    await user.click(screen.getByRole("button", { name: "Quitar acceso a Luis" }));
    await user.click(within(screen.getByRole("dialog", { name: "Quitar acceso" })).getByRole("button", { name: "Quitar acceso" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo quitar el acceso");
    expect(screen.getByRole("button", { name: "Quitar acceso a Luis" })).toBeEnabled();
  });

  it("moves focus to a remaining control after removing the focused person's row", async () => {
    const user = userEvent.setup();
    team.removeMember.mockImplementation(async () => {
      team.members = [team.members[0]];
      return { ok: true, members: team.members };
    });
    render(<TeamScreen currentStaffId="ana" />);
    await user.click(screen.getByRole("button", { name: "Quitar acceso a Luis" }));
    await user.click(within(screen.getByRole("dialog", { name: "Quitar acceso" })).getByRole("button", { name: "Quitar acceso" }));
    await screen.findByText("Se quitó el acceso de Luis.");
    expect(screen.queryByRole("button", { name: "Quitar acceso a Luis" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Personas" })).toHaveFocus());
  });
});
