import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/session/service", () => ({ getCurrentSession: vi.fn() }));

import { getCurrentSession } from "@/features/session/service";
import { addTeamMemberAction, listTeamAction, removeTeamMemberAction } from "./actions";
import { authenticateMockStaff, listMockStaffChoices, listMockTeamMembers, revokeMockTeamMember } from "@/features/session/mock-service";
import { createMockSession, readMockSession } from "@/features/session/session-store";

const manager = { staffId: "demo-encargada", name: "Ana (demo)", role: "encargado" as const };
const cashier = { staffId: "demo-cajero", name: "Luis (demo)", role: "cajero" as const };
const currentSession = vi.mocked(getCurrentSession);
const createdIds: string[] = [];

async function add(name: string, role: "cajero" | "encargado" = "cajero") {
  const result = await addTeamMemberAction({ name, pin: "0123", role });
  if (result.ok) {
    const person = result.members.find((member) => member.name === name);
    if (person) createdIds.push(person.id);
  }
  return result;
}

describe("team administration authorization and mock integration", () => {
  beforeEach(() => { vi.clearAllMocks(); currentSession.mockResolvedValue(manager); });
  afterEach(async () => {
    vi.unstubAllEnvs();
    for (const id of createdIds.splice(0)) {
      if ((await listMockTeamMembers()).some((member) => member.id === id)) {
        await revokeMockTeamMember(id, manager.staffId);
      }
    }
  });

  it("lets a manager add staff without exposing PINs, then revokes sign-in and active sessions", async () => {
    const result = await add("Carmen QA");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const person = result.members.find((member) => member.name === "Carmen QA");
    expect(person).toMatchObject({ role: "cajero" });
    expect(JSON.stringify(result)).not.toContain("0123");
    expect((await listMockStaffChoices()).some((choice) => choice.id === person?.id)).toBe(true);
    expect(await authenticateMockStaff(person?.id ?? "", "0123"))
      .toMatchObject({ staffId: person?.id, role: "cajero" });

    const token = createMockSession({ staffId: person?.id ?? "", name: "Carmen QA", role: "cajero" });
    expect(readMockSession(token)).not.toBeNull();
    const removed = await removeTeamMemberAction(person?.id);
    expect(removed.ok).toBe(true);
    expect(readMockSession(token)).toBeNull();
    expect(await authenticateMockStaff(person?.id ?? "", "0123")).toBeNull();
    expect((await listMockStaffChoices()).some((choice) => choice.id === person?.id)).toBe(false);
  });

  it("denies direct list and mutation actions to a cashier", async () => {
    const before = await listMockTeamMembers();
    currentSession.mockResolvedValue(cashier);
    expect(await listTeamAction()).toMatchObject({ ok: false, code: "forbidden" });
    expect(await addTeamMemberAction({ name: "Blocked QA", pin: "1234", role: "encargado" }))
      .toMatchObject({ ok: false, code: "forbidden" });
    expect(await removeTeamMemberAction("demo-encargada"))
      .toMatchObject({ ok: false, code: "forbidden" });
    expect(await listMockTeamMembers()).toEqual(before);
  });

  it("rejects duplicate names, concurrent duplicate additions, and self-removal", async () => {
    expect(await addTeamMemberAction({ name: " ana (DEMO) ", pin: "1234", role: "cajero" }))
      .toMatchObject({ ok: false, code: "conflict", field: "name" });
    const results = await Promise.all([
      addTeamMemberAction({ name: "Concurrent QA", pin: "1234", role: "cajero" }),
      addTeamMemberAction({ name: "concurrent qa", pin: "5678", role: "cajero" }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toHaveLength(1);
    const person = (await listMockTeamMembers()).find((member) => member.name.toLowerCase() === "concurrent qa");
    if (person) createdIds.push(person.id);
    expect(await removeTeamMemberAction(manager.staffId)).toMatchObject({ ok: false, code: "conflict" });
  });

  it("rejects malformed inputs and disables the demo service in production", async () => {
    expect(await addTeamMemberAction({ name: "QA", pin: "12", role: "cajero" }))
      .toMatchObject({ ok: false, code: "validation", field: "pin" });
    expect(await removeTeamMemberAction(null)).toMatchObject({ ok: false, code: "validation" });
    vi.stubEnv("NODE_ENV", "production");
    expect(await listTeamAction()).toMatchObject({ ok: false, code: "unavailable" });
    expect(await addTeamMemberAction({ name: "Production QA", pin: "1234", role: "cajero" }))
      .toMatchObject({ ok: false, code: "unavailable" });
  });
});
