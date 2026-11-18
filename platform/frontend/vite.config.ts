import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

// The release shown beside the logo (package.json "version"): one place for the version of the UI
const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")).version;

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: {
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
