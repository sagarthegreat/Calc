import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The build is one self-contained index.html: double-click it on PC or Mac, no server needed.
export default defineConfig({
  plugins: [viteSingleFile()],
  server: { fs: { allow: ["../.."] } },
  build: { target: "es2022", chunkSizeWarningLimit: 5000 },
});
