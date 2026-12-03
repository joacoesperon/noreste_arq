import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/correo";
import { estadoTareaLabel } from "@/lib/tareas/constants";
import { GoogleError, googleApi, googleConfigurado, tokenDeAcceso } from "./oauth";

// Sincronización de las tareas del panel con Google Tasks (un solo sentido: panel → Google).
// Google Calendar muestra las tareas con fecha en su día. Lo que se cambie en Google se pisa
// la próxima vez que se edite la tarea en el panel.
//
// Qué mandar lo marcan triggers de la base (migración 20261203000000_google): tareas con
// google_pendiente_desde y la cola google_tareas_borradas. Se corre después de cada cambio
// (programarSincronizacionGoogle), al abrir el calendario y una vez por día (cron).

const TASKS = "https://tasks.googleapis.com/tasks/v1";
const NOMBRE_LISTA = "noreste arq";

type Db = NonNullable<ReturnType<typeof createAdminClient>>;

type TareaGoogle = {
  id: string;
  titulo: string;
  descripcion: string | null;
  fecha: string | null;
  estado: string;
  tipo: string;
  google_task_id: string | null;
  google_pendiente_desde: string | null;
  obra: { titulo: string } | null;
  responsable: { nombre: string } | null;
};

function cuerpo(t: TareaGoogle) {
  const notas = [
    t.descripcion?.trim(),
    [
      t.tipo === "entrega" ? "Entrega de documentación" : null,
      t.estado !== "completada" ? estadoTareaLabel(t.estado) : null,
      t.responsable ? `Responsable: ${t.responsable.nombre}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    `Ver en el panel: ${SITE_URL}/admin?tarea=${t.id}`,
  ].filter(Boolean);
  const completada = t.estado === "completada";
  return {
    title: (t.obra ? `${t.titulo} · ${t.obra.titulo}` : t.titulo).slice(0, 1000),
    notes: notas.join("\n\n").slice(0, 8000),
    // Google Tasks guarda solo el día: la hora se ignora.
    due: t.fecha ? `${t.fecha}T00:00:00.000Z` : null,
    status: completada ? "completed" : "needsAction",
    ...(completada ? {} : { completed: null }),
  };
}

async function crearLista(token: string) {
  const lista = await googleApi<{ id: string }>(token, `${TASKS}/users/@me/lists`, {
    method: "POST",
    body: JSON.stringify({ title: NOMBRE_LISTA }),
  });
  return lista.id;
}

/** Olvida los ids de Google (otra cuenta o lista borrada): todo se vuelve a crear. */
export async function reiniciarIdsGoogle(db: Db) {
  await db
    .from("tareas")
    .update({ google_task_id: null, google_pendiente_desde: new Date().toISOString() })
    .not("google_task_id", "is", null);
  await db.from("google_tareas_borradas").delete().neq("task_id", "");
}

const CAMPOS =
  "id, titulo, descripcion, fecha, estado, tipo, google_task_id, google_pendiente_desde, obra:obras(titulo), responsable:staff!tareas_responsable_id_fkey(nombre)";

export type ResultadoSync =
  | { ok: true; enviadas: number; borradas: number; quedan: boolean }
  | { ok: false; error: string; omitida?: boolean };

/**
 * Manda a Google lo pendiente. Corre de a una por vez (candado en google_cuenta): si ya hay
 * otra corriendo, no hace nada (esa toma los cambios en su próxima vuelta o lo hace la siguiente).
 */
export async function sincronizarTareasGoogle({ limiteMs = 40_000 } = {}): Promise<ResultadoSync> {
  const db = createAdminClient();
  if (!db || !googleConfigurado()) return { ok: false, error: "Google no está configurado.", omitida: true };

  const ahora = new Date();
  const { data: cuenta } = await db
    .from("google_cuenta")
    .update({ sincronizando_hasta: new Date(ahora.getTime() + limiteMs + 30_000).toISOString() })
    .eq("id", true)
    .or(`sincronizando_hasta.is.null,sincronizando_hasta.lt.${ahora.toISOString()}`)
    .select("refresh_token, lista_tareas_id")
    .maybeSingle();
  if (!cuenta) return { ok: false, error: "Sin cuenta conectada o sincronización en curso.", omitida: true };

  const inicio = Date.now();
  const tiempo = () => Date.now() - inicio < limiteMs;
  let enviadas = 0;
  let borradas = 0;
  let quedan = false;
  let error: string | null = null;
  let reconectar = false;

  try {
    const token = await tokenDeAcceso(cuenta.refresh_token);
    let lista = cuenta.lista_tareas_id;
    if (!lista) {
      lista = await crearLista(token);
      await db.from("google_cuenta").update({ lista_tareas_id: lista }).eq("id", true);
    }

    // 1. Borradas en el panel.
    const { data: cola } = await db.from("google_tareas_borradas").select("task_id").limit(200);
    for (const b of cola ?? []) {
      if (!tiempo()) break;
      try {
        await googleApi(token, `${TASKS}/lists/${lista}/tasks/${encodeURIComponent(b.task_id)}`, { method: "DELETE" });
      } catch (e) {
        // Ya no estaba (la borraron en Google): igual se saca de la cola.
        if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e;
      }
      await db.from("google_tareas_borradas").delete().eq("task_id", b.task_id);
      borradas++;
    }

    // 2. Nuevas y cambiadas. Hasta 5 vueltas; si una vuelta no logra mandar nada, se corta.
    for (let vuelta = 0; vuelta < 5 && tiempo(); vuelta++) {
      const { data: pendientes, error: errLeer } = await db
        .from("tareas")
        .select(CAMPOS)
        .not("google_pendiente_desde", "is", null)
        .order("google_pendiente_desde")
        .limit(50);
      if (errLeer) throw errLeer;
      if (!pendientes?.length) break;

      let hechas = 0;
      for (const t of pendientes as TareaGoogle[]) {
        if (!tiempo()) break;
        try {
          // Las completadas que nunca llegaron a Google no se mandan (historial viejo).
          if (t.google_task_id || t.estado !== "completada") {
            const body = JSON.stringify(cuerpo(t));
            let id = t.google_task_id;
            if (id) {
              try {
                await googleApi(token, `${TASKS}/lists/${lista}/tasks/${encodeURIComponent(id)}`, { method: "PATCH", body });
              } catch (e) {
                if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e;
                id = null; // la borraron en Google: se vuelve a crear
              }
            }
            if (!id) {
              let creada: { id: string };
              try {
                creada = await googleApi<{ id: string }>(token, `${TASKS}/lists/${lista}/tasks`, { method: "POST", body });
              } catch (e) {
                if (!(e instanceof GoogleError && e.status === 404)) throw e;
                // Borraron la lista en Google: lista nueva y todo se vuelve a mandar.
                lista = await crearLista(token);
                await db.from("google_cuenta").update({ lista_tareas_id: lista }).eq("id", true);
                await reiniciarIdsGoogle(db);
                creada = await googleApi<{ id: string }>(token, `${TASKS}/lists/${lista}/tasks`, { method: "POST", body });
              }
              await db.from("tareas").update({ google_task_id: creada.id }).eq("id", t.id);
            }
            enviadas++;
          }
          // Solo se marca al día si nadie la cambió mientras tanto.
          await db
            .from("tareas")
            .update({ google_pendiente_desde: null })
            .eq("id", t.id)
            .eq("google_pendiente_desde", t.google_pendiente_desde!);
          hechas++;
        } catch (e) {
          if (e instanceof GoogleError && e.reconectar) throw e;
          error = e instanceof Error ? e.message : "Error al sincronizar";
          console.error("sincronizarTareasGoogle", t.id, e);
        }
      }
      if (hechas === 0) break;
    }

    const { count } = await db
      .from("tareas")
      .select("id", { count: "exact", head: true })
      .not("google_pendiente_desde", "is", null)
      .or("google_task_id.not.is.null,estado.neq.completada");
    quedan = (count ?? 0) > 0;
  } catch (e) {
    reconectar = e instanceof GoogleError && e.reconectar;
    error = e instanceof Error ? e.message : "Error al sincronizar";
    console.error("sincronizarTareasGoogle", e);
  } finally {
    await db
      .from("google_cuenta")
      .update({
        sincronizando_hasta: null,
        ultimo_error: error,
        ...(error ? {} : { ultima_sincronizacion: new Date().toISOString() }),
      })
      .eq("id", true);
  }

  if (error) return { ok: false, error: reconectar ? error : `Algunas tareas no se pudieron mandar: ${error}` };
  return { ok: true, enviadas, borradas, quedan };
}

/** Después de responder al usuario (no lo hace esperar), manda los cambios a Google. */
export function programarSincronizacionGoogle() {
  if (!googleConfigurado()) return;
  after(async () => {
    await sincronizarTareasGoogle({ limiteMs: 25_000 }).catch((e) => console.error("programarSincronizacionGoogle", e));
  });
}
