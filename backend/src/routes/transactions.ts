import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { parseWithSchema } from '../lib/validation.js';
import { broadcast } from '../lib/ws.js';

function parseLocalDateInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export default async function transactionRoutes(app: FastifyInstance) {
  app.post('/', { preHandler: app.authenticate }, async (request, reply) => {
    const body = parseWithSchema(
      z.object({
        productId: z.string().uuid(),
        batchId: z.string().uuid().optional(),
        expiryDate: z.string().optional(),
        qty: z.number().int(),
        kind: z.enum(['IN', 'OUT', 'ADJUST']),
        note: z.string().optional()
      }),
      request.body,
      reply
    );

    if (!body) return;

    if (body.qty === 0) {
      reply.code(400).send({ message: 'Quantity cannot be zero' });
      return;
    }

    const product = await prisma.product.findUnique({ where: { id: body.productId } });
    if (!product) {
      reply.code(404).send({ message: 'Product not found' });
      return;
    }

    let qty = body.qty;
    if (body.kind === 'IN') {
      qty = Math.abs(body.qty);
    }
    if (body.kind === 'OUT') {
      qty = -Math.abs(body.qty);
    }

    const expiryDateRaw = body.expiryDate?.trim();
    const expiryDate = expiryDateRaw ? parseLocalDateInput(expiryDateRaw) : null;
    if (expiryDateRaw && !expiryDate) {
      reply.code(400).send({ message: 'Invalid expiry date' });
      return;
    }

    let batchId = body.batchId;

    if (body.kind === 'IN') {
      if (!batchId) {
        const existingBatch = await prisma.productBatch.findFirst({
          where: { productId: body.productId, expiryDate },
          orderBy: { createdAt: 'asc' }
        });

        if (existingBatch) {
          batchId = existingBatch.id;
        } else {
          const batch = await prisma.productBatch.create({
            data: {
              productId: body.productId,
              expiryDate
            }
          });
          batchId = batch.id;
        }
      }
    } else {
      if (!batchId) {
        reply.code(400).send({ message: 'Batch is required for outbound and adjustments.' });
        return;
      }
    }

    if (batchId) {
      const batch = await prisma.productBatch.findUnique({ where: { id: batchId } });
      if (!batch || batch.productId !== body.productId) {
        reply.code(400).send({ message: 'Invalid batch selected.' });
        return;
      }
    }

    const transaction = await prisma.transaction.create({
      data: {
        productId: body.productId,
        batchId: batchId ?? null,
        qty,
        kind: body.kind,
        note: body.note?.trim() || null,
        userId: request.user.id
      },
      include: {
        product: true,
        batch: true,
        user: { select: { id: true, username: true, role: true } }
      }
    });

    broadcast('transaction.created', transaction);

    reply.code(201).send({ transaction });
  });

  app.get('/', { preHandler: app.authenticate }, async (request, reply) => {
    const query = parseWithSchema(
      z.object({
        userId: z.string().uuid().optional(),
        productId: z.string().uuid().optional(),
        kind: z.enum(['IN', 'OUT', 'ADJUST']).optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        limit: z.coerce.number().int().optional(),
        offset: z.coerce.number().int().optional()
      }),
      request.query,
      reply
    );

    if (!query) return;

    const where: {
      userId?: string;
      productId?: string;
      kind?: 'IN' | 'OUT' | 'ADJUST';
      createdAt?: { gte?: Date; lte?: Date };
    } = {};

    const isAdmin = request.user.role === 'ADMIN';

    if (isAdmin && query.userId) {
      where.userId = query.userId;
    }

    if (!isAdmin) {
      where.userId = request.user.id;
    }

    if (query.productId) {
      where.productId = query.productId;
    }

    if (query.kind) {
      where.kind = query.kind;
    }

    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) {
        where.createdAt.gte = new Date(query.from);
      }
      if (query.to) {
        where.createdAt.lte = new Date(query.to);
      }
    }

    const transactions = await prisma.transaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 200,
      skip: query.offset ?? 0,
      include: {
        product: true,
        batch: true,
        user: { select: { id: true, username: true, role: true } }
      }
    });

    reply.send({ transactions });
  });
}
