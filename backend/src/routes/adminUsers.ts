import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../lib/auth.js';
import { parseWithSchema } from '../lib/validation.js';

export default async function adminUserRoutes(app: FastifyInstance) {
  app.get('/users', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true
      }
    });

    reply.send({ users });
  });

  app.post('/users', { preHandler: app.requireAdmin }, async (request, reply) => {
    const body = parseWithSchema(
      z.object({
        username: z.string().min(3),
        password: z.string().min(6),
        role: z.enum(['ADMIN', 'STAFF'])
      }),
      request.body,
      reply
    );

    if (!body) return;

    const username = body.username.trim();
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      reply.code(409).send({ message: 'Username already exists' });
      return;
    }

    const passwordHash = await hashPassword(body.password);

    const user = await prisma.user.create({
      data: {
        username,
        passwordHash,
        role: body.role,
        isActive: true
      },
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true
      }
    });

    reply.code(201).send({ user });
  });

  app.patch('/users/:id', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const body = parseWithSchema(
      z.object({
        password: z.string().min(6).optional(),
        isActive: z.boolean().optional(),
        role: z.enum(['ADMIN', 'STAFF']).optional()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const data: { passwordHash?: string; isActive?: boolean; role?: 'ADMIN' | 'STAFF' } = {};

    if (body.password) {
      data.passwordHash = await hashPassword(body.password);
    }

    if (typeof body.isActive === 'boolean') {
      data.isActive = body.isActive;
    }

    if (body.role) {
      data.role = body.role;
    }

    const user = await prisma.user.update({
      where: { id: params.id },
      data,
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true
      }
    });

    reply.send({ user });
  });

  app.delete('/users/:id', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    if (params.id === request.user.id) {
      reply.code(400).send({ message: 'You cannot delete your own account.' });
      return;
    }

    const target = await prisma.user.findUnique({
      where: { id: params.id },
      select: { id: true, role: true, isActive: true }
    });

    if (!target) {
      reply.code(404).send({ message: 'User not found' });
      return;
    }

    if (target.role === 'ADMIN') {
      const activeAdmins = await prisma.user.count({
        where: { role: 'ADMIN', isActive: true }
      });
      if (activeAdmins <= 1) {
        reply.code(409).send({ message: 'At least one active admin is required.' });
        return;
      }
    }

    const products = await prisma.product.findMany({
      where: { createdById: params.id },
      select: { id: true }
    });
    const productIds = products.map((product) => product.id);

    const categories = await prisma.category.findMany({
      where: { createdById: params.id },
      select: { id: true }
    });
    const categoryIds = categories.map((category) => category.id);

    const operations = [];

    if (categoryIds.length > 0) {
      operations.push(
        prisma.product.updateMany({
          where: { categoryId: { in: categoryIds } },
          data: { categoryId: null }
        })
      );
    }

    operations.push(
      prisma.incidentPhoto.deleteMany({ where: { incident: { createdById: params.id } } })
    );
    operations.push(prisma.incident.deleteMany({ where: { createdById: params.id } }));

    const transactionFilters: { OR: Array<{ userId?: string; productId?: { in: string[] } }> } = {
      OR: [{ userId: params.id }]
    };

    if (productIds.length > 0) {
      transactionFilters.OR.push({ productId: { in: productIds } });
    }

    operations.push(prisma.transaction.deleteMany({ where: transactionFilters }));

    if (productIds.length > 0) {
      operations.push(prisma.barcode.deleteMany({ where: { productId: { in: productIds } } }));
      operations.push(prisma.productBatch.deleteMany({ where: { productId: { in: productIds } } }));
      operations.push(prisma.product.deleteMany({ where: { id: { in: productIds } } }));
    }

    if (categoryIds.length > 0) {
      operations.push(prisma.category.deleteMany({ where: { id: { in: categoryIds } } }));
    }

    operations.push(prisma.user.delete({ where: { id: params.id } }));

    await prisma.$transaction(operations);

    reply.send({ ok: true });
  });
}
