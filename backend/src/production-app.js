import express from 'express';
import { existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { createApp } from './app.js';

export function createProductionApp(pool, { webDirectory, trustProxy = 0, ...apiOptions }) {
  const directory = resolve(webDirectory);
  const index = resolve(directory, 'index.html');
  if (!existsSync(index)) throw new Error('Build the Roomie web app before starting production.');
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });
  const api = createApp(pool, apiOptions);
  api.set('trust proxy', trustProxy);
  app.use('/api', api);
  app.use(express.static(directory, {
    dotfiles: 'deny',
    setHeaders(res, path) {
      // Expo's hashed JS bundles can be cached; HTML must pick up new deployments.
      res.set('Cache-Control', path.includes('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
  app.use((req, res) => {
    // Route reloads return the SPA. Missing files and API routes remain real 404s.
    if (['GET', 'HEAD'].includes(req.method) && req.accepts('html') && !extname(req.path) && !req.path.startsWith('/.')) {
      res.set('Cache-Control', 'no-cache');
      return res.sendFile(index);
    }
    res.status(404).json({ error: 'Not found.' });
  });
  return app;
}
