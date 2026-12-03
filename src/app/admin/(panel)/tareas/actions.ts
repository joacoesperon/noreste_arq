"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getStaff, type StaffUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { programarSincronizacionGoogle } from "@/lib/google/tareas";
import { SITE_URL, enviarCorreo } from "@/lib/correo";
import { enviarPush } from "@/lib/push";
import { estadoTareaLabel } from "@/lib/tareas/constants";
import { getTarea, type TareaDetalle } from "@/lib/tareas/queries";
import { envioRevisionSchema, tareaSchema } from "@/lib/tareas/schemas";

export type Resultado = { ok: true; id: string } | { ok: false; error: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Contexto = { supabase: Supabase; staff: StaffUser };

async function contexto(): Promise<Contexto | null> {
  const staff = await getStaff();
  if (!staff) return null;
  return { supabase: await createClient(), staff };
}

const SIN_SESION: Resultado = { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
const ERROR: Resultado = { ok: false, error: "No se pudo guardar. Probá de nuevo." };

function revalidar() {
  // El tablero, las fichas de obra y el menú muestran tareas.
  revalidatePath("/admin", "layout");
  // Y Google Tasks (si está conectado): solo manda lo que cambió.
  programarSincronizacionGoogle();
}

async function registrar(ctx: Contexto, tareaId: string, tipo: string, detalle?: string | null) {
  await ctx.supabase
    .from("tarea_eventos")
    .insert({ tarea_id: tareaId, actor_id: ctx.staff.id, tipo, detalle: detalle ?? null });
}

/**
 * Avisos de las entregas (pregunta 18): al revisor, y al responsable cuando se resuelve.
 * Push a sus dispositivos (web app con avisos activados) y correo.
 */
async function avisarEntrega(ctx: Contexto, id: string, evento: "revision" | "aprobada" | "devuelta", detalle?: string) {
  const { data: t } = await ctx.supabase
    .from("tareas")
    .select("titulo, responsable_id, revisor_id, obra:obras(titulo)")
    .eq("id", id)
    .single();
  if (!t) return;
  const destinatarioId = evento === "revision" ? t.revisor_id : t.responsable_id;
  if (!destinatarioId || destinatarioId === ctx.staff.id) return;

  const obra = t.obra?.titulo ? ` · ${t.obra.titulo}` : "";
  const quien = ctx.staff.nombre.split(" ")[0];
  const push = {
    titulo:
      evento === "revision" ? "Entrega para revisar" : evento === "aprobada" ? "Entrega aprobada" : "Entrega devuelta",
    cuerpo:
      evento === "revision"
        ? `${quien} te mandó a revisar «${t.titulo}»${obra}`
        : `${quien} ${evento === "aprobada" ? "aprobó" : "devolvió"} «${t.titulo}»${obra}${detalle ? `: ${detalle}` : ""}`,
    url: `/admin?tarea=${id}`,
    etiqueta: `tarea-${id}`,
  };
  after(() => enviarPush([destinatarioId], push));

  const { data: persona } = await ctx.supabase.from("staff").select("nombre, email").eq("id", destinatarioId).single();
  if (!persona?.email) return;

  const boton = { texto: evento === "revision" ? "Revisar la entrega" : "Ver la tarea", url: `${SITE_URL}/admin?tarea=${id}` };
  const nombre = persona.nombre.split(" ")[0];
  if (evento === "revision") {
    await enviarCorreo({
      para: persona.email,
      asunto: `Entrega para revisar: ${t.titulo}${obra}`,
      titulo: "Tenés una entrega para revisar",
      parrafos: [`Hola ${nombre}, ${ctx.staff.nombre} envió «${t.titulo}»${obra} a revisión.`, "Revisá la documentación y aprobala o devolvela con lo que haya que corregir."],
      boton,
    });
  } else {
    await enviarCorreo({
      para: persona.email,
      asunto: `Entrega ${evento === "aprobada" ? "aprobada" : "devuelta"}: ${t.titulo}${obra}`,
      titulo: evento === "aprobada" ? "Tu entrega fue aprobada" : "Tu entrega volvió para corregir",
      parrafos: [
        `Hola ${nombre}, ${ctx.staff.nombre} ${evento === "aprobada" ? "aprobó" : "devolvió"} «${t.titulo}»${obra}.`,
        ...(detalle ? [`Qué corregir: ${detalle}`] : []),
      ],
      boton,
    });
  }
}

export async function cargarTarea(id: string): Promise<TareaDetalle | null> {
  if (!(await getStaff())) return null;
  return getTarea(id).catch(() => null);
}

export async function crearTarea(payload: unknown): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const parsed = tareaSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { data, error } = await ctx.supabase
    .from("tareas")
    .insert({ ...parsed.data, created_by: ctx.staff.id })
    .select("id")
    .single();
  if (error) {
    console.error("crearTarea", error);
    return ERROR;
  }
  await registrar(ctx, data.id, "creada");
  revalidar();
  return { ok: true, id: data.id };
}

export async function actualizarTarea(id: string, payload: unknown): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const parsed = tareaSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { data: actual } = await ctx.supabase.from("tareas").select("tipo, estado").eq("id", id).single();
  if (!actual) return { ok: false, error: "La tarea no existe." };
  if (actual.estado === "en_revision" && actual.tipo !== parsed.data.tipo) {
    return { ok: false, error: "No se puede cambiar el tipo mientras está en revisión." };
  }
  // Una tarea completada como general no puede pasar a ser entrega sin aprobación.
  if (actual.estado === "completada" && parsed.data.tipo === "entrega" && actual.tipo !== "entrega") {
    return { ok: false, error: "Reabrí la tarea antes de convertirla en entrega." };
  }

  const { error } = await ctx.supabase.from("tareas").update(parsed.data).eq("id", id);
  if (error) {
    console.error("actualizarTarea", error);
    return ERROR;
  }
  revalidar();
  return { ok: true, id };
}

