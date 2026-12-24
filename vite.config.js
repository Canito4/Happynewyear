import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas: funciona en usuario.github.io/<repo>/ sin configurar nada.
  base: './',
  build: { chunkSizeWarningLimit: 700 },
});
