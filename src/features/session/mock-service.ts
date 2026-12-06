import "server-only";

import type { SessionView, StaffChoice } from "./types";
import type { AddTeamMemberInput, TeamMember } from "@/features/team/types";
import { TeamServiceError } from "@/features/team/errors";
import { teamNameKey } from "@/features/team/validation";
import { revokeMockSessionsForStaff } from "./session-store";

type MockStaff = StaffChoice & { role: SessionView["role"]; pin: string };

// Fictional development credentials. This module is server-only and is disabled
// in production; it is not an authentication design for a deployed POS.
const developmentStaff: readonly MockStaff[] = [
  { id: "demo-encargada", name: "Ana (demo)", role: "encargado", pin: "4837" },
  { id: "demo-cajero", name: "Luis (demo)", role: "cajero", pin: "6249" },
];

// Process-local demonstration state. It is intentionally unavailable in production.
const staff = [...developmentStaff];

export class MockSessionUnavailableError extends Error {
  constructor() {
    super("El acceso de demostración no está disponible.");
  }
}

function availableStaff(): readonly MockStaff[] {
  if (process.env.NODE_ENV === "production") return [];
  return staff;
}

export async function listMockStaffChoices(): Promise<StaffChoice[]> {
  return availableStaff().map(({ id, name }) => ({ id, name }));
}

export async function authenticateMockStaff(
  staffId: string,
  pin: string,
): Promise<SessionView | null> {
  if (process.env.NODE_ENV === "production") throw new MockSessionUnavailableError();
  const staff = availableStaff().find((candidate) => candidate.id === staffId);
  if (!staff || staff.pin !== pin) return null;
  return { staffId: staff.id, name: staff.name, role: staff.role };
}

export async function listMockTeamMembers(): Promise<TeamMember[]> {
  if (process.env.NODE_ENV === "production") throw new MockSessionUnavailableError();
  return availableStaff().map(({ id, name, role }) => ({ id, name, role }));
}

export async function addMockTeamMember(input: AddTeamMemberInput): Promise<TeamMember[]> {
  if (process.env.NODE_ENV === "production") throw new MockSessionUnavailableError();
  if (staff.some((person) => teamNameKey(person.name) === teamNameKey(input.name))) {
    throw new TeamServiceError({ ok: false, code: "conflict", field: "name", message: "Ya existe una persona con ese nombre." });
  }
  staff.push({ id: crypto.randomUUID(), name: input.name, role: input.role, pin: input.pin });
  return listMockTeamMembers();
}

export async function revokeMockTeamMember(staffId: string, actorId: string): Promise<TeamMember[]> {
  if (process.env.NODE_ENV === "production") throw new MockSessionUnavailableError();
  const index = staff.findIndex((person) => person.id === staffId);
  if (index < 0) throw new TeamServiceError({ ok: false, code: "not_found", message: "La persona ya no tiene acceso." });
  if (staffId === actorId) throw new TeamServiceError({ ok: false, code: "conflict", message: "No puedes quitar tu propio acceso." });
  if (staff[index].role === "encargado" && staff.filter((person) => person.role === "encargado").length <= 1) {
    throw new TeamServiceError({ ok: false, code: "conflict", message: "Debe quedar al menos un encargado con acceso." });
  }
  staff.splice(index, 1);
  revokeMockSessionsForStaff(staffId);
  return listMockTeamMembers();
}
