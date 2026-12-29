import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  root: "arcade",
  plugins: [solid(), tailwind()],
  // Keep styles for all three lazy game bundles in the initial stylesheet.
  build: { cssCodeSplit: false, outDir: "../.build/arcade", emptyOutDir: true, target: "es2022" }
});
