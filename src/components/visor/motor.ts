import * as THREE from "three";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import * as FRAGS from "@thatopen/fragments";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { categoriaDe, OCULTAS_AL_INICIO } from "./categorias";
import { fichaDeElemento, leerUnidades, type FichaElemento, type Unidades } from "./propiedades";

// Motor del visor IFC: todo lo que toca That Open Engine (escena, cámara, modelo, cortes,
// mediciones, vistas). La UI (visor-ifc.tsx) lo carga con import() y le habla por métodos.
// El visor abre un solo IFC por vez: los ids de los elementos son los localId de ese modelo.

export type CategoriaIndice = {
  clave: string;
  nombre: string;
  orden: number;
  ids: number[];
  tipos: { nombre: string; ids: number[] }[];
};
export type NivelIndice = { id: number; nombre: string; elevacion: number; ids: number[] };
export type VistaIndice = { id: string; nombre: string; tipo: "planta" | "alzado" | "corte" };
export type Indice = {
  categorias: CategoriaIndice[];
  niveles: NivelIndice[];
  vistas: VistaIndice[];
  /** Nombre visible de cada elemento con geometría. */
  nombres: Map<number, string>;
};

export type Herramienta = "seleccionar" | "distancia" | "area" | "corte";
export type Navegacion = "orbitar" | "caminar";
export type VistaCamara = "iso" | "arriba" | "frente" | "atras" | "izquierda" | "derecha";
export type Proyeccion = "Perspective" | "Orthographic";

export type Visibilidad = {
  categorias: Set<string>;
  niveles: Set<number>;
  elementos: Set<number>;
  /** Si no es null, solo se ven estos elementos. */
  aislados: Set<number> | null;
};

export type Eventos = {
  onSeleccion: (ids: number[]) => void;
  onNavegacion: (modo: Navegacion) => void;
  onVista: (id: string | null) => void;
};

/**
 * Elementos no seleccionados cuando hay selección («modo fantasma» de Autodesk). Se dibujan con
 * una copia del modelo vestida con este material: en fragments 3.4 un resaltado transparente no
 * deja ver a través (el tramo se dibuja también con el material original, opaco).
 */
const MATERIAL_FANTASMA = new THREE.MeshLambertMaterial({
  color: "#9aa5b1",
  transparent: true,
  opacity: 0.12,
  depthWrite: false,
});
/** Selección cuando el resto no se transparenta. */
const SELECCION: FRAGS.MaterialDefinition = {
  color: new THREE.Color("#2f7de1"),
  opacity: 1,
  transparent: false,
  renderedFaces: FRAGS.RenderedFaces.TWO,
};

/** Altura del corte de las plantas sobre el nivel, y profundidad hasta donde se ve. */
const CORTE_PLANTA = 1.2;
const PROFUNDIDAD_PLANTA = 1.6;
/** Altura de los ojos en primera persona. */
const ALTURA_OJOS = 1.6;
/** Velocidad al caminar (m/s); con Shift, ×3. */
const VELOCIDAD = 1.6;
/** Relleno (poché) y contorno de lo que corta un plano: plantas, cortes y caja de sección. */
const ESTILO_CORTE = "corte";
/** Solo se rellena lo visible: los elementos del grupo «visor/visibles» del Classifier. */
const ITEMS_CORTE = { visibles: { style: ESTILO_CORTE, data: { visor: ["visibles"] } } };
const ESPACIALES = /^IFC(PROJECT|SITE|BUILDING|BUILDINGSTOREY|SPACE|FACILITY|FACILITYPART|BRIDGE|ROAD|RAILWAY)$/;

const decimales = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Mundo = OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.RendererWith2D>;

export class MotorVisor {
  private components = new OBC.Components();
  private world!: Mundo;
  private fragments!: OBC.FragmentsManager;
  private clipper!: OBC.Clipper;
  private views!: OBC.Views;
  private clipStyler!: OBF.ClipStyler;
  private distancia!: OBF.LengthMeasurement;
  private area!: OBF.AreaMeasurement;
  private modelo: FRAGS.FragmentsModel | null = null;
  private unidades: Unidades = {};

  private idsGeom: number[] = [];
  private categoriaDeId = new Map<number, string>();
  private nivelDeId = new Map<number, number>();
  private indice: Indice | null = null;

  private seleccion = new Set<number>();
  private fantasma = true;
  private visibilidad: Visibilidad = { categorias: new Set(), niveles: new Set(), elementos: new Set(), aislados: null };
  private herramienta: Herramienta = "seleccionar";
  private navegacion: Navegacion = "orbitar";
  private vistaAbierta: string | null = null;
  private planosCaja: string[] = [];

