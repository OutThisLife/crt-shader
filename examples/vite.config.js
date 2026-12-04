import { defineConfig } from 'vite';
import {fileURLToPath} from 'node:url';

export default defineConfig({
  build: {rollupOptions: {input: {
    main: fileURLToPath(new URL('./index.html', import.meta.url)),
    peach: fileURLToPath(new URL('./peach.html', import.meta.url)),
  }}},
  resolve: { dedupe: ['react', 'react-dom', 'three', 'postprocessing', '@react-three/fiber', '@react-three/postprocessing'] },
  server: { host: '127.0.0.1', port: 5193, strictPort: true },
});
