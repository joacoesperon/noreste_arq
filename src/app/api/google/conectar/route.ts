import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authorizeApi } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleConfigurado, urlAutorizacion } from "@/lib/google/oauth";

export const dynamic = "force-dynamic";

/** Empieza la conexión con la cuenta de Google del estudio: manda al consentimiento de Google. */
export async function GET(request: NextRequest) {
  const { error } = await authorizeApi();
  if (error) return error;
  if (!googleConfigurado()) {
    return NextResponse.redirect(new URL("/admin/calendario?google=sin-configurar", request.url));
  }

  // Si ya hubo una cuenta conectada, Google la sugiere directamente.
  const { data: cuenta } = (await createAdminClient()?.from("google_cuenta").select("email").eq("id", true).maybeSingle()) ?? {};

  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(
    urlAutorizacion({ redirectUri: `${request.nextUrl.origin}/api/google/callback`, state, loginHint: cuenta?.email })
  );
  res.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}
