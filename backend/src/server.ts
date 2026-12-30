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

// 404 handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Central error handler
app.use(errorHandler);

app.listen(env.port, () => {
  console.log(`SocietyMitra API running at http://localhost:${env.port}/api/v1`);
  console.log(`Society: ${env.societyName} | Environment: ${env.nodeEnv}`);
});
