import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
    server: {
      // BACKEND HANDOFF: point these namespaces at the Node.js API during local development.
      // Keep the frontend service paths relative so the same React code works in dev and production.
      proxy: {
        "/auth": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/accounts": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/debts": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/choir": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/documents": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/music": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/notifications": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/analytics": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/api/chatbot": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/voice-notes": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/receipts": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/audit-logs": { target: "http://127.0.0.1:4000", changeOrigin: true },
        "/birthdays": { target: "http://127.0.0.1:4000", changeOrigin: true },
      },
    },
  },
});
