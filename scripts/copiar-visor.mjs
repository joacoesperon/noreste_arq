// Copia a public/ los archivos que se cargan en tiempo de ejecución, con la versión instalada.
// Corre en postinstall.
//   public/visor/: worker de fragments y WASM de web-ifc (visor IFC)
//   public/vendor/: worker de pdf.js (importar listas de precios en PDF)
//   three/examples/jsm/loaders/TTFLoader.js: se le quita el import de opentype.js desde un CDN
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const destino = "public/visor";
mkdirSync(destino, { recursive: true });

for (const [origen, nombre] of [
  ["node_modules/@thatopen/fragments/dist/Worker/worker.mjs", "worker.mjs"],
  ["node_modules/web-ifc/web-ifc.wasm", "web-ifc.wasm"],
  ["node_modules/web-ifc/web-ifc-mt.wasm", "web-ifc-mt.wasm"],
]) {
  copyFileSync(origen, `${destino}/${nombre}`);
}
mkdirSync("public/vendor", { recursive: true });
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "public/vendor/pdf.worker.min.mjs");
console.log("workers y wasm copiados a public/visor y public/vendor");

// Desde three r185, TTFLoader importa opentype.js desde un CDN (el bundler no lo resuelve) y
// @thatopen/components-front lo arrastra para fuentes de anotaciones 2D que el visor no usa.
// Un alias en next.config.ts rompía next/font en el build de Vercel, así que se parchea acá.
const ttf = "node_modules/three/examples/jsm/loaders/TTFLoader.js";
const original = readFileSync(ttf, "utf8");
const parcheado = original.replace(
  /^import opentype from 'https:\/\/cdn\.jsdelivr\.net\/[^']*';$/m,
  "const opentype = { parse() { throw new Error('TTFLoader no está disponible en este proyecto.'); } };"
);
if (parcheado !== original) {
  writeFileSync(ttf, parcheado);
  console.log("TTFLoader de three parcheado (sin opentype.js del CDN)");
}
