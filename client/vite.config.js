import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import ui from '@nuxt/ui/vite';

export default defineConfig(({ mode }) => {
  if (mode === 'production') {
    const value = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL;
    const url = URL.parse(value ?? '');
    if (!url || url.protocol !== 'https:' || ![url.origin, `${url.origin}/`].includes(value)) {
      throw new Error('Set VITE_API_BASE_URL to the HTTPS Render origin before building.');
    }
  }
  return { plugins: [vue(), ui({ dts: false })], server: { host: true, port: 5173, strictPort: true } };
});