/**
 * Cambio de estado manual. Las entregas no se completan por acá: pasan por
 * «Enviar a revisión» y la aprobación de otra persona.
 */
export async function cambiarEstado(id: string, estado: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  if (!["pendiente", "en_curso", "completada"].includes(estado)) return { ok: false, error: "Estado inválido." };

  const { data: t } = await ctx.supabase.from("tareas").select("tipo, estado").eq("id", id).single();
  if (!t) return { ok: false, error: "La tarea no existe." };
  if (t.tipo === "entrega" && estado === "completada") {
    return { ok: false, error: "Las entregas se completan con la aprobación de otra persona." };
  }
  if (t.estado === estado) return { ok: true, id };

  const completada = estado === "completada";
  const { error } = await ctx.supabase
    .from("tareas")
    .update({
      estado,
      completada_at: completada ? new Date().toISOString() : null,
      completada_por: completada ? ctx.staff.id : null,
      // Reabrir una entrega aprobada o en revisión invalida la revisión anterior.
      ...(t.tipo === "entrega" ? { aprobada_por: null, aprobada_at: null } : {}),
    })
    .eq("id", id);
  if (error) {
    console.error("cambiarEstado", error);
    return ERROR;
  }
  await registrar(ctx, id, "estado", `${estadoTareaLabel(t.estado)} → ${estadoTareaLabel(estado)}`);
  revalidar();
  return { ok: true, id };
}

export async function enviarARevision(id: string, payload: unknown): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const parsed = envioRevisionSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const datos = parsed.data;

  const { data: t } = await ctx.supabase.from("tareas").select("tipo, estado, responsable_id").eq("id", id).single();
  if (!t) return { ok: false, error: "La tarea no existe." };
  if (t.tipo !== "entrega") return { ok: false, error: "Solo las entregas pasan por revisión." };
  if (t.estado === "completada" || t.estado === "en_revision") {
    return { ok: false, error: "La tarea ya fue enviada a revisión." };
  }
  const responsable = t.responsable_id ?? ctx.staff.id;
  if (datos.revisor_id && (datos.revisor_id === responsable || datos.revisor_id === ctx.staff.id)) {
    return { ok: false, error: "La revisión la tiene que hacer otra persona." };
  }

  const { error } = await ctx.supabase
    .from("tareas")
    .update({ ...datos, estado: "en_revision", responsable_id: responsable })
    .eq("id", id);
  if (error) {
    console.error("enviarARevision", error);
    return ERROR;
  }
  await registrar(ctx, id, "enviada_revision", datos.comentario_cierre);
  if (datos.revisor_id) await avisarEntrega(ctx, id, "revision");
  revalidar();
  return { ok: true, id };
}

async function tareaEnRevision(ctx: Contexto, id: string) {
  const { data: t } = await ctx.supabase
    .from("tareas")
    .select("tipo, estado, responsable_id, revisor_id")
    .eq("id", id)
    .single();
  if (!t || t.tipo !== "entrega" || t.estado !== "en_revision") {
    return { error: "La tarea no está en revisión." } as const;
  }
  if (t.responsable_id === ctx.staff.id) {
    return { error: "No podés aprobar tu propia entrega: la revisa otra persona." } as const;
  }
  return { tarea: t } as const;
}

export async function aprobarEntrega(id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const r = await tareaEnRevision(ctx, id);
  if ("error" in r) return { ok: false, error: r.error! };

  const ahora = new Date().toISOString();
  const { error } = await ctx.supabase
    .from("tareas")
    .update({
      estado: "completada",
      aprobada_por: ctx.staff.id,
      aprobada_at: ahora,
      completada_at: ahora,
      completada_por: ctx.staff.id,
    })
    .eq("id", id);
  if (error) {
    console.error("aprobarEntrega", error);
    return ERROR;
  }
  await registrar(ctx, id, "aprobada");
  await avisarEntrega(ctx, id, "aprobada");
  revalidar();
  return { ok: true, id };
}

export async function devolverEntrega(id: string, comentario: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const motivo = comentario.trim();
  if (!motivo) return { ok: false, error: "Explicá qué hay que corregir." };
  const r = await tareaEnRevision(ctx, id);
  if ("error" in r) return { ok: false, error: r.error! };

  const { error } = await ctx.supabase.from("tareas").update({ estado: "en_curso" }).eq("id", id);
  if (error) return ERROR;
  await registrar(ctx, id, "devuelta", motivo);
  await avisarEntrega(ctx, id, "devuelta", motivo);
  revalidar();
  return { ok: true, id };
}

export async function comentarTarea(id: string, texto: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const t = texto.trim();
  if (!t) return { ok: false, error: "Escribí un comentario." };
  await registrar(ctx, id, "comentario", t.slice(0, 5000));
  revalidar();
  return { ok: true, id };
}

export async function eliminarTarea(id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return SIN_SESION;
  const { error } = await ctx.supabase.from("tareas").delete().eq("id", id);
  if (error) return ERROR;
  revalidar();
  return { ok: true, id };
}
