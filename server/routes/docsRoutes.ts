import { Router } from 'express';
import { buildOpenApiV1Spec } from '../openapi/v1Spec.ts';

export const docsRoutes = Router();

docsRoutes.get('/openapi.json', (req, res) => {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const origin =
    configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)
      ? configured
      : `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

  res.json(buildOpenApiV1Spec(origin));
});

docsRoutes.get('/docs', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Aqua Community REST API v1 — Swagger Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    body { margin: 0; background: #f8fafc; }
    .topbar { display: none; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: '/api/openapi.json',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis],
        layout: 'BaseLayout',
      });
    };
  </script>
</body>
</html>`);
});
