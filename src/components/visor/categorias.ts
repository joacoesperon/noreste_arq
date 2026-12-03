// Nombres en castellano de las clases IFC, para el navegador de elementos del visor.
// Varias clases se agrupan en una misma categoría (IFCWALL + IFCWALLSTANDARDCASE = Muros).

type Grupo = { nombre: string; orden: number };

const GRUPOS: Record<string, Grupo> = {
  muros: { nombre: "Muros", orden: 1 },
  murosCortina: { nombre: "Muros cortina", orden: 2 },
  puertas: { nombre: "Puertas", orden: 3 },
  ventanas: { nombre: "Ventanas", orden: 4 },
  pilares: { nombre: "Pilares", orden: 5 },
  vigas: { nombre: "Vigas", orden: 6 },
  losas: { nombre: "Losas y pisos", orden: 7 },
  cubiertas: { nombre: "Cubiertas", orden: 8 },
  escaleras: { nombre: "Escaleras", orden: 9 },
  rampas: { nombre: "Rampas", orden: 10 },
  barandas: { nombre: "Barandas", orden: 11 },
  revestimientos: { nombre: "Revestimientos y cielorrasos", orden: 12 },
  perfiles: { nombre: "Perfiles y montantes", orden: 13 },
  placas: { nombre: "Placas y paneles", orden: 14 },
  fundaciones: { nombre: "Fundaciones", orden: 15 },
  armaduras: { nombre: "Armaduras", orden: 16 },
  mobiliario: { nombre: "Mobiliario", orden: 17 },
  sanitarios: { nombre: "Sanitarios", orden: 18 },
  iluminacion: { nombre: "Iluminación", orden: 19 },
  instalaciones: { nombre: "Instalaciones", orden: 20 },
  locales: { nombre: "Locales", orden: 21 },
  terreno: { nombre: "Terreno y entorno", orden: 22 },
  aberturas: { nombre: "Huecos", orden: 23 },
  genericos: { nombre: "Modelos genéricos", orden: 24 },
  conjuntos: { nombre: "Conjuntos", orden: 25 },
};

const CLASES: Record<string, keyof typeof GRUPOS> = {
  IFCWALL: "muros",
  IFCWALLSTANDARDCASE: "muros",
  IFCWALLELEMENTEDCASE: "muros",
  IFCCURTAINWALL: "murosCortina",
  IFCDOOR: "puertas",
  IFCDOORSTANDARDCASE: "puertas",
  IFCWINDOW: "ventanas",
  IFCWINDOWSTANDARDCASE: "ventanas",
  IFCCOLUMN: "pilares",
  IFCCOLUMNSTANDARDCASE: "pilares",
  IFCBEAM: "vigas",
  IFCBEAMSTANDARDCASE: "vigas",
  IFCSLAB: "losas",
  IFCSLABSTANDARDCASE: "losas",
  IFCSLABELEMENTEDCASE: "losas",
  IFCROOF: "cubiertas",
  IFCSTAIR: "escaleras",
  IFCSTAIRFLIGHT: "escaleras",
  IFCRAMP: "rampas",
  IFCRAMPFLIGHT: "rampas",
  IFCRAILING: "barandas",
  IFCCOVERING: "revestimientos",
  IFCMEMBER: "perfiles",
  IFCMEMBERSTANDARDCASE: "perfiles",
  IFCPLATE: "placas",
  IFCPLATESTANDARDCASE: "placas",
  IFCFOOTING: "fundaciones",
  IFCPILE: "fundaciones",
  IFCREINFORCINGBAR: "armaduras",
  IFCREINFORCINGMESH: "armaduras",
  IFCTENDON: "armaduras",
  IFCFURNISHINGELEMENT: "mobiliario",
  IFCFURNITURE: "mobiliario",
  IFCSYSTEMFURNITUREELEMENT: "mobiliario",
  IFCSANITARYTERMINAL: "sanitarios",
  IFCLIGHTFIXTURE: "iluminacion",
  IFCLAMP: "iluminacion",
  IFCSPACE: "locales",
  IFCSITE: "terreno",
  IFCGEOGRAPHICELEMENT: "terreno",
  IFCOPENINGELEMENT: "aberturas",
  IFCBUILDINGELEMENTPROXY: "genericos",
  IFCPROXY: "genericos",
  IFCELEMENTASSEMBLY: "conjuntos",
};

/** Prefijos de clases de instalaciones (cañerías, conductos, artefactos, tableros…). */
const INSTALACIONES = /^IFC(FLOW|DISTRIBUTION|ENERGYCONVERSION|PIPE|DUCT|CABLE|ELECTRIC|AIRTERMINAL|VALVE|PUMP|FAN|BOILER|TANK|OUTLET|SWITCHING|PROTECTIVEDEVICE|ALARM|SENSOR|UNITARYEQUIPMENT|SPACEHEATER|FIRESUPPRESSION|WASTETERMINAL|STACKTERMINAL|JUNCTIONBOX|COMMUNICATIONSAPPLIANCE|AUDIOVISUAL)/;

export type CategoriaVisor = { clave: string; nombre: string; orden: number };

/** Categoría del navegador para una clase IFC («IFCWALLSTANDARDCASE» → Muros). */
export function categoriaDe(clase: string): CategoriaVisor {
  const c = clase.toUpperCase();
  const grupo = CLASES[c] ?? (INSTALACIONES.test(c) ? "instalaciones" : null);
  if (grupo) return { clave: grupo, ...GRUPOS[grupo] };
  // Clase sin traducir: se muestra tal cual, sin el prefijo IFC.
  const legible = c.replace(/^IFC/, "").toLowerCase();
  return { clave: c, nombre: legible.charAt(0).toUpperCase() + legible.slice(1), orden: 100 };
}

/** Categorías que arrancan ocultas (como en Revit/Autodesk: los locales y los huecos no se ven en 3D). */
export const OCULTAS_AL_INICIO = new Set(["locales", "aberturas"]);
