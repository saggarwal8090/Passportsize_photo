import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import deployment from "./vercel.json";
const headers = Object.fromEntries(
  deployment.headers[0].headers.map((h) => [h.key, h.value]),
);
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true, headers },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-easy-crop"],
          pdf: ["jspdf"],
        },
      },
    },
  },
});
