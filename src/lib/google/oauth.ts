import "server-only";

// Conexión con la cuenta de Google del estudio (OAuth 2.0, un solo consentimiento con refresh token).
// Variables de entorno: GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET (cliente OAuth «Aplicación web» en
// Google Cloud, con las APIs de Google Calendar y Google Tasks habilitadas). URI de redirección:
// <sitio>/api/google/callback (una por dominio: producción y, si hace falta, http://localhost:3000).

export const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/tasks",
];

export function googleConfigurado() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** El refresh token ya no sirve (revocado, vencido o cambió la contraseña): hay que reconectar. */
    readonly reconectar = false
  ) {
    super(message);
  }
}

export const MENSAJE_RECONECTAR = "La conexión con Google venció o fue revocada. Volvé a conectar la cuenta.";

export function urlAutorizacion({ redirectUri, state, loginHint }: { redirectUri: string; state: string; loginHint?: string | null }) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // siempre devuelve refresh token, aunque la cuenta ya haya dado permiso
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) params.set("login_hint", loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

type TokenRespuesta = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

async function pedirToken(params: Record<string, string>): Promise<TokenRespuesta> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...params,
    }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as TokenRespuesta;
  if (!res.ok || json.error) {
    const reconectar = json.error === "invalid_grant";
    throw new GoogleError(reconectar ? MENSAJE_RECONECTAR : `Google: ${json.error_description ?? json.error ?? res.status}`, res.status, reconectar);
  }
  return json;
}

/** Canjea el código del consentimiento: refresh token, correo de la cuenta y permisos otorgados. */
export async function canjearCodigo(code: string, redirectUri: string) {
  const t = await pedirToken({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  // El id_token viene directo de Google por HTTPS: alcanza con leer el correo, sin verificar la firma.
  let email: string | null = null;
  try {
    const payload = JSON.parse(Buffer.from(t.id_token!.split(".")[1], "base64url").toString());
    email = typeof payload.email === "string" ? payload.email : null;
  } catch {
    email = null;
  }
  const otorgados = new Set((t.scope ?? "").split(" "));
  const faltan = SCOPES.filter((s) => s.startsWith("https://") && !otorgados.has(s));
  return { refreshToken: t.refresh_token ?? null, accessToken: t.access_token, email, faltan };
}

// Token de acceso en memoria mientras dure la instancia (vale 1 hora).
let cache: { refresh: string; token: string; vence: number } | null = null;

export async function tokenDeAcceso(refreshToken: string) {
  if (cache && cache.refresh === refreshToken && cache.vence > Date.now() + 60_000) return cache.token;
  const t = await pedirToken({ refresh_token: refreshToken, grant_type: "refresh_token" });
  cache = { refresh: refreshToken, token: t.access_token, vence: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

export async function revocar(token: string) {
  cache = null;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
}

/** Llamada a una API de Google. Devuelve null en 204; lanza GoogleError con el estado HTTP. */
export async function googleApi<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  if (res.status === 204) return null as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = json?.error?.message ?? res.statusText;
    throw new GoogleError(`Google (${res.status}): ${msg}`, res.status, res.status === 401);
  }
  return json as T;
}
