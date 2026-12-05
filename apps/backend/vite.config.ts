import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      "~": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 4001,
  },
  base: "/",
  build: {
    outDir: "build",
    // Oldest supported browsers: query-string uses the regular-expression `v` flag, which these versions added
    target: ["chrome112", "edge112", "firefox116", "safari17"],
  },
  plugins: [react()],
});