  /** Copias del modelo, una por nivel, para «descomponer». */
  private copias: { modelo: FRAGS.FragmentsModel; nivel: number }[] = [];
  private preparandoCopias: Promise<void> | null = null;
  /** Copia del modelo que muestra en transparencia lo no seleccionado. */
  private fantasmaModelo: FRAGS.FragmentsModel | null = null;
  private preparandoFantasma: Promise<void> | null = null;
  private descomposicion = 0;

  private teclas = new Set<string>();
  private raf = 0;
  private ultimoPaso = 0;
  private abajo: { x: number; y: number; boton: number } | null = null;
  private quitarEventos: (() => void) | null = null;

  constructor(
    private contenedor: HTMLDivElement,
    private eventos: Eventos
  ) {}

  async iniciar() {
    const { components, contenedor } = this;
    const world = components.get(OBC.Worlds).create<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBF.RendererWith2D>();
    this.world = world;
    world.scene = new OBC.SimpleScene(components);
    world.scene.setup();
    world.scene.three.background = null;
    world.renderer = new OBF.RendererWith2D(components, contenedor);
    world.camera = new OBC.OrthoPerspectiveCamera(components);
    await world.camera.controls.setLookAt(30, 20, 30, 0, 0, 0);
    components.init();
    components.get(OBC.Grids).create(world);
    components.get(OBC.Raycasters).get(world);

    const fragments = components.get(OBC.FragmentsManager);
    this.fragments = fragments;
    fragments.init("/visor/worker.mjs");
    world.camera.controls.addEventListener("update", () => fragments.core.update());
    fragments.list.onItemSet.add(({ value: model }) => {
      model.useCamera(world.camera.three);
      world.scene.three.add(model.object);
      fragments.core.update(true);
    });
    // Las vistas (plantas, alzados) cambian la cámara del mundo: los modelos tienen que usarla.
    world.onCameraChanged.add((camera) => {
      for (const [, model] of fragments.list) model.useCamera(camera.three);
      fragments.core.update(true);
    });

    this.clipper = components.get(OBC.Clipper);
    this.clipper.enabled = false;
    this.clipper.config.color = new THREE.Color("#2f7de1");
    this.clipper.config.opacity = 0.06;

    this.views = components.get(OBC.Views);
    this.views.world = world;

    this.clipStyler = components.get(OBF.ClipStyler);
    this.clipStyler.world = world;
    this.clipStyler.styles.set(ESTILO_CORTE, {
      linesMaterial: new LineMaterial({ color: 0x1f2328, linewidth: 1.5 }),
      fillsMaterial: new THREE.MeshBasicMaterial({ color: "#5f646b", side: THREE.DoubleSide }),
    });
    this.clipper.onAfterCreate.add((plano) => {
      const id = this.clipper.list.getKey(plano);
      if (!id) return;
      const bordes = this.clipStyler.createFromClipping(id, { items: ITEMS_CORTE });
      void bordes.update();
    });

    OBF.Measurement.valueFormatter = (v) => decimales.format(v);
    this.distancia = components.get(OBF.LengthMeasurement);
    this.area = components.get(OBF.AreaMeasurement);
    for (const m of [this.distancia, this.area]) {
      m.world = world;
      m.color = new THREE.Color("#e2562f");
      m.snappings = [FRAGS.SnappingClass.POINT, FRAGS.SnappingClass.LINE, FRAGS.SnappingClass.FACE];
      m.enabled = false;
    }

    this.registrarEventos();
  }

  // Carga e índice ----------------------------------------------------------------------

  async cargar(buffer: Uint8Array, nombre: string, onProgreso: (p: number) => void): Promise<Indice> {
    const ifcLoader = this.components.get(OBC.IfcLoader);
    await ifcLoader.setup({ autoSetWasm: false, wasm: { path: "/visor/", absolute: true } });
    const modelo = await ifcLoader.load(buffer, false, nombre, {
      processData: { progressCallback: (p) => onProgreso(p * 0.9) },
    });
    this.modelo = modelo;
    const indice = await this.indexar(modelo);
    this.indice = indice;
    this.unidades = await leerUnidades(modelo);

    for (const c of indice.categorias) if (OCULTAS_AL_INICIO.has(c.clave)) this.visibilidad.categorias.add(c.clave);
    await this.aplicarVisibilidad();
    await this.world.camera.fitToItems();
    onProgreso(1);
    return indice;
  }

