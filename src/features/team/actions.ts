"use server";

import { getCurrentSession } from "@/features/session/service";
import { MockSessionUnavailableError } from "@/features/session/mock-service";
import { createTeamMember, listTeamMembers, removeTeamMember, TeamServiceError } from "./service";
import type { TeamFailure, TeamListResult, TeamMutationResult } from "./types";

function failure(error: unknown): TeamFailure {
  if (error instanceof TeamServiceError) return error.failure;
  if (error instanceof MockSessionUnavailableError) return { ok: false, code: "unavailable", message: error.message };
  return { ok: false, code: "unavailable", message: "No se pudo actualizar el equipo. Intenta de nuevo." };
}

export async function listTeamAction(): Promise<TeamListResult> {
  try { return { ok: true, members: await listTeamMembers(await getCurrentSession()) }; }
  catch (error) { return failure(error); }
}

export async function addTeamMemberAction(input: unknown): Promise<TeamMutationResult> {
  try { return { ok: true, members: await createTeamMember(await getCurrentSession(), input) }; }
  catch (error) { return failure(error); }
}

export async function removeTeamMemberAction(staffId: unknown): Promise<TeamMutationResult> {
  try { return { ok: true, members: await removeTeamMember(await getCurrentSession(), staffId) }; }
  catch (error) { return failure(error); }
}
