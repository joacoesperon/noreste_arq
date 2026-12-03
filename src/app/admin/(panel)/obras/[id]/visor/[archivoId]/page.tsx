import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { BUCKET_ARCHIVOS } from "@/lib/archivos/constants";
import { Button } from "@/components/ui/button";
import { VisorIfc, type PlanoVisor } from "@/components/visor/visor-ifc";
import { CompartirVisor } from "./compartir-visor";

type Props = { params: Promise<{ id: string; archivoId: string }> };

export const metadata: Metadata = { title: "Visor 3D" };

/** PDF e imágenes de la categoría «Planos» de la obra, para abrirlos desde el visor. */
async function planosDeLaObra(supabase: Awaited<ReturnType<typeof createClient>>, obraId: string): Promise<PlanoVisor[]> {
  const { data } = await supabase
    .from("archivos")
    .select("id, nombre, mime, storage_path")
    .eq("obra_id", obraId)
    .eq("categoria", "Planos")
    .order("nombre");
  const conTipo = (data ?? []).flatMap((a) => {
    const tipo =
      a.mime === "application/pdf" || /\.pdf$/i.test(a.nombre)
        ? ("pdf" as const)
        : a.mime?.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(a.nombre)
          ? ("imagen" as const)
          : null;
    return tipo ? [{ ...a, tipo }] : [];
  });
  if (!conTipo.length) return [];
  const { data: firmados } = await supabase.storage.from(BUCKET_ARCHIVOS).createSignedUrls(
    conTipo.map((a) => a.storage_path),
    60 * 60
  );
  return conTipo.flatMap((a, i) => {
    const url = firmados?.[i]?.signedUrl;
    return url ? [{ id: a.id, nombre: a.nombre, url, tipo: a.tipo }] : [];
  });
}

export default async function VisorPanelPage({ params }: Props) {
  const { id, archivoId } = await params;
  const supabase = await createClient();

  const { data: archivo } = await supabase
    .from("archivos")
    .select("id, nombre, storage_path, obra_id, obra:obras(titulo)")
    .eq("id", archivoId)
    .eq("obra_id", id)
    .maybeSingle();
  if (!archivo) notFound();

  const [{ data: firmado }, { data: links }, planos] = await Promise.all([
    supabase.storage.from(BUCKET_ARCHIVOS).createSignedUrl(archivo.storage_path, 60 * 60),
    supabase
      .from("visor_links")
      .select("id, token, expires_at")
      .eq("archivo_id", archivoId)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order("created_at", { ascending: false }),
    planosDeLaObra(supabase, id),
  ]);
  if (!firmado) notFound();

  return (
    <div className="flex h-svh flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon-sm" asChild>
            <Link href={`/admin/obras/${id}?tab=archivos`} aria-label="Volver a la obra">
              <ArrowLeft />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate font-semibold">{archivo.nombre}</h1>
            <p className="truncate text-xs text-muted-foreground">{archivo.obra?.titulo}</p>
          </div>
        </div>
        <CompartirVisor archivoId={archivo.id} links={links ?? []} />
      </div>
      <div className="min-h-0 flex-1">
        <VisorIfc url={firmado.signedUrl} nombre={archivo.nombre} planos={planos} />
      </div>
    </div>
  );
}
