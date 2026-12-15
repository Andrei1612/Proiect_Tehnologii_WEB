import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { models as defaultModels } from './models/index.js';
import authRoutes from './routes/authRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import productRoutes from './routes/productRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import { postDeliveryWebhook } from './controllers/deliveryController.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp(options = {}) {
  const app = express();

  app.locals.models = options.models || defaultModels;
  app.locals.delivery = { ...env, ...options.delivery };

  const rawOrigins = options.corsOrigin || env.corsOrigin;
  const allowedOrigins = String(rawOrigins)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.post('/api/webhooks/delivery', express.raw({ type: 'application/json' }), postDeliveryWebhook);
  app.use(express.json({ limit: '1mb' }));

  const healthHandler = (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'marketplace-backend',
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  app.use('/api/auth', authRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
