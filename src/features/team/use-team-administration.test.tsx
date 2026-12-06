import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  listTeamAction: vi.fn(),
  addTeamMemberAction: vi.fn(),
  removeTeamMemberAction: vi.fn(),
}));
vi.mock("./actions", () => actions);

import { useTeamAdministration, teamQueryKey } from "./use-team-administration";
import type { TeamMember } from "./types";

const ana: TeamMember = { id: "ana", name: "Ana", role: "encargado" };
const luis: TeamMember = { id: "luis", name: "Luis", role: "cajero" };

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, ...renderHook(() => useTeamAdministration(), { wrapper }) };
}

describe("team administration query integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    actions.listTeamAction.mockResolvedValue({ ok: true, members: [ana] });
  });

  it("loads members and updates the shared cache after authorized add and revoke", async () => {
    let stored = [ana];
    actions.listTeamAction.mockImplementation(async () => ({ ok: true, members: stored }));
    actions.addTeamMemberAction.mockImplementation(async () => {
      stored = [ana, luis];
      return { ok: true, members: stored };
    });
    actions.removeTeamMemberAction.mockImplementation(async () => {
      stored = [ana];
      return { ok: true, members: stored };
    });
    const { result, client } = setup();
    await waitFor(() => expect(result.current.members).toEqual([ana]));
    await act(async () => {
      expect(await result.current.addMember({ name: "Luis", pin: "1234", role: "cajero" }))
        .toMatchObject({ ok: true });
    });
    expect(client.getQueryData<TeamMember[]>(teamQueryKey)).toEqual([ana, luis]);
    await act(async () => {
      expect(await result.current.removeMember("luis")).toMatchObject({ ok: true });
    });
    expect(client.getQueryData<TeamMember[]>(teamQueryKey)).toEqual([ana]);
    expect(actions.addTeamMemberAction.mock.calls[0]?.[0]).toEqual({ name: "Luis", pin: "1234", role: "cajero" });
    expect(actions.removeTeamMemberAction.mock.calls[0]?.[0]).toBe("luis");
  });

  it("keeps the previous list after a denied mutation and surfaces list failure", async () => {
    actions.addTeamMemberAction.mockResolvedValue({ ok: false, code: "forbidden", message: "No tienes permiso." });
    const { result, client } = setup();
    await waitFor(() => expect(result.current.members).toEqual([ana]));
    await act(async () => {
      expect(await result.current.addMember({ name: "Luis", pin: "1234", role: "cajero" }))
        .toMatchObject({ ok: false, code: "forbidden" });
    });
    expect(client.getQueryData<TeamMember[]>(teamQueryKey)).toEqual([ana]);

    actions.listTeamAction.mockResolvedValue({ ok: false, code: "unavailable", message: "Sin servicio" });
    await act(async () => { await result.current.refresh(); });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
