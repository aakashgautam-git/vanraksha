import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { apiRouter } from './routes/index.js';

/** Builds the Express app without starting it, so tests can drive it with supertest. */
export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    helmet({
      // Allow the React dev server (another origin) to display uploaded photos.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          // Basemap tiles (OSM, Esri, CARTO, OpenTopoMap, EOX Sentinel-2 cloudless), Sentinel-1/2 crops
          // from Planetary Computer; photo previews are blob: URLs.
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://*.tile.openstreetmap.org',
            'https://server.arcgisonline.com',
            'https://*.basemaps.cartocdn.com',
            'https://*.tile.opentopomap.org',
            'https://tiles.maps.eox.at',
            'https://planetarycomputer.microsoft.com',
          ],
        },
      },
    }),
  );
  app.use(cors({ origin: env.clientOrigins }));
  app.use(express.json({ limit: '100kb' }));
  if (!env.isTest) app.use(morgan(env.isProduction ? 'combined' : 'dev'));

  app.use('/uploads', express.static(env.uploadDir, { maxAge: '7d', index: false }));
  app.use('/api', apiRouter);
  app.use('/api', notFound);

  // In production one Node process serves both the API and the built React app.
  if (env.isProduction && fs.existsSync(env.clientDist)) {
    app.use(express.static(env.clientDist));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(env.clientDist, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
