import type * as FRAGS from "@thatopen/fragments";
import { categoriaDe } from "./categorias";

// Ficha de propiedades de un elemento IFC: atributos, conjuntos de propiedades (Pset_*),
// cantidades (Qto_*), tipo y materiales, como el panel «Propiedades» de Autodesk Viewer.

export type FilaFicha = { nombre: string; valor: string };
export type SeccionFicha = { titulo: string; filas: FilaFicha[] };
export type FichaElemento = { id: number; titulo: string; clase: string; secciones: SeccionFicha[] };
/** Símbolo de cada unidad del proyecto: { LENGTHUNIT: "mm", AREAUNIT: "m²", … }. */
export type Unidades = Partial<Record<string, string>>;

type Dato = FRAGS.ItemData;

const RELACIONES: FRAGS.ItemsDataConfig["relations"] = {
  IsDefinedBy: { attributes: true, relations: true },
  HasProperties: { attributes: true, relations: false },
  Quantities: { attributes: true, relations: false },
  HasPropertySets: { attributes: true, relations: true },
  HasAssociations: { attributes: true, relations: true },
  ForLayerSet: { attributes: true, relations: true },
  MaterialLayers: { attributes: true, relations: true },
  ForProfileSet: { attributes: true, relations: true },
  MaterialProfiles: { attributes: true, relations: true },
  MaterialConstituents: { attributes: true, relations: true },
  Materials: { attributes: true, relations: false },
  Material: { attributes: true, relations: false },
  Decomposes: { attributes: true, relations: false },
};

/** Atributos que ya se muestran en «General» o que no le dicen nada a quien mira el modelo. */
const OCULTOS = new Set(["Name", "ObjectType", "Description", "Tag", "PredefinedType", "LongName"]);

export async function fichaDeElemento(
  modelo: FRAGS.FragmentsModel,
  id: number,
  extra: { unidades: Unidades; nivel: string | null }
): Promise<FichaElemento | null> {
  const [d] = await modelo.getItemsData([id], {
    attributesDefault: true,
    relations: RELACIONES,
    relationsDefault: { attributes: false, relations: false },
  });
  if (!d) return null;
  const clase = String(valor(d._category) ?? "");
  const general: FilaFicha[] = [];
  const agregar = (filas: FilaFicha[], nombre: string, v: unknown) => {
    const s = formatear(v);
    if (s) filas.push({ nombre, valor: s });
  };

  const relacionados = lista(d.IsDefinedBy);
  const tipo = relacionados.find((r) => /(TYPE|STYLE)$/.test(String(valor(r._category) ?? "")));
  const padre = lista(d.Decomposes)[0];

  agregar(general, "Nombre", valor(d.Name));
  agregar(general, "Categoría", clase ? categoriaDe(clase).nombre : null);
  agregar(general, "Clase IFC", clase ? claseIfc(clase) : null);
  agregar(general, "Tipo", (tipo && valor(tipo.Name)) ?? valor(d.ObjectType));
  agregar(general, "Nivel", extra.nivel);
  agregar(general, "Descripción", valor(d.Description));
  agregar(general, "Marca", valor(d.Tag));
  agregar(general, "Tipo predefinido", valor(d.PredefinedType));
  if (padre) agregar(general, "Parte de", `${valor(padre.Name) ?? ""} (${claseIfc(String(valor(padre._category) ?? ""))})`.trim());
  agregar(general, "GUID", valor(d._guid));

  const secciones: SeccionFicha[] = [{ titulo: "General", filas: general }];

  const materiales = filasMateriales(lista(d.HasAssociations), extra.unidades);
  if (materiales.length) secciones.push({ titulo: "Materiales", filas: materiales });

  const deConjuntos = (conjuntos: Dato[], sufijo = "") => {
    for (const c of conjuntos) {
      const cat = String(valor(c._category) ?? "");
      const titulo = `${valor(c.Name) ?? claseIfc(cat)}${sufijo}`;
      if (/PROPERTYSET$/.test(cat)) {
        const filas = lista(c.HasProperties).flatMap((p) => {
          const v = valorPropiedad(p, extra.unidades);
          return v ? [{ nombre: String(valor(p.Name) ?? ""), valor: v }] : [];
        });
        if (filas.length) secciones.push({ titulo, filas });
      } else if (/QUANTITY$/.test(cat)) {
        const filas = lista(c.Quantities).flatMap((q) => {
          const v = valorCantidad(q, extra.unidades);
          return v ? [{ nombre: String(valor(q.Name) ?? ""), valor: v }] : [];
        });
        if (filas.length) secciones.push({ titulo, filas });
      }
    }
  };
  deConjuntos(relacionados);
  if (tipo) deConjuntos(lista(tipo.HasPropertySets), " (tipo)");

  const atributos: FilaFicha[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (k.startsWith("_") || OCULTOS.has(k) || Array.isArray(v)) continue;
    agregar(atributos, k, valor(v));
  }
  if (atributos.length) secciones.push({ titulo: "Atributos IFC", filas: atributos });

  return { id, titulo: String(valor(d.Name) ?? categoriaDe(clase).nombre), clase: categoriaDe(clase).nombre, secciones };
}

