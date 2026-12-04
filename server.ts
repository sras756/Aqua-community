import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { setupWebSocketServer } from './server/ws.ts';
import { communityRoutes } from './server/routes/communityRoutes.ts';
import { socialRoutes } from './server/routes/socialRoutes.ts';
import { messagingRoutes } from './server/routes/messagingRoutes.ts';
import { userAdminRoutes } from './server/routes/userAdminRoutes.ts';
import { aiRoutes } from './server/routes/aiRoutes.ts';
import { githubApiRoutes, githubAuthCallbackRoutes } from './server/routes/githubRoutes.ts';
import newspaperRoutes from './server/routes/newspaperRoutes.ts';
import { devToolsRoutes } from './server/routes/devToolsRoutes.ts';

dotenv.config();

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aqua-community' });
  });

  app.use('/auth', githubAuthCallbackRoutes);

  app.use('/api', aiRoutes);
  app.use('/api', newspaperRoutes);
  app.use('/api', githubApiRoutes);
  app.use('/api', devToolsRoutes);
  app.use('/api', communityRoutes);
  app.use('/api', socialRoutes);
  app.use('/api', messagingRoutes);
  app.use('/api', userAdminRoutes);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const server = http.createServer(app);
  setupWebSocketServer(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing');
      }
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aqua Community server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Aqua Community server:', err);
  process.exit(1);
});
