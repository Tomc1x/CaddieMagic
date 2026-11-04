import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "@design": path.resolve(import.meta.dirname, "../design") } },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    restoreMocks: true,
    testTimeout: 20000,
  },
  server: {
    fs: { allow: [".."] },
    // Même origine que Django : cookies de session et CSRF sans configuration CORS.
    proxy: {
      // xfwd : transmet l'hôte d'origine (X-Forwarded-Host), requis par la vérification CSRF de Django.
      "/api": { target: "http://127.0.0.1:8000", xfwd: true },
      "/admin": { target: "http://127.0.0.1:8000", xfwd: true },
    },
  },
});
