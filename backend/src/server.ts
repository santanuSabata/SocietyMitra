import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import apiRoutes from './routes';
import { errorHandler } from './middleware/errorHandler';

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: false,
    frameguard: false,
  })
);
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Static uploaded files
app.use('/uploads', express.static(env.uploadDir));

// Mount versioned REST API
app.use('/api/v1', apiRoutes);

// 404 handler for API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Serve built React frontend (single-process mode)
const frontendDistDir = path.join(env.projectRoot, 'frontend', 'dist');
if (fs.existsSync(frontendDistDir)) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      next();
      return;
    }
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

// Central error handler
app.use(errorHandler);

app.listen(env.port, '0.0.0.0', () => {
  console.log(`SocietyMitra running at http://0.0.0.0:${env.port} (API: /api/v1)`);
  console.log(`Society: ${env.societyName} | Environment: ${env.nodeEnv}`);
});
