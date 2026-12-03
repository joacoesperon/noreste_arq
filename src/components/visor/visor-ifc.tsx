"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Axis3d,
  Box,
  Camera,
  ExternalLink,
  Expand,
  Eye,
  EyeOff,
  Focus,
  Footprints,
  Fullscreen,
  Ghost,
  Info,
  Layers,
  ListTree,
  Loader2,
  Map as MapIcon,
  Maximize,
  Minimize,
  MousePointer2,
  Rotate3d,
  Ruler,
  Scissors,
  SquareDashed,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { OCULTAS_AL_INICIO } from "./categorias";
import type { FichaElemento } from "./propiedades";
import type { Herramienta, Indice, MotorVisor, Navegacion, Proyeccion, Visibilidad, VistaCamara } from "./motor";
import { NavegadorElementos, Panel, PanelNiveles, PanelPropiedades, PanelVistas, type PlanoVisor } from "./paneles";

export type { PlanoVisor };

type PanelIzq = "elementos" | "niveles" | "vistas";
type Menu = "camara" | "medir" | "corte" | "descomponer";

const VISTAS_CAMARA: [VistaCamara, string][] = [
  ["iso", "Isométrica"],
  ["arriba", "Superior"],
  ["frente", "Frente"],
  ["atras", "Posterior"],
  ["izquierda", "Izquierda"],
  ["derecha", "Derecha"],
];

function visibilidadInicial(indice: Indice | null): Visibilidad {
  return {
    categorias: new Set(indice?.categorias.filter((c) => OCULTAS_AL_INICIO.has(c.clave)).map((c) => c.clave) ?? []),
    niveles: new Set(),
    elementos: new Set(),
    aislados: null,
  };
}

/**
 * Visor de modelos IFC (That Open Engine, open source), con herramientas al estilo de
 * Autodesk Viewer: navegador de elementos por categoría y tipo, niveles, plantas/alzados/cortes
 * generados del IFC, propiedades, selección con el resto en transparencia, cortes y caja de
 * sección, mediciones, primera persona y descomponer por niveles.
 * El worker y el WASM se sirven desde /visor (ver scripts/copiar-visor.mjs).
 */
