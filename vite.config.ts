import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** 개발 서버 하나로 화면과 API를 함께 켠다. */
const api: Plugin = {
  name: 'quote-api',
  apply: (_, env) => env.command === 'serve' && env.mode === 'development',
  async configureServer(server) {
    const { Service } = await import('./core/service.ts');
    const { createApi } = await import('./server/api.ts');
    const { sqliteStore } = await import('./server/db.ts');
    const handle = createApi(new Service(sqliteStore(process.env.DB_FILE ?? 'data/quotes.db')));
    server.middlewares.use((req, res, next) => {
      handle(req, res).then((done) => done || next(), next);
    });
  },
};

export default defineConfig({ plugins: [react(), api] });
