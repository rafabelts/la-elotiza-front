import type { Role } from "@/features/session/types";

export interface TeamMember {
  id: string;
  name: string;
  role: Role;
}

export interface AddTeamMemberInput {
  name: string;
  pin: string;
  role: Role;
}

export type TeamFailure = {
  ok: false;
  code: "forbidden" | "validation" | "conflict" | "not_found" | "unavailable";
  field?: "name" | "pin" | "role";
  message: string;
};

export type TeamMutationResult = { ok: true; members: TeamMember[] } | TeamFailure;
export type TeamListResult = { ok: true; members: TeamMember[] } | TeamFailure;