export function VisorIfc({ url, nombre, planos = [] }: { url: string; nombre: string; planos?: PlanoVisor[] }) {
  const raiz = useRef<HTMLDivElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const motorRef = useRef<MotorVisor | null>(null);
  const [progreso, setProgreso] = useState<number | null>(0);
  const [error, setError] = useState<string | null>(null);
  const [indice, setIndice] = useState<Indice | null>(null);

  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [ficha, setFicha] = useState<FichaElemento | null>(null);
  const [vis, setVis] = useState<Visibilidad>(() => visibilidadInicial(null));
  const [fantasma, setFantasma] = useState(true);

  const [panelIzq, setPanelIzq] = useState<PanelIzq | null>(null);
  const [panelProps, setPanelProps] = useState(false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [herramienta, setHerramienta] = useState<Herramienta>("seleccionar");
  const [navegacion, setNavegacion] = useState<Navegacion>("orbitar");
  const [proyeccion, setProyeccion] = useState<Proyeccion>("Perspective");
  const [cajaSeccion, setCajaSeccion] = useState(false);
  const [hayCortes, setHayCortes] = useState(false);
  const [descomposicion, setDescomposicion] = useState(0);
  const [vista, setVista] = useState<string | null>(null);
  const [plano, setPlano] = useState<PlanoVisor | null>(null);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);

  // Motor: se crea al montar y se libera al desmontar o cambiar de archivo.
  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    let cancelado = false;
    let motor: MotorVisor | null = null;

    (async () => {
      try {
        // Carga diferida: three y That Open solo se bajan cuando se abre el visor.
        const { MotorVisor } = await import("./motor");
        if (cancelado) return;
        motor = new MotorVisor(el, {
          onSeleccion: (ids) => {
            if (cancelado) return;
            setSeleccion(ids);
            if (ids.length) setPanelProps(true);
          },
          onNavegacion: (modo) => !cancelado && setNavegacion(modo),
          onVista: (id) => !cancelado && setVista(id),
        });
        await motor.iniciar();
        if (cancelado) return;

        const res = await fetch(url);
        if (!res.ok) throw new Error("No se pudo descargar el modelo.");
        const buffer = new Uint8Array(await res.arrayBuffer());
        if (cancelado) return;

        const idx = await motor.cargar(buffer, nombre, (p) => !cancelado && setProgreso(p));
        if (cancelado) return;
        motorRef.current = motor;
        setIndice(idx);
        setVis(visibilidadInicial(idx));
        setProgreso(null);
      } catch (e) {
        console.error("Visor IFC:", e);
        if (!cancelado) setError("No se pudo abrir el modelo. Verificá que sea un archivo IFC válido.");
      }
    })();

    return () => {
      cancelado = true;
      motorRef.current = null;
      motor?.dispose();
    };
  }, [url, nombre]);

  // Visibilidad → motor.
  useEffect(() => {
    void motorRef.current?.setVisibilidad(vis);
  }, [vis]);

  // Propiedades del elemento seleccionado.
  const unico = seleccion.length === 1 ? seleccion[0] : null;
  const [fichaDe, setFichaDe] = useState<number | null>(null);
  useEffect(() => {
    if (unico === null) return;
    let vigente = true;
    void motorRef.current?.ficha(unico).then((f) => {
      if (!vigente) return;
      setFicha(f);
      setFichaDe(unico);
    });
    return () => {
      vigente = false;
    };
  }, [unico]);

  // Pantalla completa.
  useEffect(() => {
    const cambio = () => setPantallaCompleta(document.fullscreenElement === raiz.current);
    document.addEventListener("fullscreenchange", cambio);
    return () => document.removeEventListener("fullscreenchange", cambio);
  }, []);

  const motor = () => motorRef.current;
  const listo = progreso === null && !error && indice !== null;
  const selSet = new Set(seleccion);

  // Acciones ------------------------------------------------------------------------------

  const seleccionar = (ids: number[]) => void motor()?.seleccionar(ids);

  const elegirHerramienta = (h: Herramienta) => {
    const nueva = herramienta === h ? "seleccionar" : h;
    motor()?.setHerramienta(nueva);
    setHerramienta(nueva);
    setMenu(null);
  };

  const alternarSet = <T,>(s: Set<T>, valores: T[]) => {
    const n = new Set(s);
    const todos = valores.every((v) => n.has(v));
    for (const v of valores) {
      if (todos) n.delete(v);
      else n.add(v);
    }
    return n;
  };

  const alternarCategoria = (clave: string) => setVis((v) => ({ ...v, categorias: alternarSet(v.categorias, [clave]) }));
  const alternarElementos = (ids: number[]) => setVis((v) => ({ ...v, elementos: alternarSet(v.elementos, ids) }));
  const alternarNivel = (id: number) => setVis((v) => ({ ...v, niveles: alternarSet(v.niveles, [id]) }));
  const soloNivel = (id: number) =>
    setVis((v) => {
      const otros = (indice?.niveles ?? []).filter((n) => n.id !== id).map((n) => n.id);
      const yaSolo = !v.niveles.has(id) && otros.every((o) => v.niveles.has(o));
      return { ...v, niveles: yaSolo ? new Set() : new Set(otros) };
    });

  const aislar = () => {
    if (!seleccion.length) return;
    setVis((v) => ({ ...v, aislados: new Set(seleccion) }));
  };
  const ocultarSeleccion = () => {
    if (!seleccion.length) return;
    setVis((v) => ({ ...v, elementos: new Set([...v.elementos, ...seleccion]) }));
    void motor()?.seleccionar([]);
  };
  const mostrarTodo = () => setVis(visibilidadInicial(indice));
  const hayOcultos =
    vis.aislados !== null || vis.elementos.size > 0 || vis.niveles.size > 0 || [...vis.categorias].some((c) => !OCULTAS_AL_INICIO.has(c));

  const alternarCaja = async (ids?: number[]) => {
    const m = motor();
    if (!m) return;
    const activa = ids?.length ? true : !cajaSeccion;
    await m.cajaSeccion(activa, ids);
    setCajaSeccion(activa);
    setHayCortes(m.hayCortes);
    setMenu(null);
  };

  const abrirVista = async (id: string | null) => {
    const m = motor();
    if (!m) return;
    setDescomposicion(0);
    setPlano(null);
    await m.abrirVista(id);
    setProyeccion(m.proyeccion);
  };

  const cambiarDescomposicion = (valor: number) => {
    setDescomposicion(valor);
    void motor()?.setDescomposicion(valor / 100);
  };

  const alternarPantallaCompleta = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void raiz.current?.requestFullscreen?.();
  };

  const ayuda = vista
    ? "Vista 2D · arrastrá para desplazar · rueda para acercar"
    : herramienta === "distancia"
      ? "Medir distancia: clic en el primer punto y clic en el segundo · Supr borra la medida bajo el cursor · Esc cancela"
      : herramienta === "area"
        ? "Medir área: clic en cada vértice · clic derecho o Enter para cerrar · Esc cancela"
        : herramienta === "corte"
          ? "Doble clic sobre una cara para crear un plano de corte · arrastrá la flecha para moverlo · Supr borra el plano bajo el cursor"
          : navegacion === "caminar"
            ? "Primera persona: W A S D o flechas para caminar · Q/E bajar y subir · Shift corre · arrastrá para mirar · doble clic en el piso para ir ahí"
            : "Clic para seleccionar (Shift suma) · arrastrá para girar · clic derecho para desplazar · rueda para acercar";

  // UI ------------------------------------------------------------------------------------

  const boton = (activo: boolean) =>
    cn(
      "flex size-9 shrink-0 items-center justify-center rounded-md text-foreground/80 transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4.5",
      activo && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
    );
  const separador = <span className="mx-0.5 h-6 w-px shrink-0 bg-border" />;
  const itemMenu = (activo = false) =>
    cn("flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted", activo && "font-medium text-primary");

  return (
    <div ref={raiz} className="relative h-full min-h-[400px] w-full overflow-hidden rounded-lg border bg-muted/30">
      <div ref={contenedor} tabIndex={-1} className="absolute inset-0 outline-none" />

      {progreso !== null && !error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/80">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Cargando modelo…</p>
          <Progress value={Math.round(progreso * 100)} className="w-48" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/90 p-6 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {listo && indice && (
        <>
          {/* Paneles laterales */}
          <div className="pointer-events-none absolute top-3 bottom-16 left-3 flex">
            {panelIzq === "elementos" && (
              <Panel titulo="Navegador de elementos" onCerrar={() => setPanelIzq(null)}>
                <NavegadorElementos
                  indice={indice}
                  vis={vis}
                  seleccion={selSet}
                  onCategoria={alternarCategoria}
                  onElementos={alternarElementos}
                  onSeleccionar={seleccionar}
                />
              </Panel>
            )}
            {panelIzq === "niveles" && (
              <Panel titulo="Niveles" onCerrar={() => setPanelIzq(null)}>
                <PanelNiveles
                  niveles={indice.niveles}
                  vis={vis}
                  vistas={indice.vistas}
                  onNivel={alternarNivel}
                  onSoloNivel={soloNivel}
                  onSeleccionar={seleccionar}
                  onVista={(id) => void abrirVista(id)}
                />
              </Panel>
            )}
            {panelIzq === "vistas" && (
              <Panel titulo="Vistas y planos" onCerrar={() => setPanelIzq(null)}>
                <PanelVistas vistas={indice.vistas} abierta={vista} planos={planos} onVista={(id) => void abrirVista(id)} onPlano={setPlano} />
              </Panel>
            )}
          </div>

          {panelProps && (
            <div className="pointer-events-none absolute top-3 right-3 bottom-16 flex">
              <Panel titulo="Propiedades" onCerrar={() => setPanelProps(false)} className="w-80">
                <PanelPropiedades ficha={fichaDe === unico ? ficha : null} cargando={fichaDe !== unico} seleccion={seleccion} indice={indice} />
              </Panel>
            </div>
          )}

          {/* Barra de la selección */}
          {seleccion.length > 0 && (
            <div className="absolute top-3 left-1/2 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border bg-background/95 p-1 text-sm shadow-md backdrop-blur">
              <span className="px-2 whitespace-nowrap">{seleccion.length === 1 ? "1 elemento" : `${seleccion.length} elementos`}</span>
              <Button size="sm" variant="ghost" onClick={aislar}>
                <Focus />
                Aislar
              </Button>
              <Button size="sm" variant="ghost" onClick={ocultarSeleccion}>
                <EyeOff />
                Ocultar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void motor()?.encuadrar(seleccion)}>
                <Maximize />
                Encuadrar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void alternarCaja(seleccion)} disabled={!!vista}>
                <SquareDashed />
                Caja de sección
              </Button>
              <Button size="icon-sm" variant="ghost" onClick={() => void motor()?.seleccionar([])} aria-label="Quitar la selección">
                <X />
              </Button>
            </div>
          )}

          {/* Vista 2D abierta */}
          {vista && (
            <div className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-background/95 py-1 pr-1 pl-3 text-sm shadow-md backdrop-blur">
              <MapIcon className="size-4 text-muted-foreground" />
              <span className="font-medium whitespace-nowrap">{vista}</span>
              <Button size="sm" variant="secondary" onClick={() => void abrirVista(null)}>
                <Box />
                Volver al 3D
              </Button>
            </div>
          )}

          {/* Plano del proyecto (PDF o imagen) sobre el visor */}
          {plano && (
            <div className="absolute inset-0 z-20 flex flex-col bg-background">
              <div className="flex items-center gap-1 border-b p-2">
                <Button variant="ghost" size="sm" onClick={() => setPlano(null)}>
                  <ArrowLeft />
                  Modelo
                </Button>
                <span className="min-w-0 flex-1 truncate text-sm">{plano.nombre}</span>
                <Button variant="ghost" size="icon-sm" asChild>
                  <a href={plano.url} target="_blank" rel="noreferrer" aria-label="Abrir en otra pestaña">
                    <ExternalLink />
                  </a>
                </Button>
              </div>
              {plano.tipo === "pdf" ? (
                <iframe src={plano.url} title={plano.nombre} className="min-h-0 w-full flex-1" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- link firmado de Storage, sin optimizar
                <img src={plano.url} alt={plano.nombre} className="min-h-0 w-full flex-1 object-contain" />
              )}
            </div>
          )}

          <p className="pointer-events-none absolute right-3 bottom-16 left-3 hidden text-center text-xs text-muted-foreground drop-shadow-sm md:block">
            {ayuda}
          </p>

          {/* Menús de la barra (dentro del visor, para que se vean en pantalla completa) */}
          {menu && (
            <>
              <button type="button" className="absolute inset-0 z-10 cursor-default" aria-label="Cerrar menú" onClick={() => setMenu(null)} />
              <div className="absolute bottom-16 left-1/2 z-10 w-60 -translate-x-1/2 rounded-lg border bg-background p-1 shadow-lg">
                {menu === "camara" && (
                  <>
                    {VISTAS_CAMARA.map(([v, etiqueta]) => (
                      <button
                        key={v}
                        type="button"
                        className={itemMenu()}
                        onClick={() => {
                          void motor()?.vistaCamara(v);
                          setMenu(null);
                        }}
                      >
                        <Camera className="size-4 text-muted-foreground" />
                        {etiqueta}
                      </button>
                    ))}
                    <div className="my-1 h-px bg-border" />
                    {(["Perspective", "Orthographic"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        disabled={navegacion === "caminar" && p === "Orthographic"}
                        className={cn(itemMenu(proyeccion === p), "disabled:opacity-40")}
                        onClick={async () => {
                          await motor()?.setProyeccion(p);
                          setProyeccion(motor()?.proyeccion ?? p);
                          setMenu(null);
                        }}
                      >
                        <Axis3d className="size-4 text-muted-foreground" />
                        {p === "Perspective" ? "Perspectiva" : "Ortogonal"}
                      </button>
                    ))}
                  </>
                )}
                {menu === "medir" && (
                  <>
                    <button type="button" className={itemMenu(herramienta === "distancia")} onClick={() => elegirHerramienta("distancia")}>
                      <Ruler className="size-4 text-muted-foreground" />
                      Distancia
                    </button>
                    <button type="button" className={itemMenu(herramienta === "area")} onClick={() => elegirHerramienta("area")}>
                      <SquareDashed className="size-4 text-muted-foreground" />
                      Área
                    </button>
                    <div className="my-1 h-px bg-border" />
                    <button
                      type="button"
                      className={itemMenu()}
                      onClick={() => {
                        motor()?.borrarMediciones();
                        setMenu(null);
                      }}
                    >
                      <X className="size-4 text-muted-foreground" />
                      Borrar las mediciones
                    </button>
                  </>
                )}
                {menu === "corte" && (
                  <>
                    <button type="button" className={itemMenu(herramienta === "corte")} onClick={() => elegirHerramienta("corte")}>
                      <MousePointer2 className="size-4 text-muted-foreground" />
                      Plano de corte (doble clic en una cara)
                    </button>
                    {(
                      [
                        ["y", "Corte horizontal"],
                        ["x", "Corte vertical X"],
                        ["z", "Corte vertical Z"],
                      ] as const
                    ).map(([eje, etiqueta]) => (
                      <button
                        key={eje}
                        type="button"
                        className={itemMenu()}
                        onClick={async () => {
                          const m = motor();
                          setMenu(null);
                          await m?.cortePorEje(eje);
                          setHayCortes(!!m?.hayCortes);
                        }}
                      >
                        <Scissors className="size-4 text-muted-foreground" />
                        {etiqueta}
                      </button>
                    ))}
                    <button type="button" className={itemMenu(cajaSeccion)} onClick={() => void alternarCaja()}>
                      <SquareDashed className="size-4 text-muted-foreground" />
                      {cajaSeccion ? "Quitar la caja de sección" : "Caja de sección"}
                    </button>
                    <div className="my-1 h-px bg-border" />
                    <button
                      type="button"
                      className={itemMenu()}
                      onClick={() => {
                        motor()?.quitarCortes();
                        setCajaSeccion(false);
                        setHayCortes(false);
                        if (herramienta === "corte") elegirHerramienta("corte");
                        setMenu(null);
                      }}
                    >
                      <X className="size-4 text-muted-foreground" />
                      Quitar todos los cortes
                    </button>
                  </>
                )}
                {menu === "descomponer" && (
                  <div className="flex flex-col gap-3 p-2">
                    <p className="text-sm font-medium">Descomponer por niveles</p>
                    {indice.niveles.length < 2 ? (
                      <p className="text-xs text-muted-foreground">El modelo tiene un solo nivel.</p>
                    ) : (
                      <>
                        <Slider value={[descomposicion]} min={0} max={100} step={1} onValueChange={([v]) => cambiarDescomposicion(v ?? 0)} />
                        <p className="text-xs text-muted-foreground">Separa los niveles en altura para ver cada planta.</p>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Barra de herramientas */}
          <div className="absolute bottom-3 left-1/2 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-lg border bg-background/95 p-1 shadow-md backdrop-blur">
            <button
              type="button"
              className={boton(navegacion === "orbitar" && !vista)}
              title="Orbitar"
              disabled={!!vista}
              onClick={() => void motor()?.setNavegacion("orbitar")}
            >
              <Rotate3d />
            </button>
            <button
              type="button"
              className={boton(navegacion === "caminar")}
              title="Primera persona (caminar)"
              disabled={!!vista}
              onClick={async () => {
                const m = motor();
                if (!m) return;
                await m.setNavegacion(navegacion === "caminar" ? "orbitar" : "caminar");
                setProyeccion(m.proyeccion);
                contenedor.current?.focus();
              }}
            >
              <Footprints />
            </button>
            <button type="button" className={boton(false)} title="Encuadrar todo" onClick={() => void motor()?.encuadrar()}>
              <Maximize />
            </button>
            <button type="button" className={boton(menu === "camara")} title="Vistas de cámara" disabled={!!vista} onClick={() => setMenu(menu === "camara" ? null : "camara")}>
              <Camera />
            </button>
            {separador}
            <button
              type="button"
              className={boton(herramienta === "distancia" || herramienta === "area" || menu === "medir")}
              title="Medir"
              onClick={() => setMenu(menu === "medir" ? null : "medir")}
            >
              <Ruler />
            </button>
            <button
              type="button"
              className={boton(herramienta === "corte" || hayCortes || cajaSeccion || menu === "corte")}
              title="Cortes y caja de sección"
              disabled={!!vista}
              onClick={() => setMenu(menu === "corte" ? null : "corte")}
            >
              <Scissors />
            </button>
            <button
              type="button"
              className={boton(descomposicion > 0 || menu === "descomponer")}
              title="Descomponer"
              disabled={!!vista}
              onClick={() => setMenu(menu === "descomponer" ? null : "descomponer")}
            >
              <Expand />
            </button>
            {separador}
            <button
              type="button"
              className={boton(panelIzq === "elementos")}
              title="Navegador de elementos"
              onClick={() => setPanelIzq(panelIzq === "elementos" ? null : "elementos")}
            >
              <ListTree />
            </button>
            <button type="button" className={boton(panelIzq === "niveles")} title="Niveles" onClick={() => setPanelIzq(panelIzq === "niveles" ? null : "niveles")}>
              <Layers />
            </button>
            <button
              type="button"
              className={boton(panelIzq === "vistas" || !!vista)}
              title="Vistas y planos"
              onClick={() => setPanelIzq(panelIzq === "vistas" ? null : "vistas")}
            >
              <MapIcon />
            </button>
            <button type="button" className={boton(panelProps)} title="Propiedades" onClick={() => setPanelProps(!panelProps)}>
              <Info />
            </button>
            {separador}
            <button
              type="button"
              className={boton(fantasma)}
              title={fantasma ? "Selección: el resto en transparencia" : "Selección: resaltar en azul"}
              onClick={() => {
                void motor()?.setFantasma(!fantasma);
                setFantasma(!fantasma);
              }}
            >
              <Ghost />
            </button>
            <button type="button" className={boton(false)} title="Mostrar todo" disabled={!hayOcultos} onClick={mostrarTodo}>
              <Eye />
            </button>
            <button type="button" className={boton(pantallaCompleta)} title="Pantalla completa" onClick={alternarPantallaCompleta}>
              {pantallaCompleta ? <Minimize /> : <Fullscreen />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
