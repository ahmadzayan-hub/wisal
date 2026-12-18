import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// يُبنى داخل موقع وصال تحت /app حتى يُنشر مع الموقع من نفس مشروع Vercel.
export default defineConfig({
  base: '/app/',
  plugins: [react()],
  build: { outDir: '../wisal-web/app', emptyOutDir: true, sourcemap: false },
});
