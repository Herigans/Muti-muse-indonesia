import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// Port tetap 1420 adalah konvensi Tauri (lihat src-tauri/tauri.conf.json).
export default defineConfig({
  plugins: [react()], clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: { target: "es2022", sourcemap: false },
});
