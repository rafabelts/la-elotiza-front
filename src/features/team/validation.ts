import { isFourDigitPin } from "@/features/session/validation";
import type { AddTeamMemberInput, TeamFailure } from "./types";

export function normalizedTeamName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function teamNameKey(name: string): string {
  return normalizedTeamName(name).toLocaleLowerCase("es-MX");
}

export function validateAddTeamMember(input: unknown): { ok: true; value: AddTeamMemberInput } | TeamFailure {
  if (typeof input !== "object" || input === null) {
    return { ok: false, code: "validation", message: "Completa los datos de la persona." };
  }
  if (!("name" in input) || typeof input.name !== "string" || !normalizedTeamName(input.name)) {
    return { ok: false, code: "validation", field: "name", message: "Escribe el nombre de la persona." };
  }
  if (!("pin" in input) || typeof input.pin !== "string" || !isFourDigitPin(input.pin)) {
    return { ok: false, code: "validation", field: "pin", message: "El PIN debe tener cuatro dígitos." };
  }
  if (!("role" in input) || (input.role !== "cajero" && input.role !== "encargado")) {
    return { ok: false, code: "validation", field: "role", message: "Selecciona un rol válido." };
  }
  return { ok: true, value: { name: normalizedTeamName(input.name), pin: input.pin, role: input.role } };
}
