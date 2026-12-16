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
    port: 5177,
    strictPort: true,
    // en desarrollo, la API y el login los atiende el servidor de Req-Graph (`req serve`)
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8020",
        changeOrigin: true,
        configure: (proxy) => proxy.on("proxyReq", (proxyReq) => proxyReq.setHeader("origin", "http://127.0.0.1:8020")),
      },
      "/p": {
        target: "http://127.0.0.1:8020",
        changeOrigin: true,
        configure: (proxy) => proxy.on("proxyReq", (proxyReq) => proxyReq.setHeader("origin", "http://127.0.0.1:8020")),
        // Solo las navegaciones a la raíz del proyecto las sirve Vite (SPA).
        // Las rutas /api deben llegar siempre al backend aunque el cliente pida HTML.
        bypass: (req) =>
          req.headers.accept?.includes("text/html") && /^\/p\/[^/]+\/[^/]+\/?(?:\?.*)?$/.test(req.url ?? "")
            ? req.url
            : undefined,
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
