import "server-only";
import { cookies } from "next/headers";
import { ApiError, parseApiResponse, type ApiRequestOptions } from "./client";

export const apiSessionCookieName = "la_elotiza_api_session";

export async function backendFetch(path: string, options: ApiRequestOptions = {}, authenticated = true): Promise<Response> {
  const base = process.env.LA_ELOTIZA_API_URL ?? "http://127.0.0.1:8000";
  const headers = new Headers();
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (authenticated) {
    const token = (await cookies()).get(apiSessionCookieName)?.value;
    if (!token) throw new ApiError(401, "Inicia sesión para continuar.");
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(`${base.replace(/\/$/, "")}${path}`, {
    method: options.method ?? "GET", headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store", signal: AbortSignal.timeout(15000),
  }).catch(() => { throw new ApiError(503, "No se pudo conectar con la API."); });
}

export async function backendRequest<T>(path: string, options: ApiRequestOptions = {}, authenticated = true): Promise<T> {
  return parseApiResponse<T>(await backendFetch(path, options, authenticated));
}
