export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export interface ApiRequestOptions {
  method?: string;
  body?: unknown;
}

export async function parseApiResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data && typeof data === "object" && "detail" in data ? data.detail : null;
    throw new ApiError(response.status, typeof detail === "string" ? detail : "No se pudo completar la solicitud.");
  }
  if (data === null) throw new ApiError(502, "La API devolvió una respuesta inválida.");
  return data as T;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const response = await fetch(`/api/backend${path}`, {
    method: options.method ?? "GET",
    headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  }).catch(() => { throw new ApiError(503, "No se pudo conectar con la API."); });
  return parseApiResponse<T>(response);
}
