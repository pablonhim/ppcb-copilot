import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    open: true,
    /* A part-finished browser download landing in this folder took the whole dev
       server down: Windows keeps those files locked, so the watcher hit EBUSY
       and the process exited. Downloads and temp files are never inputs to the
       build, so there is no reason to watch them. */
    watch: {
      ignored: [
        "**/*.crdownload",
        "**/*.part",
        "**/*.partial",
        "**/*.tmp",
        "**/Unconfirmed*",
        "**/~$*",
        "**/dist-ssr/**",
      ],
    },
  },
});
