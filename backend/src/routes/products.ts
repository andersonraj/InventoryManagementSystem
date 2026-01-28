import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { parseWithSchema } from '../lib/validation.js';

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

function buildSearchFilter(search?: string) {
  if (!search) return {};
  const term = search.trim();
  if (!term) return {};

  return {
    OR: [
      { name: { contains: term, mode: 'insensitive' } },
      { sku: { contains: term, mode: 'insensitive' } },
      { barcodes: { some: { code: { contains: term } } } }
    ]
  };
}

async function getStockMap(productIds: string[]) {
  if (productIds.length === 0) return new Map<string, number>();

  const rows = await prisma.transaction.groupBy({
    by: ['productId'],
    where: { productId: { in: productIds } },
    _sum: { qty: true }
  });

  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.productId, row._sum.qty ?? 0);
  }

  return map;
}

async function getBatchSummaryMap(productIds: string[]) {
  if (productIds.length === 0) return new Map<string, { batchCount: number; earliestExpiry: Date | null }>();

  const batches = await prisma.productBatch.findMany({
    where: { productId: { in: productIds } },
    select: { productId: true, expiryDate: true }
  });

  const map = new Map<string, { batchCount: number; earliestExpiry: Date | null }>();

  for (const batch of batches) {
    const current = map.get(batch.productId) ?? { batchCount: 0, earliestExpiry: null };
    current.batchCount += 1;
    if (batch.expiryDate) {
      if (!current.earliestExpiry || batch.expiryDate < current.earliestExpiry) {
        current.earliestExpiry = batch.expiryDate;
      }
    }
    map.set(batch.productId, current);
  }

  return map;
}

type BatchStock = { productId: string; expiryDate: Date | null; stock: number };

async function getBatchStockByProduct(productIds: string[]) {
  const map = new Map<string, BatchStock[]>();
  if (productIds.length === 0) return map;

  const batches = await prisma.productBatch.findMany({
    where: { productId: { in: productIds } },
    select: { id: true, productId: true, expiryDate: true }
  });

  if (batches.length === 0) return map;

  const batchIds = batches.map((batch) => batch.id);
  const stockRows = await prisma.transaction.groupBy({
    by: ['batchId'],
    where: { batchId: { in: batchIds } },
    _sum: { qty: true }
  });

  const stockMap = new Map<string, number>();
  for (const row of stockRows) {
    if (row.batchId) {
      stockMap.set(row.batchId, row._sum.qty ?? 0);
    }
  }

  for (const batch of batches) {
    const entry: BatchStock = {
      productId: batch.productId,
      expiryDate: batch.expiryDate,
      stock: stockMap.get(batch.id) ?? 0
    };
    const existing = map.get(batch.productId) ?? [];
    existing.push(entry);
    map.set(batch.productId, existing);
  }

  return map;
}

function buildProductAlerts(
  product: { lowStockThreshold?: number | null; expiryAlertDays?: number | null },
  stock: number,
  batches: BatchStock[]
) {
  const lowStockThreshold = product.lowStockThreshold ?? null;
  const expiryAlertDays = product.expiryAlertDays ?? null;
  const lowStock = lowStockThreshold !== null && stock <= lowStockThreshold;

  let expirySoon = false;
  let nearestExpiry: Date | null = null;

  if (expiryAlertDays !== null) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cutoff = new Date(today);
    cutoff.setDate(cutoff.getDate() + expiryAlertDays);

    for (const batch of batches) {
      if (!batch.expiryDate || batch.stock <= 0) continue;
      if (!nearestExpiry || batch.expiryDate < nearestExpiry) {
        nearestExpiry = batch.expiryDate;
      }
      if (batch.expiryDate <= cutoff) {
        expirySoon = true;
      }
    }
  }

  return {
    lowStock,
    lowStockThreshold,
    expirySoon,
    expiryAlertDays,
    nearestExpiry: nearestExpiry ? nearestExpiry.toISOString() : null
  };
}

