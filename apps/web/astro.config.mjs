// @ts-check
import { defineConfig } from "astro/config";
import vue from "@astrojs/vue";
import tailwindcss from "@tailwindcss/vite";
import svgLoader from "vite-svg-loader";

// Full static: es lo que necesita GitHub Pages (ni SSR ni API routes).
// Las islas Vue hacen fetch al api en el navegador; los parámetros de las
// páginas "dinámicas" (jugador, partido, semana...) van por query string y
// se leen en cliente.
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL,
  output: "static",
  trailingSlash: "never",
  // El equipo de la semana ya no existe: los enlaces viejos llevan al del mes
  redirects: { "/totw": "/totm" },
  build: {
    // /jugador.html en vez de /jugador/index.html: GitHub Pages sirve /jugador sin redirección con barra final
    format: "file",
  },
  integrations: [
    vue({
      appEntrypoint: "./src/vueapp.ts",
      template: {
        transformAssetUrls: {
          includeAbsolute: false,
        },
        // Web components del calendario (cally): Vue no debe resolverlos como componentes
        compilerOptions: { isCustomElement: (tag) => tag.startsWith("calendar-") },
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss(), svgLoader({ defaultImport: "url" })],
    build: {
      // Lightning CSS mete animation-timeline dentro del shorthand `animation` (inválido en Chrome) y rompe
      // las animaciones por scroll del index; esbuild no toca esas propiedades.
      cssMinify: "esbuild",
    },
  },
});
