import { defineConfig } from 'vite';

// O front importa arquivos de fora de front/: design/ (tokens e componentes),
// conteudo/ (questionário e catálogo, no modo demonstração) e docs/exemplos/.
export default defineConfig({
  server: {
    port: 5173,
    fs: { allow: ['..'] },
  },
});