/** Materiales: capas (con espesor), perfiles, constituyentes o lista simple. */
function filasMateriales(asociaciones: Dato[], unidades: Unidades): FilaFicha[] {
  const filas: FilaFicha[] = [];
  const vistos = new Set<unknown>();
  const visitar = (d: Dato, profundidad: number) => {
    if (profundidad > 6 || vistos.has(d)) return;
    vistos.add(d);
    const cat = String(valor(d._category) ?? "");
    if (cat === "IFCMATERIALLAYER") {
      const material = lista(d.Material)[0];
      const espesor = valor(d.LayerThickness);
      filas.push({
        nombre: String((material && valor(material.Name)) ?? valor(d.Name) ?? "Capa"),
        valor: espesor !== null ? `${formatear(espesor)} ${unidades.LENGTHUNIT ?? ""}`.trim() : "Capa",
      });
      return;
    }
    if (cat === "IFCMATERIAL") {
      filas.push({ nombre: String(valor(d.Name) ?? "Material"), valor: valor(d.Category) ? String(valor(d.Category)) : "Material" });
      return;
    }
    if (cat === "IFCMATERIALCONSTITUENT" || cat === "IFCMATERIALPROFILE") {
      const material = lista(d.Material)[0];
      const nombre = valor(d.Name) ?? (material && valor(material.Name));
      filas.push({ nombre: String(nombre ?? "Material"), valor: cat === "IFCMATERIALPROFILE" ? "Perfil" : "Componente" });
      return;
    }
    for (const v of Object.values(d)) if (Array.isArray(v)) for (const h of v) visitar(h, profundidad + 1);
  };
  for (const a of asociaciones) visitar(a, 0);
  return filas;
}

/** Unidad de un valor según su tipo IFC (IFCLENGTHMEASURE → la unidad de longitud del proyecto). */
function unidadDeTipo(tipo: unknown, unidades: Unidades): string {
  if (typeof tipo !== "string") return "";
  const t = tipo.toUpperCase();
  const clave = /LENGTHMEASURE$/.test(t)
    ? "LENGTHUNIT"
    : /AREAMEASURE$/.test(t)
      ? "AREAUNIT"
      : /VOLUMEMEASURE$/.test(t)
        ? "VOLUMEUNIT"
        : /MASSMEASURE$/.test(t)
          ? "MASSUNIT"
          : null;
  return clave ? (unidades[clave] ?? "") : "";
}

