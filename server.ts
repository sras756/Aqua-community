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
import { apiV1Routes } from './server/routes/apiV1Routes.ts';
import { adminApiKeysRoutes } from './server/routes/adminApiKeysRoutes.ts';
import { docsRoutes } from './server/routes/docsRoutes.ts';
import { newsletterRoutes } from './server/routes/newsletterRoutes.ts';
import { mangaRoutes } from './server/routes/mangaRoutes.ts';
import { publicSystemRoutes } from './server/routes/publicSystemRoutes.ts';
import { adsRoutes } from './server/routes/adsRoutes.ts';
import { walletRoutes } from './server/routes/walletRoutes.ts';
import { paymentRoutes } from './server/routes/paymentRoutes.ts';
import { libraryImportRoutes } from './server/routes/libraryImportRoutes.ts';
import { connectorRoutes } from './server/routes/connectorRoutes.ts';
import { collectionRoutes } from './server/routes/collectionRoutes.ts';

dotenv.config();

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (req, res, next) => {
    // /api/v1 enforces its own strict explicit CORS allowlist via corsApiV1.
    if (req.path.startsWith('/v1')) {
      return next();
    }
    const origin = req.headers.origin;
    if (origin) {
      const configuredOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
      const allowed =
        origin === configuredOrigin ||
        origin === 'https://gen-lang-client-0405170912.web.app' ||
        origin === 'https://gen-lang-client-0405170912.firebaseapp.com' ||
        /^https:\/\/[a-z0-9-]+\.(github\.io|vercel\.app|pages\.dev|netlify\.app)$/i.test(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, X-Google-Access-Token, X-Google-Wallet-Token, X-GitHub-Session, X-File-Name',
        );
      }
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aqua-community' });
  });

  app.use('/auth', githubAuthCallbackRoutes);

  app.use('/api', aiRoutes);
  app.use('/api', newspaperRoutes);
  app.use('/api', githubApiRoutes);
  app.use('/api', devToolsRoutes);
  app.use('/api', newsletterRoutes);
  app.use('/api', mangaRoutes);
  app.use('/api', libraryImportRoutes);
  app.use('/api', connectorRoutes);
  app.use('/api', collectionRoutes);
  app.use('/api', publicSystemRoutes);
  app.use('/api', adsRoutes);
  app.use('/api', walletRoutes);
  app.use('/api', paymentRoutes);
  app.use('/api', communityRoutes);
  app.use('/api', socialRoutes);
  app.use('/api', messagingRoutes);
  app.use('/api', docsRoutes);
  app.use('/api', apiV1Routes);
  app.use('/api', adminApiKeysRoutes);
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
