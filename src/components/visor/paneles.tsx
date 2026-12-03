"use client";

import { useState } from "react";
import { Box, ChevronRight, Eye, EyeOff, FileText, Image as ImageIcon, Layers, Map as MapIcon, Scan, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import type { FichaElemento } from "./propiedades";
import type { CategoriaIndice, Indice, NivelIndice, Visibilidad, VistaIndice } from "./motor";

export type PlanoVisor = { id: string; nombre: string; url: string; tipo: "pdf" | "imagen" | "otro" };

const POR_PAGINA = 100;
const cota = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "always" });

/** Contenedor de un panel lateral flotante. */
export function Panel({
  titulo,
  onCerrar,
  className,
  children,
}: {
  titulo: React.ReactNode;
  onCerrar: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "pointer-events-auto flex max-h-full min-h-0 w-72 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg border bg-background/95 shadow-lg backdrop-blur",
        className
      )}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{titulo}</h2>
        <button type="button" onClick={onCerrar} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Cerrar panel">
          <X className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}

function Ojo({ visible, onClick, etiqueta }: { visible: boolean; onClick: () => void; etiqueta: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={`${visible ? "Ocultar" : "Mostrar"} ${etiqueta}`}
      title={visible ? "Ocultar" : "Mostrar"}
    >
      {visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
    </button>
  );
}

function Flecha({ abierta, onClick }: { abierta: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted" aria-label={abierta ? "Contraer" : "Expandir"}>
      <ChevronRight className={cn("size-3.5 transition-transform", abierta && "rotate-90")} />
    </button>
  );
}

// Navegador de elementos ----------------------------------------------------------------------

type PropsElementos = {
  indice: Indice;
  vis: Visibilidad;
  seleccion: Set<number>;
  onCategoria: (clave: string) => void;
  onElementos: (ids: number[]) => void;
  onSeleccionar: (ids: number[]) => void;
};

/** Árbol Categoría → Tipo → Elemento, con ojo para ocultar y clic para seleccionar (como el «Navegador de modelos» de Autodesk). */
export function NavegadorElementos({ indice, vis, seleccion, onCategoria, onElementos, onSeleccionar }: PropsElementos) {
  const [busqueda, setBusqueda] = useState("");
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [paginas, setPaginas] = useState<Record<string, number>>({});
  const alternar = (k: string) =>
    setAbiertas((prev) => {
      const s = new Set(prev);
      if (!s.delete(k)) s.add(k);
      return s;
    });

  const q = busqueda.trim().toLowerCase();
  const resultados = q
    ? indice.categorias.flatMap((c) =>
        c.tipos.flatMap((t) =>
          t.ids.filter((id) => `${indice.nombres.get(id) ?? ""} ${t.nombre} ${c.nombre}`.toLowerCase().includes(q)).map((id) => ({ id, tipo: t.nombre, categoria: c.nombre }))
        )
      )
    : [];

  const visibleElemento = (c: CategoriaIndice, id: number) => !vis.categorias.has(c.clave) && !vis.elementos.has(id);

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 border-b bg-background p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar elementos" className="h-8 pl-7 text-sm" />
        </div>
      </div>

      {q ? (
        <div className="flex flex-col py-1">
          <div className="flex items-center justify-between px-3 py-1 text-xs text-muted-foreground">
            <span>{resultados.length === 1 ? "1 elemento" : `${resultados.length} elementos`}</span>
            {resultados.length > 0 && (
              <button type="button" className="text-primary hover:underline" onClick={() => onSeleccionar(resultados.map((r) => r.id))}>
                Seleccionar todos
              </button>
            )}
          </div>
          {resultados.slice(0, 300).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onSeleccionar([r.id])}
              className={cn("flex flex-col px-3 py-1 text-left hover:bg-muted", seleccion.has(r.id) && "bg-primary/10")}
            >
              <span className="truncate text-sm">{indice.nombres.get(r.id)}</span>
              <span className="truncate text-xs text-muted-foreground">
                {r.categoria} · {r.tipo}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <ul className="py-1 text-sm">
          {indice.categorias.map((c) => {
            const catVisible = !vis.categorias.has(c.clave);
            const abierta = abiertas.has(c.clave);
            return (
              <li key={c.clave}>
                <div className="flex items-center gap-1 px-1.5 py-0.5 hover:bg-muted/60">
                  <Flecha abierta={abierta} onClick={() => alternar(c.clave)} />
                  <Ojo visible={catVisible} onClick={() => onCategoria(c.clave)} etiqueta={c.nombre} />
                  <button
                    type="button"
                    onClick={() => onSeleccionar(c.ids)}
                    className={cn("min-w-0 flex-1 truncate text-left", !catVisible && "text-muted-foreground")}
                    title="Seleccionar todos"
                  >
                    {c.nombre}
                  </button>
                  <span className="pr-1.5 text-xs text-muted-foreground tabular-nums">{c.ids.length}</span>
                </div>
                {abierta && (
                  <ul>
                    {c.tipos.map((t) => {
                      const clave = `${c.clave}/${t.nombre}`;
                      const tipoAbierto = abiertas.has(clave);
                      const tipoVisible = catVisible && t.ids.some((id) => !vis.elementos.has(id));
                      const limite = (paginas[clave] ?? 1) * POR_PAGINA;
                      return (
                        <li key={clave}>
                          <div className="flex items-center gap-1 py-0.5 pr-1.5 pl-5 hover:bg-muted/60">
                            <Flecha abierta={tipoAbierto} onClick={() => alternar(clave)} />
                            <Ojo visible={tipoVisible} onClick={() => onElementos(t.ids)} etiqueta={t.nombre} />
                            <button
                              type="button"
                              onClick={() => onSeleccionar(t.ids)}
                              className={cn("min-w-0 flex-1 truncate text-left", !tipoVisible && "text-muted-foreground")}
                              title={t.nombre}
                            >
                              {t.nombre}
                            </button>
                            <span className="text-xs text-muted-foreground tabular-nums">{t.ids.length}</span>
                          </div>
                          {tipoAbierto && (
                            <ul>
                              {t.ids.slice(0, limite).map((id) => {
                                const visible = visibleElemento(c, id);
                                return (
                                  <li key={id} className={cn("flex items-center gap-1 py-0.5 pr-1.5 pl-12 hover:bg-muted/60", seleccion.has(id) && "bg-primary/10")}>
                                    <Ojo visible={visible} onClick={() => onElementos([id])} etiqueta={indice.nombres.get(id) ?? ""} />
                                    <button
                                      type="button"
                                      onClick={() => onSeleccionar([id])}
                                      className={cn("min-w-0 flex-1 truncate text-left text-xs", !visible && "text-muted-foreground")}
                                      title={indice.nombres.get(id)}
                                    >
                                      {indice.nombres.get(id)}
                                    </button>
                                  </li>
                                );
                              })}
                              {t.ids.length > limite && (
                                <li className="py-1 pl-12">
                                  <button
                                    type="button"
                                    className="text-xs text-primary hover:underline"
                                    onClick={() => setPaginas((p) => ({ ...p, [clave]: (p[clave] ?? 1) + 1 }))}
                                  >
                                    Mostrar más ({t.ids.length - limite})
                                  </button>
                                </li>
                              )}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Niveles -----------------------------------------------------------------------------------

type PropsNiveles = {
  niveles: NivelIndice[];
  vis: Visibilidad;
  vistas: VistaIndice[];
  onNivel: (id: number) => void;
  onSoloNivel: (id: number) => void;
  onSeleccionar: (ids: number[]) => void;
  onVista: (id: string) => void;
};

export function PanelNiveles({ niveles, vis, vistas, onNivel, onSoloNivel, onSeleccionar, onVista }: PropsNiveles) {
  if (!niveles.length) return <p className="p-3 text-sm text-muted-foreground">El modelo no tiene niveles (IfcBuildingStorey).</p>;
  const plantas = vistas.filter((v) => v.tipo === "planta");
  return (
    <ul className="py-1 text-sm">
      {[...niveles].reverse().map((n) => {
        const visible = !vis.niveles.has(n.id);
        const solo = !visible ? false : niveles.every((o) => o.id === n.id || vis.niveles.has(o.id));
        const planta = plantas[niveles.indexOf(n)];
        return (
          <li key={n.id} className="group flex items-center gap-1 px-1.5 py-1 hover:bg-muted/60">
            <Ojo visible={visible} onClick={() => onNivel(n.id)} etiqueta={n.nombre} />
            <button
              type="button"
              onClick={() => onSeleccionar(n.ids)}
              className={cn("min-w-0 flex-1 text-left", !visible && "text-muted-foreground")}
              title="Seleccionar los elementos del nivel"
            >
              <span className="block truncate">{n.nombre}</span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {cota.format(n.elevacion)} m · {n.ids.length} elementos
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSoloNivel(n.id)}
              className={cn("shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground", solo && "text-primary")}
              title={solo ? "Ver todos los niveles" : "Ver solo este nivel"}
              aria-label={solo ? "Ver todos los niveles" : `Ver solo ${n.nombre}`}
            >
              <Layers className="size-3.5" />
            </button>
            {planta && (
              <button
                type="button"
                onClick={() => onVista(planta.id)}
                className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Abrir la planta"
                aria-label={`Abrir la planta de ${n.nombre}`}
              >
                <MapIcon className="size-3.5" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Vistas y planos ------------------------------------------------------------------------------

type PropsVistas = {
  vistas: VistaIndice[];
  abierta: string | null;
  planos: PlanoVisor[];
  onVista: (id: string | null) => void;
  onPlano: (p: PlanoVisor) => void;
};

const GRUPOS_VISTAS: [VistaIndice["tipo"], string][] = [
  ["planta", "Plantas"],
  ["alzado", "Alzados"],
  ["corte", "Cortes"],
];

export function PanelVistas({ vistas, abierta, planos, onVista, onPlano }: PropsVistas) {
  const fila = (activa: boolean) =>
    cn("flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted", activa && "bg-primary/10 font-medium text-primary");
  return (
    <div className="flex flex-col py-1">
      <button type="button" className={fila(abierta === null)} onClick={() => onVista(null)}>
        <Box className="size-4 shrink-0 text-muted-foreground" />
        Vista 3D
      </button>
      {GRUPOS_VISTAS.map(([tipo, titulo]) => {
        const lista = vistas.filter((v) => v.tipo === tipo);
        if (!lista.length) return null;
        return (
          <div key={tipo} className="mt-1">
            <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{titulo}</p>
            {lista.map((v) => (
              <button key={v.id} type="button" className={fila(abierta === v.id)} onClick={() => onVista(v.id)}>
                {tipo === "planta" ? <MapIcon className="size-4 shrink-0 text-muted-foreground" /> : <Scan className="size-4 shrink-0 text-muted-foreground" />}
                <span className="truncate">{v.nombre}</span>
              </button>
            ))}
          </div>
        );
      })}
      {planos.length > 0 && (
        <div className="mt-1">
          <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">Planos del proyecto</p>
          {planos.map((p) => (
            <button key={p.id} type="button" className={fila(false)} onClick={() => onPlano(p)}>
              {p.tipo === "pdf" ? <FileText className="size-4 shrink-0 text-muted-foreground" /> : <ImageIcon className="size-4 shrink-0 text-muted-foreground" />}
              <span className="truncate">{p.nombre}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Propiedades -------------------------------------------------------------------------------

export function PanelPropiedades({
  ficha,
  cargando,
  seleccion,
  indice,
}: {
  ficha: FichaElemento | null;
  cargando: boolean;
  seleccion: number[];
  indice: Indice;
}) {
  if (seleccion.length === 0) {
    return <p className="p-3 text-sm text-muted-foreground">Tocá un elemento del modelo para ver sus propiedades.</p>;
  }
  if (seleccion.length > 1) {
    const sel = new Set(seleccion);
    const porCategoria = indice.categorias
      .map((c) => ({ nombre: c.nombre, n: c.ids.filter((id) => sel.has(id)).length }))
      .filter((c) => c.n > 0);
    return (
      <div className="p-3 text-sm">
        <p className="font-medium">{seleccion.length} elementos seleccionados</p>
        <ul className="mt-2 flex flex-col gap-1">
          {porCategoria.map((c) => (
            <li key={c.nombre} className="flex justify-between gap-2">
              <span className="text-muted-foreground">{c.nombre}</span>
              <span className="tabular-nums">{c.n}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (cargando || !ficha) return <p className="p-3 text-sm text-muted-foreground">Cargando propiedades…</p>;
  return (
    <div className="flex flex-col">
      <div className="border-b px-3 py-2">
        <p className="text-sm font-medium break-words">{ficha.titulo}</p>
        <p className="text-xs text-muted-foreground">{ficha.clase}</p>
      </div>
      {ficha.secciones.map((s, i) => (
        <details key={`${s.titulo}-${i}`} open={i < 2} className="border-b last:border-b-0">
          <summary className="cursor-pointer px-3 py-1.5 text-xs font-medium select-none hover:bg-muted/60">{s.titulo}</summary>
          <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-2 gap-y-1 px-3 pb-2 text-xs">
            {s.filas.map((f, j) => (
              <div key={`${f.nombre}-${j}`} className="contents">
                <dt className="truncate text-muted-foreground" title={f.nombre}>
                  {f.nombre}
                </dt>
                <dd className="break-words">{f.valor}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </div>
  );
}
