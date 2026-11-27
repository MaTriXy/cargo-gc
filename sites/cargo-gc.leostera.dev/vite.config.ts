import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare({ inspectorPort: Number(process.env.INSPECTOR_PORT ?? 9296) })],
  build: { sourcemap: true },
  server: { port: Number(process.env.PORT ?? 8796), strictPort: true, fs: { allow: ['../..'] } },
});
