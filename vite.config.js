import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function portfolioApiPlugin() {
  return {
    name: 'portfolio-express-api',
    async configureServer(server) {
      const { app } = await import('./server.js');
      const { initializeContentStore } = await import('./server/content-store.js');
      await initializeContentStore();
      server.middlewares.use((request, response, next) => {
        if (
          request.url?.startsWith('/api/')
          || request.url?.startsWith('/manus-storage/')
          || request.url === '/healthz'
          || request.url === '/robots.txt'
          || request.url === '/sitemap.xml'
        ) {
          return app(request, response, next);
        }
        return next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), portfolioApiPlugin()],
  server: { host: '0.0.0.0', port: 3000, strictPort: true },
  preview: { host: '0.0.0.0', port: 3000, strictPort: true },
});
