import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Port 3000 matches the backend's default CORS origin (app.cors.allowed-origins).
// In dev, /api is proxied to the Spring backend so the browser sees one origin.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 3000,
    proxy: { "/api": { target: process.env.VITE_API_PROXY ?? "http://localhost:8080", changeOrigin: true } },
  },
  build: {
    // The lazily-loaded 3D scene chunk (three.js + r3f) is intentionally large.
    chunkSizeWarningLimit: 1200,
  },
});
