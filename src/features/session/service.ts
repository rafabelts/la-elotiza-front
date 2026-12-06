import "server-only";

import { ApiError } from "@/lib/api/client";
import { isMockData } from "@/lib/api/config";
import { apiSessionCookieName, backendRequest } from "@/lib/api/server";
import { cookies } from "next/headers";
import { authenticateMockStaff, listMockStaffChoices } from "./mock-service";
import {
  createMockSession,
  readMockSession,
  revokeMockSession,
  sessionCookieName,
  sessionLifetimeSeconds,
} from "./session-store";
import type { SessionView, StaffChoice } from "./types";

export interface SessionService {
  listStaffChoices(): Promise<StaffChoice[]>;
  authenticate(staffId: string, pin: string): Promise<SessionView | null>;
}

const mockSessionService: SessionService = {
  listStaffChoices: listMockStaffChoices,
  authenticate: authenticateMockStaff,
};

export async function listStaffChoices(): Promise<StaffChoice[]> {
  if (isMockData()) return mockSessionService.listStaffChoices();
  const staff = await backendRequest<{ id: number; nombre: string }[]>("/auth/usuarios", {}, false);
  return staff.map((person) => ({ id: String(person.id), name: person.nombre }));
}

export async function getCurrentSession(): Promise<SessionView | null> {
  const cookieStore = await cookies();
  if (!isMockData()) {
    if (!cookieStore.get(apiSessionCookieName)?.value) return null;
    try {
      const user = await backendRequest<ApiUser>("/auth/yo");
      return sessionView(user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  }
  const token = cookieStore.get(sessionCookieName)?.value;
  return token ? readMockSession(token) : null;
}

export async function startSession(session: SessionView): Promise<void> {
  if (!isMockData()) return;
  const cookieStore = await cookies();
  const previousToken = cookieStore.get(sessionCookieName)?.value;
  if (previousToken) revokeMockSession(previousToken);
  cookieStore.set(sessionCookieName, createMockSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionLifetimeSeconds,
  });
}

export async function endSession(): Promise<void> {
  if (!isMockData()) {
    const store = await cookies();
    try {
      if (store.get(apiSessionCookieName)?.value) await backendRequest<void>("/auth/logout", { method: "POST" });
    } finally { store.delete(apiSessionCookieName); }
    return;
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (token) revokeMockSession(token);
  cookieStore.delete(sessionCookieName);
}

export async function authenticateStaff(staffId: string, pin: string): Promise<SessionView | null> {
  if (isMockData()) return mockSessionService.authenticate(staffId, pin);
  try {
    const result = await backendRequest<{ token: string; expira_en: string; usuario: ApiUser }>("/auth/login", {
      method: "POST", body: { usuario_id: Number(staffId), pin },
    }, false);
    const session = sessionView(result.usuario);
    const expires = new Date(result.expira_en);
    if (!result.token || !Number.isFinite(expires.getTime())) throw new ApiError(502, "Respuesta de sesión inválida.");
    (await cookies()).set(apiSessionCookieName, result.token, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires,
    });
    return session;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

interface ApiUser { id: number; nombre: string; rol: "cajero" | "encargado"; }
function sessionView(user: ApiUser): SessionView {
  if (!Number.isInteger(user.id) || typeof user.nombre !== "string" || !["cajero", "encargado"].includes(user.rol)) {
    throw new ApiError(502, "Respuesta de usuario inválida.");
  }
  return { staffId: String(user.id), name: user.nombre, role: user.rol };
}
