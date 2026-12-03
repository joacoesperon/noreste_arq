import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  turbopack: {
    resolveAlias: {
      // three r185+ importa opentype.js desde un CDN en TTFLoader; @thatopen/components-front
      // lo carga para fuentes de anotaciones que el visor no usa (ver el stub).
      "three/examples/jsm/loaders/TTFLoader.js": "./src/lib/vendor/ttf-loader-stub.ts",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
};

export default nextConfig;