export default async function productRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: app.authenticate }, async (request, reply) => {
    const query = parseWithSchema(
      z.object({
        search: z.string().optional(),
        includeStock: z.string().optional()
      }),
      request.query,
      reply
    );

    if (!query) return;

    const products = await prisma.product.findMany({
      where: buildSearchFilter(query.search),
      orderBy: { createdAt: 'desc' },
      include: {
        category: true,
        barcodes: true
      }
    });

    if (query.includeStock === 'true') {
      const productIds = products.map((product) => product.id);
      const [stockMap, summaryMap, batchStockMap] = await Promise.all([
        getStockMap(productIds),
        getBatchSummaryMap(productIds),
        getBatchStockByProduct(productIds)
      ]);
      const withStock = products.map((product) => ({
        ...product,
        stock: stockMap.get(product.id) ?? 0,
        batchSummary: {
          batchCount: summaryMap.get(product.id)?.batchCount ?? 0,
          earliestExpiry: summaryMap.get(product.id)?.earliestExpiry?.toISOString() ?? null
        },
        alerts: buildProductAlerts(
          product,
          stockMap.get(product.id) ?? 0,
          batchStockMap.get(product.id) ?? []
        )
      }));
      reply.send({ products: withStock });
      return;
    }

    reply.send({ products });
  });

  app.get('/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const product = await prisma.product.findUnique({
      where: { id: params.id },
      include: {
        category: true,
        barcodes: true
      }
    });

    if (!product) {
      reply.code(404).send({ message: 'Product not found' });
      return;
    }

    const stock = await prisma.transaction.aggregate({
      where: { productId: product.id },
      _sum: { qty: true }
    });

    const [summaryMap, batchStockMap] = await Promise.all([
      getBatchSummaryMap([product.id]),
      getBatchStockByProduct([product.id])
    ]);
    const summary = summaryMap.get(product.id);
    const productBatches = batchStockMap.get(product.id) ?? [];

    reply.send({
      product: {
        ...product,
        stock: stock._sum.qty ?? 0,
        batchSummary: {
          batchCount: summary?.batchCount ?? 0,
          earliestExpiry: summary?.earliestExpiry?.toISOString() ?? null
        },
        alerts: buildProductAlerts(
          product,
          stock._sum.qty ?? 0,
          productBatches
        )
      }
    });
  });

  app.get('/:id/batches', { preHandler: app.authenticate }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const product = await prisma.product.findUnique({ where: { id: params.id } });
    if (!product) {
      reply.code(404).send({ message: 'Product not found' });
      return;
    }

    const batches = await prisma.productBatch.findMany({
      where: { productId: params.id },
      orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }]
    });

    if (batches.length === 0) {
      reply.send({ batches: [] });
      return;
    }

    const batchIds = batches.map((batch) => batch.id);
    const stockRows = await prisma.transaction.groupBy({
      by: ['batchId'],
      where: { batchId: { in: batchIds } },
      _sum: { qty: true }
    });

    const stockMap = new Map<string, number>();
    for (const row of stockRows) {
      if (row.batchId) {
        stockMap.set(row.batchId, row._sum.qty ?? 0);
      }
    }

    const withStock = batches.map((batch) => ({
      ...batch,
      stock: stockMap.get(batch.id) ?? 0
    }));

    reply.send({ batches: withStock });
  });

  app.patch('/batches/:id', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const body = parseWithSchema(
      z.object({
        expiryDate: z.string().nullable()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const existing = await prisma.productBatch.findUnique({ where: { id: params.id } });
    if (!existing) {
      reply.code(404).send({ message: 'Batch not found' });
      return;
    }

    let expiryDate: Date | null;
    if (body.expiryDate === null || body.expiryDate.trim() === '') {
      expiryDate = null;
    } else {
      const parsed = parseLocalDateInput(body.expiryDate);
      if (!parsed) {
        reply.code(400).send({ message: 'Invalid expiry date' });
        return;
      }
      expiryDate = parsed;
    }

    const batch = await prisma.productBatch.update({
      where: { id: params.id },
      data: { expiryDate }
    });

    reply.send({ batch });
  });

  app.post('/', { preHandler: app.authenticate }, async (request, reply) => {
    const body = parseWithSchema(
      z.object({
        name: z.string().min(2),
        sku: z.string().optional(),
        categoryId: z.string().uuid().optional(),
        cost: z.number().optional(),
        price: z.number().optional()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const product = await prisma.product.create({
      data: {
        name: body.name.trim(),
        sku: body.sku?.trim() || null,
        categoryId: body.categoryId ?? null,
        cost: body.cost ?? null,
        price: body.price ?? null,
        createdById: request.user.id
      }
    });

    reply.code(201).send({ product });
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
        sku: z.string().optional(),
        categoryId: z.string().uuid().nullable().optional(),
        cost: z.number().nullable().optional(),
        price: z.number().nullable().optional()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const product = await prisma.product.update({
      where: { id: params.id },
      data: {
        name: body.name?.trim(),
        sku: body.sku?.trim(),
        categoryId: body.categoryId === undefined ? undefined : body.categoryId,
        cost: body.cost === undefined ? undefined : body.cost,
        price: body.price === undefined ? undefined : body.price
      }
    });

    reply.send({ product });
  });

  app.patch('/:id/alerts', { preHandler: app.authenticate }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const body = parseWithSchema(
      z.object({
        lowStockThreshold: z.number().int().nonnegative().nullable().optional(),
        expiryAlertDays: z.number().int().nonnegative().nullable().optional()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const product = await prisma.product.update({
      where: { id: params.id },
      data: {
        lowStockThreshold: body.lowStockThreshold,
        expiryAlertDays: body.expiryAlertDays
      }
    });

    reply.send({ product });
  });

  app.delete('/:id', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const existing = await prisma.product.findUnique({ where: { id: params.id } });
    if (!existing) {
      reply.code(404).send({ message: 'Product not found' });
      return;
    }

    await prisma.$transaction([
      prisma.transaction.deleteMany({ where: { productId: params.id } }),
      prisma.barcode.deleteMany({ where: { productId: params.id } }),
      prisma.productBatch.deleteMany({ where: { productId: params.id } }),
      prisma.product.delete({ where: { id: params.id } })
    ]);

    reply.send({ ok: true });
  });
}
