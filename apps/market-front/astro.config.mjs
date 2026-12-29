// @ts-check
import { defineConfig } from "astro/config";
import vue from "@astrojs/vue";
import tailwindcss from "@tailwindcss/vite";

// Una web aparte, con su cabecera y su SEO. Los estilos, la sesión y algunas piezas se importan de accounts
// con "@/" (ver tsconfig.json): así se ven igual sin tenerlos dos veces.

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL,
  output: "static",
  trailingSlash: "never",
  build: { format: "file" },
  integrations: [vue()],
  vite: {
    plugins: [tailwindcss()],
    // Un solo Vue, aunque parte del código venga de accounts-front
    resolve: { dedupe: ["vue"] },
  },
});
