import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";
import { backendFetch } from "@/lib/api/server";

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!path.length || !["menu", "catalogo", "ordenes", "turnos"].includes(path[0]) || path.some((part) => !/^[a-zA-Z0-9_-]+$/.test(part))) {
    return NextResponse.json({ detail: "Ruta no disponible." }, { status: 404 });
  }
  if (!["GET", "HEAD"].includes(request.method) && request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ detail: "Origen no permitido." }, { status: 403 });
  }
  try {
    const rawBody = ["GET", "HEAD"].includes(request.method) ? "" : await request.text();
    const body: unknown = rawBody ? JSON.parse(rawBody) : undefined;
    const response = await backendFetch(`/${path.join("/")}${request.nextUrl.search}`, { method: request.method, body });
    return new Response(response.status === 204 ? null : await response.text(), {
      status: response.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json({ detail: error instanceof ApiError ? error.message : "No se pudo completar la solicitud." }, { status: error instanceof ApiError ? error.status : 502 });
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
