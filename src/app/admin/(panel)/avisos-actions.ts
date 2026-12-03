"use server";

import { z } from "zod";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enviarPush } from "@/lib/push";

type Resultado = { ok: true } | { ok: false; error: string };

const suscripcionSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
});

/** Guarda (o reasigna a quien tiene la sesión) la suscripción push de este dispositivo. */
export async function guardarSuscripcion(suscripcion: unknown, dispositivo: string): Promise<Resultado> {
  const staff = await getStaff();
  if (!staff) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  if (staff.rol === "lectura") return { ok: false, error: "Los usuarios de solo lectura no reciben avisos." };
  const parsed = suscripcionSchema.safeParse(suscripcion);
  if (!parsed.success) return { ok: false, error: "El navegador devolvió una suscripción inválida." };
  const { endpoint, keys } = parsed.data;

  const fila = { staff_id: staff.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, dispositivo: dispositivo.slice(0, 300) };
  const supabase = await createClient();
  let { error } = await supabase.from("push_suscripciones").upsert(fila, { onConflict: "endpoint" });
  if (error) {
    // El dispositivo estaba a nombre de otra persona (RLS no deja tocar su fila): se libera y se vuelve a guardar.
    const admin = createAdminClient();
    if (admin) {
      await admin.from("push_suscripciones").delete().eq("endpoint", endpoint);
      ({ error } = await supabase.from("push_suscripciones").insert(fila));
    }
  }
  if (error) {
    console.error("guardarSuscripcion", error);
    return { ok: false, error: "No se pudieron activar los avisos. Probá de nuevo." };
  }
  return { ok: true };
}

export async function borrarSuscripcion(endpoint: string): Promise<Resultado> {
  if (!(await getStaff())) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  const supabase = await createClient();
  await supabase.from("push_suscripciones").delete().eq("endpoint", endpoint);
  return { ok: true };
}

export async function probarAviso(): Promise<Resultado> {
  const staff = await getStaff();
  if (!staff) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  await enviarPush([staff.id], {
    titulo: "Avisos activados",
    cuerpo: "Así te van a llegar las entregas para revisar.",
    url: "/admin",
    etiqueta: "prueba",
  });
  return { ok: true };
}
