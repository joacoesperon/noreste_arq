import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleApi, tokenDeAcceso } from "./oauth";

// Lectura de Google Calendar de la cuenta del estudio (solo lectura) para la página Calendario.

const API = "https://www.googleapis.com/calendar/v3";
const TZ = "America/Argentina/Buenos_Aires";

export type EventoCalendario = {
  id: string;
  titulo: string;
  /** Días que ocupa (YYYY-MM-DD, ambos incluidos). */
  desde: string;
  hasta: string;
  /** "09:30" o null si es de todo el día. */
  hora: string | null;
  horaFin: string | null;
  lugar: string | null;
  link: string | null;
  color: string;
  calendario: string;
};

export type CalendarioGoogle = { nombre: string; color: string };

type ListaCalendarios = {
  items?: { id: string; summary: string; summaryOverride?: string; backgroundColor?: string; selected?: boolean; hidden?: boolean; primary?: boolean }[];
};
type Evento = {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
};

const diaHora = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partes(iso: string) {
  const p = Object.fromEntries(diaHora.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

function diaAnterior(fecha: string) {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function convertir(e: Evento, calendario: CalendarioGoogle): EventoCalendario | null {
  if (e.status === "cancelled" || !e.start || !e.end) return null;
  const base = {
    id: e.id,
    titulo: e.summary?.trim() || "(sin título)",
    lugar: e.location ?? null,
    link: e.htmlLink ?? null,
    color: calendario.color,
    calendario: calendario.nombre,
  };
  if (e.start.date && e.end.date) {
    // Todo el día: el fin de Google es exclusivo.
    return { ...base, desde: e.start.date, hasta: diaAnterior(e.end.date), hora: null, horaFin: null };
  }
  if (e.start.dateTime && e.end.dateTime) {
    const ini = partes(e.start.dateTime);
    const fin = partes(e.end.dateTime);
    // Un evento que termina a las 00:00 no ocupa el día siguiente.
    const hasta = fin.hora === "00:00" && fin.dia > ini.dia ? diaAnterior(fin.dia) : fin.dia;
    return { ...base, desde: ini.dia, hasta, hora: ini.hora, horaFin: fin.hora };
  }
  return null;
}

export type LecturaCalendario =
  | { ok: true; email: string; eventos: EventoCalendario[]; calendarios: CalendarioGoogle[] }
  | { ok: false; error: string };

/** Eventos entre dos días (incluidos) de los calendarios visibles de la cuenta conectada. */
export async function eventosEntre(desde: string, hasta: string): Promise<LecturaCalendario | null> {
  const db = createAdminClient();
  if (!db) return { ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY en el servidor." };
  const { data: cuenta } = await db.from("google_cuenta").select("email, refresh_token").eq("id", true).maybeSingle();
  if (!cuenta) return null;

  try {
    const token = await tokenDeAcceso(cuenta.refresh_token);
    const lista = await googleApi<ListaCalendarios>(token, `${API}/users/me/calendarList?minAccessRole=reader`);
    const visibles = (lista.items ?? []).filter((c) => !c.hidden && (c.selected || c.primary)).slice(0, 12);
    const calendarios = visibles.map((c) => ({
      id: c.id,
      nombre: c.primary ? "Estudio" : (c.summaryOverride ?? c.summary),
      color: c.backgroundColor ?? "#555555",
    }));

    const params = new URLSearchParams({
      timeMin: `${desde}T00:00:00-03:00`,
      timeMax: `${hasta}T23:59:59-03:00`,
      singleEvents: "true",
      orderBy: "startTime",
      timeZone: TZ,
      maxResults: "250",
    });
    const porCalendario = await Promise.all(
      calendarios.map(async (c) => {
        const r = await googleApi<{ items?: Evento[] }>(token, `${API}/calendars/${encodeURIComponent(c.id)}/events?${params}`).catch(
          () => ({ items: [] as Evento[] })
        );
        return (r.items ?? []).map((e) => convertir(e, c)).filter((e): e is EventoCalendario => !!e);
      })
    );
    const eventos = porCalendario
      .flat()
      .sort((a, b) => a.desde.localeCompare(b.desde) || (a.hora ?? "").localeCompare(b.hora ?? ""));
    return { ok: true, email: cuenta.email, eventos, calendarios: calendarios.map(({ nombre, color }) => ({ nombre, color })) };
  } catch (e) {
    console.error("eventosEntre", e);
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo leer el calendario." };
  }
}
