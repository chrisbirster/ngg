import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  root: "arcade",
  plugins: [solid(), tailwind()],
  build: { outDir: "../.build/arcade", emptyOutDir: true, target: "es2022" }
});
