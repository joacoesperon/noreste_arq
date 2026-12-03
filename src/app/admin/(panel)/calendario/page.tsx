import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { eventosEntre } from "@/lib/google/calendario";
import { googleConfigurado } from "@/lib/google/oauth";
import { programarSincronizacionGoogle } from "@/lib/google/tareas";
import { listStaffOptions } from "@/lib/obras/queries";
import { listObrasOpciones, listTareasEntre } from "@/lib/tareas/queries";
import { hoyAR, lunesDe } from "@/lib/tareas/semanas";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CalendarioMes } from "@/components/admin/calendario/calendario-mes";
import { GoogleConexion } from "@/components/admin/calendario/google-conexion";
import { TareasProvider } from "@/components/admin/tareas/tareas-context";

export const metadata: Metadata = { title: "Calendario" };

type Props = { searchParams: Promise<{ mes?: string; google?: string }> };

const AVISOS: Record<string, { texto: string; error?: boolean }> = {
  conectado: { texto: "Cuenta de Google conectada. Las tareas se están mandando a Google Tasks." },
  cancelado: { texto: "Se canceló la conexión con Google.", error: true },
  permisos: {
    texto: "Faltaron permisos: al conectar, dejá tildados el acceso al calendario y a las tareas.",
    error: true,
  },
  "sin-configurar": { texto: "Falta configurar Google en el servidor (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).", error: true },
  error: { texto: "No se pudo conectar con Google. Probá de nuevo.", error: true },
};

function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function moverMes(mes: string, delta: number) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

const mesFormat = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });

export default async function CalendarioPage({ searchParams }: Props) {
  const { mes: mesParam, google } = await searchParams;
  const hoy = hoyAR();
  const mes = mesParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesParam) ? mesParam : hoy.slice(0, 7);

  // Grilla de lunes a domingo que cubre el mes entero.
  const primero = `${mes}-01`;
  const ultimo = sumarDias(`${moverMes(mes, 1)}-01`, -1);
  const desde = lunesDe(primero);
  const hasta = sumarDias(lunesDe(ultimo), 6);
  const semanas: string[][] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => sumarDias(d, i)));
  }

  const supabase = await createClient();
  const [staff, staffOptions, obras, tareas, { data: estado }] = await Promise.all([
    getStaff(),
    listStaffOptions(),
    listObrasOpciones(),
    listTareasEntre(desde, hasta).catch(() => []),
    supabase.rpc("google_estado").maybeSingle(),
  ]);
  const configurado = googleConfigurado();
  const lectura = estado ? await eventosEntre(desde, hasta) : null;
  // Si quedó algo sin mandar (por ejemplo, un corte), se reintenta al abrir el calendario.
  if (estado && estado.pendientes > 0) programarSincronizacionGoogle();

  const puedeEditar = staff!.rol !== "lectura";
  const aviso = google ? AVISOS[google] : null;
  const [anio, numMes] = mes.split("-");
  const linkGoogle = `https://calendar.google.com/calendar/r/month/${anio}/${Number(numMes)}/1${
    estado ? `?authuser=${encodeURIComponent(estado.email)}` : ""
  }`;
  const nombreMes = mesFormat.format(new Date(`${primero}T00:00:00Z`));

  return (
    <TareasProvider yo={staff!.id} staff={staffOptions} obras={obras}>
      <div className="flex flex-col gap-6 p-6 md:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Calendario</h1>
            <p className="text-sm text-muted-foreground">
              {estado ? (
                <>Google Calendar del estudio y las tareas del tablero con fecha.</>
              ) : (
                <>Tareas del tablero con fecha. Conectá Google para ver también el calendario del estudio.</>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" asChild>
              <Link href={`/admin/calendario?mes=${moverMes(mes, -1)}`} aria-label="Mes anterior">
                <ChevronLeft />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/admin/calendario">Hoy</Link>
            </Button>
            <Button variant="outline" size="icon" asChild>
              <Link href={`/admin/calendario?mes=${moverMes(mes, 1)}`} aria-label="Mes siguiente">
                <ChevronRight />
              </Link>
            </Button>
            <span className="min-w-40 text-lg font-medium first-letter:uppercase">{nombreMes}</span>
            {estado && (
              <Button variant="ghost" asChild>
                <a href={linkGoogle} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  Abrir en Google
                </a>
              </Button>
            )}
          </div>
        </div>

        {aviso && (
          <p
            className={
              aviso.error
                ? "rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                : "rounded-md border bg-muted/60 px-4 py-3 text-sm"
            }
          >
            {aviso.texto}
          </p>
        )}

        {!estado && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="size-5" />
                Conectar Google Calendar
              </CardTitle>
              <CardDescription>
                Iniciá sesión con la cuenta de Google del estudio. El panel va a mostrar su calendario acá y va a mandar las
                tareas del tablero a Google Tasks (lista «noreste arq»), así aparecen en Google Calendar en su fecha.
              </CardDescription>
            </CardHeader>
            <CardFooter>
              {!configurado ? (
                <p className="text-sm text-muted-foreground">
                  Falta configurar las credenciales de Google en el servidor (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).
                </p>
              ) : puedeEditar ? (
                <Button asChild>
                  {/* Ruta de API que redirige a Google: navegación completa, no <Link>. */}
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href="/api/google/conectar">Conectar con Google</a>
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">Usuario de solo lectura: no puede conectar cuentas.</p>
              )}
            </CardFooter>
          </Card>
        )}

        {lectura && !lectura.ok && (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            No se pudo leer Google Calendar: {lectura.error}
          </p>
        )}

        <CalendarioMes
          semanas={semanas}
          mes={mes}
          hoy={hoy}
          eventos={lectura?.ok ? lectura.eventos : []}
          calendarios={lectura?.ok ? lectura.calendarios : []}
          tareas={tareas}
        />

        {estado && (
          <GoogleConexion
            email={estado.email}
            ultimaSincronizacion={estado.ultima_sincronizacion}
            ultimoError={estado.ultimo_error}
            pendientes={Number(estado.pendientes)}
            puedeEditar={puedeEditar}
          />
        )}
      </div>
    </TareasProvider>
  );
}
