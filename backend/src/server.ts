import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { prisma } from './lib/prisma.js';
import { initWebSocket } from './lib/ws.js';
import authRoutes from './routes/auth.js';
import adminUserRoutes from './routes/adminUsers.js';
import adminExportsRoutes from './routes/adminExports.js';
import categoryRoutes from './routes/categories.js';
import productRoutes from './routes/products.js';
import barcodeRoutes from './routes/barcodes.js';
import transactionRoutes from './routes/transactions.js';
import incidentRoutes from './routes/incidents.js';

function getHttpsConfig() {
  const keyPath = process.env.SSL_KEY_PATH;
  const certPath = process.env.SSL_CERT_PATH;

  if (!keyPath || !certPath) {
    return null;
  }

  return {
    key: readFileSync(path.resolve(keyPath)),
    cert: readFileSync(path.resolve(certPath))
  };
}

export async function buildServer() {
  const httpsConfig = getHttpsConfig();
  const app = Fastify({
    logger: true,
    ...(httpsConfig ? { https: httpsConfig } : {})
  });

  const rawCors = process.env.CORS_ORIGIN?.trim();
  const corsOrigin = !rawCors || rawCors.toLowerCase() === 'auto' || rawCors === '*'
    ? true
    : rawCors.split(',').map((origin) => origin.trim()).filter(Boolean);

  await app.register(cors, {
    origin: corsOrigin,
    credentials: true
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET ?? 'change_me'
  });

  await app.register(multipart, {
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  const uploadDir = process.env.UPLOAD_DIR ?? 'uploads';
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  await app.register(fastifyStatic, {
    root: path.join(__dirname, '..', uploadDir),
    prefix: '/uploads/'
  });

  app.decorate('authenticate', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (error) {
      reply.code(401).send({ message: 'Unauthorized' });
    }
  });

  app.decorate('requireAdmin', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (error) {
      reply.code(401).send({ message: 'Unauthorized' });
      return;
    }

    if (request.user.role !== 'ADMIN') {
      reply.code(403).send({ message: 'Forbidden' });
    }
  });

  app.get('/health', async () => ({ ok: true }));

  await app.register(authRoutes);
  await app.register(adminUserRoutes, { prefix: '/admin' });
  await app.register(adminExportsRoutes, { prefix: '/admin' });
  await app.register(categoryRoutes, { prefix: '/categories' });
  await app.register(productRoutes, { prefix: '/products' });
  await app.register(barcodeRoutes);
  await app.register(transactionRoutes, { prefix: '/transactions' });
  await app.register(incidentRoutes, { prefix: '/incidents' });

  app.addHook('onReady', async () => {
    initWebSocket(app.server);
  });

  app.addHook('onClose', async () => {
    await prisma.$disconnect();
  });

  return app;
}
