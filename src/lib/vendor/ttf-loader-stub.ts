// Reemplazo de three/examples/jsm/loaders/TTFLoader.js (alias en next.config.ts).
// Desde three r185 ese archivo importa opentype.js desde un CDN, cosa que el bundler no
// resuelve. Lo arrastra @thatopen/components-front (fuentes de anotaciones 2D), que el
// visor no usa: si algo llegara a pedir una fuente TTF, falla con un error claro.
export class TTFLoader {
  load(): never {
    throw new Error("TTFLoader no está disponible en este proyecto.");
  }
  parse(): never {
    throw new Error("TTFLoader no está disponible en este proyecto.");
  }
}