function valorPropiedad(p: Dato, unidades: Unidades): string | null {
  const nominal = valor(p.NominalValue);
  if (nominal !== null) {
    const tipo = p.NominalValue && !Array.isArray(p.NominalValue) ? p.NominalValue.type : undefined;
    const unidad = typeof nominal === "number" ? unidadDeTipo(tipo, unidades) : "";
    return `${formatear(nominal)}${unidad ? ` ${unidad}` : ""}`;
  }
  for (const k of ["EnumerationValues", "ListValues"]) {
    const v = valor(p[k]);
    if (Array.isArray(v) && v.length) return v.map(formatear).join(", ");
    if (v !== null) return formatear(v);
  }
  const min = valor(p.LowerBoundValue);
  const max = valor(p.UpperBoundValue);
  if (min !== null || max !== null) return `${formatear(min) || "…"} – ${formatear(max) || "…"}`;
  return null;
}

const UNIDAD_CANTIDAD: Record<string, string> = {
  LengthValue: "LENGTHUNIT",
  AreaValue: "AREAUNIT",
  VolumeValue: "VOLUMEUNIT",
  WeightValue: "MASSUNIT",
  TimeValue: "TIMEUNIT",
};

function valorCantidad(q: Dato, unidades: Unidades): string | null {
  for (const k of Object.keys(q)) {
    if (!/Value$/.test(k)) continue;
    const v = valor(q[k]);
    if (v === null) continue;
    const unidad = UNIDAD_CANTIDAD[k] ? unidades[UNIDAD_CANTIDAD[k]] : undefined;
    return `${formatear(v)}${unidad ? ` ${unidad}` : ""}`;
  }
  return null;
}

// Unidades del proyecto (IfcSIUnit) ------------------------------------------------------------

const PREFIJOS: Record<string, string> = { MILLI: "m", CENTI: "c", DECI: "d", KILO: "k", MEGA: "M" };
const SIMBOLOS: Record<string, string> = {
  METRE: "m",
  SQUARE_METRE: "m²",
  CUBIC_METRE: "m³",
  GRAM: "g",
  SECOND: "s",
};

export async function leerUnidades(modelo: FRAGS.FragmentsModel): Promise<Unidades> {
  try {
    const porCategoria = await modelo.getItemsOfCategories([/^IFCSIUNIT$/]);
    const ids = Object.values(porCategoria).flat();
    if (!ids.length) return {};
    const datos = await modelo.getItemsData(ids, { attributesDefault: true });
    const unidades: Unidades = {};
    for (const d of datos) {
      const tipo = limpiarEnum(valor(d.UnitType));
      const nombre = limpiarEnum(valor(d.Name));
      if (!tipo || !nombre || !SIMBOLOS[nombre]) continue;
      const prefijo = PREFIJOS[limpiarEnum(valor(d.Prefix)) ?? ""] ?? "";
      unidades[tipo] ??= prefijo + SIMBOLOS[nombre];
    }
    return unidades;
  } catch {
    return {};
  }
}

// Utilidades ----------------------------------------------------------------------------------

function limpiarEnum(v: unknown) {
  return typeof v === "string" ? v.replace(/^\.|\.$/g, "") : null;
}

function valor(a: unknown): unknown {
  if (a && typeof a === "object" && !Array.isArray(a) && "value" in a) {
    const v = (a as { value: unknown }).value;
    return v === undefined || v === "" ? null : v;
  }
  return null;
}

function lista(a: unknown): Dato[] {
  return Array.isArray(a) ? (a as Dato[]) : [];
}

const numero = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });

function formatear(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "number") return numero.format(v);
  if (Array.isArray(v)) return v.map(formatear).join(", ");
  if (typeof v === "object") return "value" in v ? formatear((v as { value: unknown }).value) : "";
  const s = String(v);
  if (s === ".T." || s === "T") return "Sí";
  if (s === ".F." || s === "F") return "No";
  return limpiarEnum(s) ?? s;
}

/** La clase tal como viene en el archivo («IFCWALLSTANDARDCASE»). */
function claseIfc(clase: string) {
  return clase.toUpperCase();
}