  private async indexar(modelo: FRAGS.FragmentsModel): Promise<Indice> {
    const idsGeom = await modelo.getItemsIdsWithGeometry();
    const conGeometria = new Set(idsGeom);
    this.idsGeom = idsGeom;

    // Árbol espacial: nivel de cada elemento, y categoría «heredada» para las partes de un
    // elemento compuesto (las losas de una cubierta cuentan como Cubierta, los tramos de una
    // escalera como Escalera, los paneles de un muro cortina como Muro cortina).
    const arbol = await modelo.getSpatialStructure();
    const claseDeId = new Map<number, string>();
    const nivelesIds: number[] = [];
    // El árbol alterna nodos de categoría (category = "IFCWALL", sin localId) y nodos de
    // elemento (localId, sin category): la clase de un elemento es la del grupo que lo contiene.
    const recorrer = (nodo: FRAGS.SpatialTreeItem, nivel: number | null, heredada: string | null, grupo: string | null) => {
      if (nodo.localId === null) {
        const cat = nodo.category?.toUpperCase() ?? grupo;
        for (const hijo of nodo.children ?? []) recorrer(hijo, nivel, heredada, cat);
        return;
      }
      const cat = (nodo.category?.toUpperCase() ?? grupo) || "IFCELEMENT";
      let nivelHijos = nivel;
      let heredadaHijos = heredada;
      if (cat === "IFCBUILDINGSTOREY") {
        nivelesIds.push(nodo.localId);
        nivelHijos = nodo.localId;
        heredadaHijos = null;
      } else if (ESPACIALES.test(cat)) {
        heredadaHijos = null;
        if (cat === "IFCSPACE" && conGeometria.has(nodo.localId)) {
          claseDeId.set(nodo.localId, cat);
          if (nivel !== null) this.nivelDeId.set(nodo.localId, nivel);
        }
      } else {
        const efectiva = heredada ?? cat;
        if (conGeometria.has(nodo.localId)) {
          claseDeId.set(nodo.localId, efectiva);
          if (nivel !== null) this.nivelDeId.set(nodo.localId, nivel);
        }
        heredadaHijos = efectiva;
      }
      for (const hijo of nodo.children ?? []) recorrer(hijo, nivelHijos, heredadaHijos, null);
    };
    recorrer(arbol, null, null, null);

    // Elementos con geometría que no cuelgan del árbol (raro): categoría por su propia clase.
    const faltantes = idsGeom.filter((id) => !claseDeId.has(id));
    if (faltantes.length) {
      const clases = await modelo.getItemsData(faltantes, { attributesDefault: false, attributes: [] });
      faltantes.forEach((id, i) => claseDeId.set(id, String(clases[i]?._category && "value" in clases[i]._category ? clases[i]._category.value : "IFCELEMENT")));
    }

    // Nombre y tipo de cada elemento.
    const datos = await modelo.getItemsData(idsGeom, {
      attributesDefault: false,
      attributes: ["Name", "ObjectType"],
      relations: { IsDefinedBy: { attributes: true, relations: false } },
    });
    const nombres = new Map<number, string>();
    const categorias = new Map<string, CategoriaIndice & { porTipo: Map<string, number[]> }>();
    idsGeom.forEach((id, i) => {
      const d = datos[i] ?? {};
      const clase = claseDeId.get(id) ?? "IFCELEMENT";
      const cat = categoriaDe(clase);
      const nombre = texto(d.Name);
      const tipoObjeto = (Array.isArray(d.IsDefinedBy) ? d.IsDefinedBy : []).find((r) =>
        /(TYPE|STYLE)$/.test(String(texto(r._category) ?? ""))
      );
      const tipo = (tipoObjeto && texto(tipoObjeto.Name)) || texto(d.ObjectType) || "Sin tipo";
      nombres.set(id, nombre || `${cat.nombre} ${id}`);
      this.categoriaDeId.set(id, cat.clave);

      let grupo = categorias.get(cat.clave);
      if (!grupo) {
        grupo = { ...cat, ids: [], tipos: [], porTipo: new Map() };
        categorias.set(cat.clave, grupo);
      }
      grupo.ids.push(id);
      const delTipo = grupo.porTipo.get(tipo) ?? [];
      delTipo.push(id);
      grupo.porTipo.set(tipo, delTipo);
    });

    const listaCategorias = [...categorias.values()]
      .map(({ porTipo, ...c }) => ({
        ...c,
        tipos: [...porTipo].map(([nombre, ids]) => ({ nombre, ids })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      }))
      .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"));

    // Niveles (la cota ya viene en metros: el importador la reemplaza por la absoluta).
    const datosNiveles = nivelesIds.length
      ? await modelo.getItemsData(nivelesIds, { attributesDefault: false, attributes: ["Name", "LongName", "Elevation"] })
      : [];
    const idsPorNivel = new Map<number, number[]>();
    for (const [id, nivel] of this.nivelDeId) {
      const l = idsPorNivel.get(nivel) ?? [];
      l.push(id);
      idsPorNivel.set(nivel, l);
    }
    const niveles: NivelIndice[] = nivelesIds
      .map((id, i) => ({
        id,
        nombre: texto(datosNiveles[i]?.Name) || texto(datosNiveles[i]?.LongName) || `Nivel ${i + 1}`,
        elevacion: Number(texto(datosNiveles[i]?.Elevation) ?? 0) || 0,
        ids: idsPorNivel.get(id) ?? [],
      }))
      .sort((a, b) => a.elevacion - b.elevacion);

    const vistas = await this.crearVistas(modelo, niveles);
    return { categorias: listaCategorias, niveles, vistas, nombres };
  }

  /** Plantas (una por nivel, cortadas a 1,20 m), alzados y dos cortes por el centro. */
  private async crearVistas(modelo: FRAGS.FragmentsModel, niveles: NivelIndice[]): Promise<VistaIndice[]> {
    const vistas: VistaIndice[] = [];
    const [, alturaCoord = 0] = await modelo.getCoordinates();
    const usados = new Set<string>();
    const idUnico = (base: string) => {
      let id = base;
      for (let n = 2; usados.has(id); n++) id = `${base} (${n})`;
      usados.add(id);
      return id;
    };

    for (const nivel of niveles) {
      const altura = nivel.elevacion + alturaCoord + CORTE_PLANTA;
      const id = idUnico(`Planta · ${nivel.nombre}`);
      const vista = this.views.createFromPlane(new THREE.Plane(new THREE.Vector3(0, -1, 0), altura), { id });
      vista.range = PROFUNDIDAD_PLANTA;
      vista.helpersVisible = false;
      this.clipStyler.createFromView(vista, { items: ITEMS_CORTE });
      vistas.push({ id, nombre: nivel.nombre, tipo: "planta" });
    }

    const alzados = this.views.createElevations({
      combine: true,
      namingCallback: () => ({
        front: idUnico("Alzado frontal"),
        back: idUnico("Alzado posterior"),
        left: idUnico("Alzado lateral derecho"),
        right: idUnico("Alzado lateral izquierdo"),
      }),
    });
    for (const v of alzados) {
      v.helpersVisible = false;
      vistas.push({ id: v.id, nombre: v.id.replace(/^Alzado /, "").replace(/^./, (c) => c.toUpperCase()), tipo: "alzado" });
    }

    const caja = modelo.box;
    if (!caja.isEmpty()) {
      const centro = caja.getCenter(new THREE.Vector3());
      const tam = caja.getSize(new THREE.Vector3());
      const cortes: [string, THREE.Vector3, number][] = [
        ["Corte transversal", new THREE.Vector3(-1, 0, 0), tam.x / 2 + 1],
        ["Corte longitudinal", new THREE.Vector3(0, 0, -1), tam.z / 2 + 1],
      ];
      for (const [nombre, normal, rango] of cortes) {
        const id = idUnico(nombre);
        const vista = this.views.create(normal, centro.clone(), { id });
        vista.range = rango;
        vista.helpersVisible = false;
        this.clipStyler.createFromView(vista, { items: ITEMS_CORTE });
        vistas.push({ id, nombre, tipo: "corte" });
      }
    }
    return vistas;
  }

  // Selección y estilo ------------------------------------------------------------------

  async seleccionar(ids: Iterable<number>, modo: "reemplazar" | "alternar" = "reemplazar") {
    if (modo === "reemplazar") this.seleccion = new Set(ids);
    else for (const id of ids) if (!this.seleccion.delete(id)) this.seleccion.add(id);
    this.eventos.onSeleccion([...this.seleccion]);
    await this.aplicarEstilo();
  }

  async setFantasma(activo: boolean) {
    this.fantasma = activo;
    await this.aplicarEstilo();
  }

  /** Modelos que muestran el edificio: el original y, si está descompuesto, las copias por nivel. */
  private modelos() {
    return this.modelo ? [this.modelo, ...this.copias.map((c) => c.modelo)] : [];
  }

  /** Con selección y modo fantasma, el original muestra la selección y la copia fantasma el resto. */
  private get fantasmaActivo() {
    return this.fantasma && this.seleccion.size > 0 && this.copias.length === 0;
  }

  private async aplicarEstilo() {
    if (this.fantasmaActivo && !this.fantasmaModelo) {
      this.preparandoFantasma ??= this.prepararFantasma().finally(() => (this.preparandoFantasma = null));
      await this.preparandoFantasma;
    }
    const sel = [...this.seleccion];
    const azul = sel.length > 0 && !this.fantasmaActivo;
    await Promise.all(
      this.modelos().map(async (m) => {
        await m.resetHighlight();
        if (azul) await m.highlight(sel, SELECCION);
      })
    );
    await this.aplicarVisibilidad();
  }

  private async prepararFantasma() {
    const modelo = this.modelo;
    if (!modelo) return;
    const buffer = await modelo.getBuffer(false);
    const copia = await this.fragments.core.load(buffer, {
      modelId: `${modelo.modelId}::fantasma`,
      camera: this.world.camera.three,
    });
    await copia.setVisible(undefined, false);
    // Cada bloque (tile) que crea fragments se viste con el material fantasma. Se conserva el
    // arreglo de materiales: los grupos de la geometría marcan qué elementos se dibujan.
    const vestir = (obj: THREE.Object3D) => {
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const actual = mesh.material;
        const lista = Array.isArray(actual) ? actual : [actual];
        if (lista.some((m) => m instanceof THREE.ShaderMaterial)) {
          mesh.visible = false; // representaciones simplificadas (LOD) de elementos lejanos
          return;
        }
        if (lista.every((m) => m === MATERIAL_FANTASMA)) return;
        mesh.material = Array.isArray(actual) ? actual.map(() => MATERIAL_FANTASMA) : MATERIAL_FANTASMA;
      });
    };
    copia.tiles.onItemSet.add(({ value }) => vestir(value));
    copia.onViewUpdated.add(() => vestir(copia.object));
    vestir(copia.object);
    this.fantasmaModelo = copia;
  }

  async ficha(id: number): Promise<FichaElemento | null> {
    if (!this.modelo) return null;
    const nivel = this.indice?.niveles.find((n) => n.id === this.nivelDeId.get(id));
    return fichaDeElemento(this.modelo, id, { unidades: this.unidades, nivel: nivel?.nombre ?? null });
  }

  // Visibilidad -------------------------------------------------------------------------

  async setVisibilidad(v: Visibilidad) {
    this.visibilidad = v;
    await this.aplicarVisibilidad();
  }

  private visibles(): number[] {
    const { categorias, niveles, elementos, aislados } = this.visibilidad;
    return this.idsGeom.filter((id) => {
      if (aislados && !aislados.has(id)) return false;
      if (elementos.has(id)) return false;
      if (categorias.has(this.categoriaDeId.get(id) ?? "")) return false;
      const nivel = this.nivelDeId.get(id);
      return nivel === undefined || !niveles.has(nivel);
    });
  }

  private async aplicarVisibilidad() {
    if (!this.modelo) return;
    const visibles = this.visibles();
    const tareas: Promise<void>[] = [];
    const mostrar = (m: FRAGS.FragmentsModel, ids: number[]) => {
      tareas.push(m.setVisible(undefined, false).then(() => (ids.length ? m.setVisible(ids, true) : undefined)));
    };
    if (this.fantasmaModelo) {
      const sel = this.seleccion;
      mostrar(this.fantasmaModelo, this.fantasmaActivo ? visibles.filter((id) => !sel.has(id)) : []);
    }
    if (this.fantasmaActivo) {
      mostrar(this.modelo, visibles.filter((id) => this.seleccion.has(id)));
    } else if (this.copias.length) {
      // Descompuesto: cada copia muestra su nivel; el original, lo que no tiene nivel.
      mostrar(this.modelo, visibles.filter((id) => !this.nivelDeId.has(id)));
      for (const { modelo, nivel } of this.copias) mostrar(modelo, visibles.filter((id) => this.nivelDeId.get(id) === nivel));
    } else {
      mostrar(this.modelo, visibles);
    }
    await Promise.all(tareas);
    await this.fragments.core.update(true);

    const grupo = this.components.get(OBC.Classifier).getGroupData("visor", "visibles");
    grupo.map = { [this.modelo.modelId]: new Set(visibles) };
    for (const [, bordes] of this.clipStyler.list) if (bordes.visible) void bordes.update();
  }

  // Cámara ------------------------------------------------------------------------------

  async encuadrar(ids?: number[]) {
    if (!this.modelo) return;
    if (this.navegacion === "caminar") await this.setNavegacion("orbitar");
    if (ids?.length) {
      const caja = await this.modelo.getMergedBox(ids);
      if (!caja.isEmpty()) {
        await this.world.camera.controls.fitToBox(caja, true, { paddingTop: 1, paddingBottom: 1, paddingLeft: 1, paddingRight: 1 });
        return;
      }
    }
    await this.world.camera.fitToItems();
  }

  async vistaCamara(vista: VistaCamara) {
    if (!this.modelo || this.vistaAbierta) return;
    if (this.navegacion === "caminar") await this.setNavegacion("orbitar");
    const angulos: Record<VistaCamara, [number, number]> = {
      iso: [Math.PI / 4, Math.PI / 3],
      arriba: [0, 0],
      frente: [0, Math.PI / 2],
      atras: [Math.PI, Math.PI / 2],
      derecha: [Math.PI / 2, Math.PI / 2],
      izquierda: [-Math.PI / 2, Math.PI / 2],
    };
    const [azimut, polar] = angulos[vista];
    const controls = this.world.camera.controls;
    await controls.rotateTo(azimut, polar, true);
    await controls.fitToBox(this.cajaVisible(), true, { paddingTop: 0.5, paddingBottom: 0.5, paddingLeft: 0.5, paddingRight: 0.5 });
  }

  async setProyeccion(p: Proyeccion) {
    if (this.navegacion === "caminar" && p === "Orthographic") return;
    await this.world.camera.projection.set(p);
    this.fragments.core.update(true);
  }

  get proyeccion(): Proyeccion {
    return this.world.camera.projection.current as Proyeccion;
  }

  /** Caja de los elementos dados o, si no hay, del edificio visible sin el terreno. */
  private async cajaDe(ids?: number[]) {
    if (!this.modelo) return new THREE.Box3();
    const lista = ids ?? this.visibles().filter((id) => this.categoriaDeId.get(id) !== "terreno");
    const caja = lista.length ? await this.modelo.getMergedBox(lista) : this.modelo.box.clone();
    return caja.isEmpty() ? this.modelo.box.clone() : caja;
  }

  private cajaVisible() {
    const caja = new THREE.Box3();
    for (const m of this.modelos()) caja.union(m.box);
    return caja;
  }

  // Primera persona -----------------------------------------------------------------------

  async setNavegacion(modo: Navegacion) {
    if (modo === this.navegacion || this.vistaAbierta) return;
    const camera = this.world.camera;
    this.navegacion = modo;
    if (modo === "caminar") {
      if (camera.projection.current !== "Perspective") await camera.projection.set("Perspective");
      camera.set("FirstPerson");
      // Si la cámara está fuera del edificio, se para frente a la fachada a la altura de los ojos.
      const caja = this.modelo?.box;
      const pos = camera.controls.getPosition(new THREE.Vector3());
      if (caja && !caja.isEmpty() && !caja.containsPoint(pos)) {
        const centro = caja.getCenter(new THREE.Vector3());
        const piso = this.alturaPlantaBaja();
        const ojos = piso + ALTURA_OJOS;
        await camera.controls.setLookAt(centro.x, ojos, caja.max.z + 4, centro.x, ojos, caja.max.z + 3, true);
      }
    } else {
      this.teclas.clear();
      camera.set("Orbit");
      await camera.fitToItems();
    }
    this.eventos.onNavegacion(modo);
  }

  private alturaPlantaBaja() {
    const niveles = this.indice?.niveles ?? [];
    if (!niveles.length) return this.modelo?.box.min.y ?? 0;
    const base = niveles.reduce((a, b) => (Math.abs(b.elevacion) < Math.abs(a.elevacion) ? b : a));
    return base.elevacion;
  }

  /** Doble clic en primera persona: pararse en el punto del piso (o acercarse a la pared). */
  private async caminarHasta(punto: THREE.Vector3, normal?: THREE.Vector3) {
    const controls = this.world.camera.controls;
    const pos = controls.getPosition(new THREE.Vector3());
    const objetivo = controls.getTarget(new THREE.Vector3());
    const dir = objetivo.clone().sub(pos);
    let ojos: THREE.Vector3;
    if (normal && normal.y > 0.7) {
      ojos = punto.clone().add(new THREE.Vector3(0, ALTURA_OJOS, 0));
    } else {
      const plano = new THREE.Vector3(punto.x - pos.x, 0, punto.z - pos.z);
      const largo = plano.length();
      ojos = pos.clone().add(plano.normalize().multiplyScalar(Math.max(0, largo - 0.6)));
    }
    const mira = ojos.clone().add(dir);
    await controls.setLookAt(ojos.x, ojos.y, ojos.z, mira.x, mira.y, mira.z, true);
  }

  private paso = (t: number) => {
    this.raf = 0;
    if (this.navegacion !== "caminar" || !this.teclas.size) return;
    const dt = this.ultimoPaso ? Math.min((t - this.ultimoPaso) / 1000, 0.1) : 0;
    this.ultimoPaso = t;
    const k = this.teclas;
    const adelante = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const costado = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const vertical = (k.has("KeyE") ? 1 : 0) - (k.has("KeyQ") ? 1 : 0);
    const velocidad = VELOCIDAD * (k.has("ShiftLeft") || k.has("ShiftRight") ? 3 : 1) * dt;

    const controls = this.world.camera.controls;
    const pos = controls.getPosition(new THREE.Vector3());
    const objetivo = controls.getTarget(new THREE.Vector3());
    const frente = objetivo.clone().sub(pos).setY(0);
    if (frente.lengthSq() < 1e-6) frente.set(0, 0, -1);
    frente.normalize();
    const derecha = new THREE.Vector3().crossVectors(frente, new THREE.Vector3(0, 1, 0)).normalize();
    const delta = frente
      .multiplyScalar(adelante)
      .add(derecha.multiplyScalar(costado))
      .add(new THREE.Vector3(0, vertical, 0))
      .multiplyScalar(velocidad);
    if (delta.lengthSq() > 0) {
      pos.add(delta);
      objetivo.add(delta);
      void controls.setLookAt(pos.x, pos.y, pos.z, objetivo.x, objetivo.y, objetivo.z, false);
    }
    this.raf = requestAnimationFrame(this.paso);
  };

  // Herramientas: medir y cortar ----------------------------------------------------------

  setHerramienta(h: Herramienta) {
    if (this.herramienta === "distancia") this.distancia.cancelCreation();
    if (this.herramienta === "area") this.area.cancelCreation();
    this.herramienta = h;
    this.distancia.enabled = h === "distancia";
    this.area.enabled = h === "area";
    this.clipper.enabled = h === "corte";
  }

  terminarArea() {
    if (this.herramienta === "area") this.area.endCreation();
  }

  borrarMediciones() {
    for (const m of [this.distancia, this.area]) {
      const activo = m.enabled;
      m.enabled = true;
      m.cancelCreation();
      m.list.clear();
      m.enabled = activo;
    }
  }

  /** Caja de sección: seis planos de corte (que se arrastran) alrededor del modelo o de la selección. */
  async cajaSeccion(activa: boolean, ids?: number[]) {
    for (const id of this.planosCaja) await this.clipper.delete(this.world, id);
    this.planosCaja = [];
    if (!activa || !this.modelo) return;
    const caja = await this.cajaDe(ids?.length ? ids : undefined);
    if (caja.isEmpty()) return;
    caja.expandByScalar(0.05);
    const c = caja.getCenter(new THREE.Vector3());
    const { min, max } = caja;
    const caras: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(1, 0, 0), new THREE.Vector3(min.x, c.y, c.z)],
      [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(max.x, c.y, c.z)],
      [new THREE.Vector3(0, 1, 0), new THREE.Vector3(c.x, min.y, c.z)],
      [new THREE.Vector3(0, -1, 0), new THREE.Vector3(c.x, max.y, c.z)],
      [new THREE.Vector3(0, 0, 1), new THREE.Vector3(c.x, c.y, min.z)],
      [new THREE.Vector3(0, 0, -1), new THREE.Vector3(c.x, c.y, max.z)],
    ];
    for (const [normal, punto] of caras) {
      this.planosCaja.push(this.clipper.createFromNormalAndCoplanarPoint(this.world, normal, punto));
    }
  }

  /** Corte rápido horizontal o vertical por el centro del modelo (después se arrastra). */
  async cortePorEje(eje: "x" | "y" | "z") {
    if (!this.modelo) return;
    const c = (await this.cajaDe()).getCenter(new THREE.Vector3());
    // El corte horizontal arranca a la altura de una planta: 1,20 m sobre la planta baja.
    if (eje === "y" && this.indice?.niveles.length) c.y = this.alturaPlantaBaja() + CORTE_PLANTA;
    const normal = eje === "x" ? new THREE.Vector3(-1, 0, 0) : eje === "y" ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, -1);
    this.clipper.createFromNormalAndCoplanarPoint(this.world, normal, c);
  }

  quitarCortes() {
    this.clipper.deleteAll();
    this.planosCaja = [];
  }

  get hayCortes() {
    return this.clipper.list.size > 0;
  }

  // Vistas (plantas, alzados, cortes) ------------------------------------------------------

  async abrirVista(id: string | null) {
    if (id === this.vistaAbierta) return;
    if (this.navegacion === "caminar") await this.setNavegacion("orbitar");
    if (this.vistaAbierta) this.views.close(this.vistaAbierta);
    this.vistaAbierta = null;
    if (id) {
      await this.setDescomposicion(0);
      this.views.open(id);
      this.vistaAbierta = id;
      const vista = this.views.list.get(id);
      if (vista) {
        vista.camera.set("Plan");
        await vista.camera.fitToItems();
        for (const [, bordes] of this.clipStyler.list) if (bordes.plane === vista.plane) void bordes.update();
      }
    }
    this.fragments.core.update(true);
    this.eventos.onVista(this.vistaAbierta);
  }

  // Descomponer (explotar por niveles) -------------------------------------------------------

  /** 0 = armado; 1 = niveles separados al máximo. */
  async setDescomposicion(f: number) {
    this.descomposicion = f;
    if (f <= 0) {
      if (this.copias.length || this.preparandoCopias) {
        await this.preparandoCopias;
        const copias = this.copias;
        this.copias = [];
        for (const { modelo } of copias) {
          modelo.object.removeFromParent();
          await this.fragments.core.disposeModel(modelo.modelId);
        }
        await this.aplicarEstilo();
      }
      return;
    }
    if (!this.modelo || !this.indice || this.indice.niveles.length < 2) return;
    if (this.vistaAbierta) await this.abrirVista(null);
    if (!this.copias.length) {
      this.preparandoCopias ??= this.prepararCopias().finally(() => (this.preparandoCopias = null));
      await this.preparandoCopias;
    }
    this.moverCopias();
  }

  private moverCopias() {
    const niveles = this.indice?.niveles ?? [];
    const caja = this.modelo?.box;
    if (!caja || !niveles.length) return;
    const alto = caja.getSize(new THREE.Vector3()).y;
    const separacion = Math.max(3, alto / niveles.length) * 1.5 * this.descomposicion;
    for (const { modelo, nivel } of this.copias) {
      const orden = niveles.findIndex((n) => n.id === nivel);
      modelo.object.position.set(0, orden * separacion, 0);
      modelo.object.updateMatrixWorld(true);
    }
    this.fragments.core.update(true);
  }

  private async prepararCopias() {
    const modelo = this.modelo;
    const niveles = this.indice?.niveles ?? [];
    if (!modelo) return;
    const buffer = await modelo.getBuffer(false);
    const copias: typeof this.copias = [];
    for (const nivel of niveles) {
      if (!nivel.ids.length) continue;
      // load() transfiere el buffer al worker: cada copia necesita el suyo.
      const copia = await this.fragments.core.load(buffer.slice(0), {
        modelId: `${modelo.modelId}::nivel-${nivel.id}`,
        camera: this.world.camera.three,
      });
      copias.push({ modelo: copia, nivel: nivel.id });
    }
    this.copias = copias;
    if (this.descomposicion <= 0) return;
    await this.aplicarEstilo();
  }

  // Eventos del mouse y el teclado ------------------------------------------------------------

  private registrarEventos() {
    const el = this.contenedor;
    const raycaster = this.components.get(OBC.Raycasters).get(this.world);

    const pointerdown = (e: PointerEvent) => {
      this.abajo = { x: e.clientX, y: e.clientY, boton: e.button };
    };
    const pointerup = async (e: PointerEvent) => {
      const abajo = this.abajo;
      this.abajo = null;
      if (!abajo || abajo.boton !== e.button || Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 4) return;
      if (e.button === 2) {
        if (this.herramienta === "area") this.area.endCreation();
        return;
      }
      if (e.button !== 0) return;
      if (this.herramienta === "distancia") return void this.distancia.create();
      if (this.herramienta === "area") return void this.area.create();
      if (this.herramienta === "corte") return;
      const hit = await raycaster.castRay();
      const id = hit && "localId" in hit && typeof hit.localId === "number" ? hit.localId : null;
      if (id === null) {
        if (!e.shiftKey && !e.ctrlKey && !e.metaKey) await this.seleccionar([]);
        return;
      }
      await this.seleccionar([id], e.shiftKey || e.ctrlKey || e.metaKey ? "alternar" : "reemplazar");
    };
    const dblclick = async () => {
      if (this.herramienta === "corte") {
        await this.clipper.create(this.world);
        return;
      }
      if (this.navegacion === "caminar" && this.herramienta === "seleccionar") {
        const hit = await raycaster.castRay();
        if (hit?.point) await this.caminarHasta(hit.point, (hit as { normal?: THREE.Vector3 }).normal);
      }
    };
    const escribiendo = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const keydown = (e: KeyboardEvent) => {
      if (escribiendo(e)) return;
      if (e.key === "Escape") {
        if (this.herramienta === "seleccionar" && this.seleccion.size) void this.seleccionar([]);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (this.herramienta === "distancia") this.distancia.delete();
        else if (this.herramienta === "area") this.area.delete();
        else if (this.herramienta === "corte") void this.clipper.delete(this.world);
        return;
      }
      if (e.key === "Enter" && this.herramienta === "area") {
        this.area.endCreation();
        return;
      }
      if (this.navegacion !== "caminar") return;
      if (!/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) return;
      // Las flechas solo cuando el foco está en el visor (no robarle el scroll a la página).
      if (e.code.startsWith("Arrow") && !el.contains(document.activeElement) && document.activeElement !== document.body) return;
      e.preventDefault();
      this.teclas.add(e.code);
      if (!this.raf) {
        this.ultimoPaso = 0;
        this.raf = requestAnimationFrame(this.paso);
      }
    };
    const keyup = (e: KeyboardEvent) => {
      this.teclas.delete(e.code);
    };
    const blur = () => this.teclas.clear();
    const contextmenu = (e: MouseEvent) => e.preventDefault();

    el.addEventListener("pointerdown", pointerdown);
    el.addEventListener("pointerup", pointerup);
    el.addEventListener("dblclick", dblclick);
    el.addEventListener("contextmenu", contextmenu);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    this.quitarEventos = () => {
      el.removeEventListener("pointerdown", pointerdown);
      el.removeEventListener("pointerup", pointerup);
      el.removeEventListener("dblclick", dblclick);
      el.removeEventListener("contextmenu", contextmenu);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
    };
  }

  dispose() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.quitarEventos?.();
    this.components.dispose();
  }
}

function texto(a: unknown): string | null {
  if (a && typeof a === "object" && !Array.isArray(a) && "value" in a) {
    const v = (a as { value: unknown }).value;
    if (v === null || v === undefined || v === "") return null;
    return String(v);
  }
  return null;
}
