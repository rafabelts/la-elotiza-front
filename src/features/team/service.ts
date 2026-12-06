import "server-only";
import { backendRequest } from "@/lib/api/server";
import { isMockData } from "@/lib/api/config";

import { addMockTeamMember, listMockTeamMembers, revokeMockTeamMember } from "@/features/session/mock-service";
import { canManageTeam } from "@/features/session/validation";
import type { SessionView } from "@/features/session/types";
import type { AddTeamMemberInput, TeamMember } from "./types";
import { TeamServiceError } from "./errors";
import { teamNameKey, validateAddTeamMember } from "./validation";

export { TeamServiceError } from "./errors";

export interface TeamService {
  list(): Promise<TeamMember[]>;
  add(input: AddTeamMemberInput): Promise<TeamMember[]>;
  revoke(staffId: string, actorId: string): Promise<TeamMember[]>;
}

const mockService: TeamService = {
  list: listMockTeamMembers,
  add: addMockTeamMember,
  revoke: revokeMockTeamMember,
};

interface ApiMember { id: number; nombre: string; rol: TeamMember["role"]; }
const apiService: TeamService = {
  async list() {
    const members = await backendRequest<ApiMember[]>("/equipo");
    return members.map((person) => ({ id: String(person.id), name: person.nombre, role: person.rol }));
  },
  async add(input) {
    await backendRequest<ApiMember>("/equipo", { method: "POST", body: { nombre: input.name, pin: input.pin, rol: input.role } });
    return apiService.list();
  },
  async revoke(staffId) {
    await backendRequest<void>(`/equipo/${encodeURIComponent(staffId)}`, { method: "DELETE" });
    return apiService.list();
  },
};
function defaultService(): TeamService { return isMockData() ? mockService : apiService; }
let service: TeamService | undefined;

export function setTeamService(next: TeamService): void { service = next; }
export function resetTeamService(): void { service = undefined; }

function requireManager(actor: SessionView | null): asserts actor is SessionView {
  if (!actor || !canManageTeam(actor)) {
    throw new TeamServiceError({ ok: false, code: "forbidden", message: "No tienes permiso para administrar al equipo." });
  }
}

export async function listTeamMembers(actor: SessionView | null): Promise<TeamMember[]> {
  requireManager(actor);
  return (service ?? defaultService()).list();
}

export async function createTeamMember(actor: SessionView | null, input: unknown): Promise<TeamMember[]> {
  requireManager(actor);
  const parsed = validateAddTeamMember(input);
  if (!parsed.ok) throw new TeamServiceError(parsed);
  const members = await (service ?? defaultService()).list();
  if (members.some((person) => teamNameKey(person.name) === teamNameKey(parsed.value.name))) {
    throw new TeamServiceError({ ok: false, code: "conflict", field: "name", message: "Ya existe una persona con ese nombre." });
  }
  return (service ?? defaultService()).add(parsed.value);
}

export async function removeTeamMember(actor: SessionView | null, staffId: unknown): Promise<TeamMember[]> {
  requireManager(actor);
  if (typeof staffId !== "string" || !staffId.trim()) {
    throw new TeamServiceError({ ok: false, code: "validation", message: "Selecciona una persona válida." });
  }
  const members = await (service ?? defaultService()).list();
  const target = members.find((person) => person.id === staffId);
  if (!target) throw new TeamServiceError({ ok: false, code: "not_found", message: "La persona ya no tiene acceso." });
  if (target.id === actor.staffId) {
    throw new TeamServiceError({ ok: false, code: "conflict", message: "No puedes quitar tu propio acceso." });
  }
  if (target.role === "encargado" && members.filter((person) => person.role === "encargado").length <= 1) {
    throw new TeamServiceError({ ok: false, code: "conflict", message: "Debe quedar al menos un encargado con acceso." });
  }
  return (service ?? defaultService()).revoke(target.id, actor.staffId);
}
