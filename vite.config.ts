import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // GitHub Pages serves project sites from /<repository-name>/.
  // Keep the root path for local development and preview.
  base: process.env.GITHUB_ACTIONS === "true" ? "/geo-assess-web-react/" : "/",
  plugins: [react()],
});
