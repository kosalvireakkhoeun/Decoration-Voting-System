import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import ui from '@nuxt/ui/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('../', import.meta.url)), '');
  const target = `http://127.0.0.1:${env.PORT || 3000}`;
  return {
    plugins: [vue(), ui()],
    server: { host: true, proxy: { '/api': { target }, '/uploads': { target } } }
  };
});
