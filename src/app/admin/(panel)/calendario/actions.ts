"use server";

import { revalidatePath } from "next/cache";
import { getStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleApi, revocar, tokenDeAcceso } from "@/lib/google/oauth";
import { reiniciarIdsGoogle, sincronizarTareasGoogle } from "@/lib/google/tareas";

type Resultado = { ok: true; mensaje: string } | { ok: false; error: string };

// google_cuenta solo se lee con la service role: el permiso se controla acá.
async function puedeEditar() {
  const staff = await getStaff();
  return !!staff && staff.rol !== "lectura";
}

export async function sincronizarAhora(): Promise<Resultado> {
  if (!(await puedeEditar())) return { ok: false, error: "No tenés permiso para hacer esto." };
  const r = await sincronizarTareasGoogle({ limiteMs: 40_000 });
  revalidatePath("/admin/calendario");
  if (!r.ok) return { ok: false, error: r.omitida ? "Ya se está sincronizando. Probá en un minuto." : r.error };
  const partes = [r.enviadas && `${r.enviadas} tarea${r.enviadas === 1 ? "" : "s"} enviada${r.enviadas === 1 ? "" : "s"}`, r.borradas && `${r.borradas} borrada${r.borradas === 1 ? "" : "s"}`].filter(Boolean);
  const mensaje = partes.length ? partes.join(", ") : "Todo estaba al día";
  return { ok: true, mensaje: r.quedan ? `${mensaje}. Quedan más: se siguen mandando solas.` : `${mensaje}.` };
}

/** Desconecta la cuenta: borra la lista «noreste arq» de Google Tasks y revoca el permiso. */
export async function desconectarGoogle(): Promise<Resultado> {
  if (!(await puedeEditar())) return { ok: false, error: "No tenés permiso para hacer esto." };
  const db = createAdminClient();
  if (!db) return { ok: false, error: "Falta configurar el servidor." };
  const { data: cuenta } = await db.from("google_cuenta").select("refresh_token, lista_tareas_id").eq("id", true).maybeSingle();
  if (!cuenta) return { ok: true, mensaje: "No había ninguna cuenta conectada." };

  if (cuenta.lista_tareas_id) {
    try {
      const token = await tokenDeAcceso(cuenta.refresh_token);
      await googleApi(token, `https://tasks.googleapis.com/tasks/v1/users/@me/lists/${encodeURIComponent(cuenta.lista_tareas_id)}`, {
        method: "DELETE",
      });
    } catch (e) {
      console.error("desconectarGoogle: no se pudo borrar la lista", e);
    }
  }
  await revocar(cuenta.refresh_token);
  const { error } = await db.from("google_cuenta").delete().eq("id", true);
  if (error) return { ok: false, error: "No se pudo desconectar. Probá de nuevo." };
  await reiniciarIdsGoogle(db);
  revalidatePath("/admin/calendario");
  return { ok: true, mensaje: "Cuenta de Google desconectada." };
}
