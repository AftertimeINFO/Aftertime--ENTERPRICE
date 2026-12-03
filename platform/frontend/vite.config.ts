import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

// The release shown beside the logo (package.json "version"): one place for the version of the UI
const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")).version;

// 1.87.0: external plugins - their frontend/ is built in. In Docker the folder is ./external-plugins (copied from the
// build context «plugins» of compose.yaml), in development AFTERTIME_PLUGINS_DIR (the host folder of the clones). A plugin
// imports React and the API of Aftertime (`@aftertime/host`) from this build, not from node_modules of its own.
const here = path.dirname(fileURLToPath(import.meta.url));
const externalPlugins = path.resolve(process.env.AFTERTIME_PLUGINS_DIR || path.join(here, "external-plugins"));
if (!existsSync(externalPlugins)) mkdirSync(externalPlugins, { recursive: true });

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: {
      "@external-plugins": externalPlugins,
      "@aftertime/host": path.join(here, "src/plugins/host.ts"),
    },
    dedupe: ["react", "react-dom"],
  },
  server: {
    fs: { allow: [here, externalPlugins] },
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
