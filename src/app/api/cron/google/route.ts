import { NextResponse, type NextRequest } from "next/server";
import { sincronizarTareasGoogle } from "@/lib/google/tareas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Repaso diario (vercel.json): manda a Google Tasks lo que haya quedado pendiente. */
export async function GET(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  return NextResponse.json(await sincronizarTareasGoogle({ limiteMs: 45_000 }));
}
