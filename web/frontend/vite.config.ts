import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Both builds are committed, so hosting needs no Node step: web/static for the server,
// and docs/ (mode "pages") for GitHub Pages. docs/ also holds other files, so it is not emptied.
export default defineConfig(({ mode }) => ({
  base: mode === "pages" ? "/consumer-review-rag/" : "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: mode === "pages" ? { outDir: "../../docs", emptyOutDir: false } : { outDir: "../static", emptyOutDir: true },
  server: { proxy: { "/api": "http://localhost:8000" } },
}));
