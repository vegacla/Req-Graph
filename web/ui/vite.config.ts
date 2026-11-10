import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";
import { resolve } from "node:path";

// El visor se compila a web/ui/dist, que sirve el servidor de Req-Graph (src/servidor.ts).
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        login: resolve(import.meta.dirname, "login.html"),
      },
    },
  },
  server: {
    // en desarrollo, la API y el login los atiende el servidor de Req-Graph (`req serve`)
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/p": {
        target: "http://127.0.0.1:3000",
        bypass: (req) => (req.headers.accept?.includes("text/html") ? req.url : undefined),
      },
    },
  },
  test: { environment: "happy-dom", include: ["src/**/*.test.ts", "tests/**/*.test.ts"] },
  lint: { ignorePatterns: ["dist/**", "src/styles/generated/**"] },
  fmt: {
    printWidth: 120,
    semi: true,
    singleQuote: false,
    ignorePatterns: ["dist/**", "node_modules/**", "src/styles/generated/**"],
  },
});
