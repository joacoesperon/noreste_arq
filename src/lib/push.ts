import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Avisos push del panel (web app instalada en el celular o navegador con avisos activados).
 * Variables: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT (opcional: mailto: o https:// del estudio).
 * Sin claves no se envía nada (solo log), igual que el correo.
 */

export type AvisoPush = {
  titulo: string;
  cuerpo: string;
  /** Ruta del panel que se abre al tocar el aviso, p. ej. /admin?tarea=<id>. */
  url: string;
  /** Avisos con la misma etiqueta se reemplazan en vez de apilarse. */
  etiqueta?: string;
};

function configurado() {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!publica || !privada) return false;
  setVapidDetails(process.env.VAPID_SUBJECT || "https://norestearq.com", publica, privada);
  return true;
}

/** Manda el aviso a todos los dispositivos de esas personas. Nunca tira error: un aviso que no sale no frena la acción. */
export async function enviarPush(staffIds: string[], aviso: AvisoPush) {
  const ids = [...new Set(staffIds.filter(Boolean))];
  if (ids.length === 0) return;
  if (!configurado()) {
    console.log("[push] sin claves VAPID, no se envía:", aviso.titulo);
    return;
  }
  const admin = createAdminClient();
  if (!admin) {
    console.error("[push] falta SUPABASE_SERVICE_ROLE_KEY");
    return;
  }

  const { data: subs, error } = await admin
    .from("push_suscripciones")
    .select("id, endpoint, p256dh, auth")
    .in("staff_id", ids);
  if (error) {
    console.error("[push] suscripciones", error);
    return;
  }

  const payload = JSON.stringify(aviso);
  const vencidas: string[] = [];
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          TTL: 60 * 60 * 24,
          urgency: "high",
        });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404/410: el dispositivo dio de baja la suscripción (desinstaló la app, revocó el permiso…).
        if (status === 404 || status === 410) vencidas.push(s.id);
        else console.error("[push] envío", status, e);
      }
    })
  );
  if (vencidas.length) await admin.from("push_suscripciones").delete().in("id", vencidas);
}
