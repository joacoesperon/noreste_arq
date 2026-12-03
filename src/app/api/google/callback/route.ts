import { NextResponse, type NextRequest } from "next/server";
import { authorizeApi } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { canjearCodigo, googleConfigurado, revocar } from "@/lib/google/oauth";
import { programarSincronizacionGoogle, reiniciarIdsGoogle } from "@/lib/google/tareas";

export const dynamic = "force-dynamic";

/** Vuelta del consentimiento de Google: guarda el refresh token de la cuenta del estudio. */
export async function GET(request: NextRequest) {
  const { staff, error } = await authorizeApi();
  if (error) return error;

  const volver = (estado: string) => {
    const res = NextResponse.redirect(new URL(`/admin/calendario?google=${estado}`, request.url));
    res.cookies.delete({ name: "google_oauth_state", path: "/api/google" });
    return res;
  };

  const params = request.nextUrl.searchParams;
  const state = request.cookies.get("google_oauth_state")?.value;
  if (params.get("error")) return volver("cancelado");
  const code = params.get("code");
  if (!code || !state || params.get("state") !== state) return volver("error");

  const db = createAdminClient();
  if (!db || !googleConfigurado()) return volver("sin-configurar");

  try {
    const r = await canjearCodigo(code, `${request.nextUrl.origin}/api/google/callback`);
    if (r.faltan.length || !r.refreshToken || !r.email) {
      if (r.refreshToken) await revocar(r.refreshToken);
      return volver("permisos");
    }

    const { data: anterior } = await db.from("google_cuenta").select("email, refresh_token").eq("id", true).maybeSingle();
    const mismaCuenta = anterior?.email.toLowerCase() === r.email.toLowerCase();
    if (anterior && anterior.refresh_token !== r.refreshToken) await revocar(anterior.refresh_token);

    const { error: errGuardar } = await db.from("google_cuenta").upsert({
      id: true,
      email: r.email,
      refresh_token: r.refreshToken,
      conectada_por: staff.id,
      conectada_at: new Date().toISOString(),
      ultimo_error: null,
      sincronizando_hasta: null,
      // Otra cuenta: lista nueva y todas las tareas se vuelven a crear ahí.
      ...(mismaCuenta ? {} : { lista_tareas_id: null }),
    });
    if (errGuardar) throw errGuardar;
    if (!mismaCuenta) await reiniciarIdsGoogle(db);
  } catch (e) {
    console.error("google callback", e);
    return volver("error");
  }

  programarSincronizacionGoogle();
  return volver("conectado");
}
