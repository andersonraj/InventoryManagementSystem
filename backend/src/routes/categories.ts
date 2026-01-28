import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { parseWithSchema } from '../lib/validation.js';
import { broadcast } from '../lib/ws.js';

function normalizeCategoryName(name: string) {
  return name.trim();
}

export default async function categoryRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: app.authenticate }, async (request, reply) => {
    const query = parseWithSchema(
      z.object({ includeInactive: z.string().optional() }),
      request.query,
      reply
    );

    if (!query) return;

    const includeInactive = query.includeInactive === 'true';
    const canSeeInactive = request.user.role === 'ADMIN' && includeInactive;

    const categories = await prisma.category.findMany({
      where: canSeeInactive ? {} : { isActive: true },
      orderBy: { name: 'asc' }
    });

    reply.send({ categories });
  });

  app.post('/', { preHandler: app.requireAdmin }, async (request, reply) => {
    const body = parseWithSchema(
      z.object({ name: z.string().min(2) }),
      request.body,
      reply
    );

    if (!body) return;

    const name = normalizeCategoryName(body.name);
    const duplicate = await prisma.category.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } }
    });

    if (duplicate) {
      reply.code(409).send({ message: 'Category already exists' });
      return;
    }

    const category = await prisma.category.create({
      data: {
        name,
        createdById: request.user.id,
        isActive: true
      }
    });

    broadcast('category.created', category);

    reply.code(201).send({ category });
  });

  app.patch('/:id', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const body = parseWithSchema(
      z.object({
        name: z.string().min(2).optional(),
        isActive: z.boolean().optional()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const data: { name?: string; isActive?: boolean } = {};

    if (body.name) {
      const name = normalizeCategoryName(body.name);
      const duplicate = await prisma.category.findFirst({
        where: {
          name: { equals: name, mode: 'insensitive' },
          NOT: { id: params.id }
        }
      });

      if (duplicate) {
        reply.code(409).send({ message: 'Category already exists' });
        return;
      }

      data.name = name;
    }

    if (typeof body.isActive === 'boolean') {
      data.isActive = body.isActive;
    }

    const category = await prisma.category.update({
      where: { id: params.id },
      data
    });

    broadcast('category.updated', category);

    reply.send({ category });
  });

  app.patch('/:id/deactivate', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const category = await prisma.category.update({
      where: { id: params.id },
      data: { isActive: false }
    });

    broadcast('category.deactivated', category);

    reply.send({ category });
  });
}
