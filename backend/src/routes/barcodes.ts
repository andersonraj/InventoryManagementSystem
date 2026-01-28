import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { parseWithSchema } from '../lib/validation.js';

type BatchStock = { expiryDate: Date | null; stock: number };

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

export default async function barcodeRoutes(app: FastifyInstance) {
  app.post('/barcodes', { preHandler: app.authenticate }, async (request, reply) => {
    const body = parseWithSchema(
      z.object({
        code: z.string().min(1),
        productId: z.string().uuid()
      }),
      request.body,
      reply
    );

    if (!body) return;

    const code = body.code.trim();

    const existing = await prisma.barcode.findUnique({ where: { code } });
    if (existing) {
      reply.code(409).send({ message: 'Barcode already assigned' });
      return;
    }

    const barcode = await prisma.barcode.create({
      data: {
        code,
        productId: body.productId
      }
    });

    reply.code(201).send({ barcode });
  });

  app.get('/products/by-barcode/:code', { preHandler: app.authenticate }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ code: z.string().min(1) }),
      request.params,
      reply
    );

    if (!params) return;

    const barcode = await prisma.barcode.findUnique({
      where: { code: params.code },
      include: {
        product: {
          include: {
            category: true,
            barcodes: true
          }
        }
      }
    });

    if (!barcode) {
      reply.code(404).send({ message: 'Barcode not found' });
      return;
    }

    const stock = await prisma.transaction.aggregate({
      where: { productId: barcode.productId },
      _sum: { qty: true }
    });

    const batches = await prisma.productBatch.findMany({
      where: { productId: barcode.productId },
      select: { id: true, expiryDate: true }
    });

    let batchStockMap = new Map<string, number>();
    if (batches.length > 0) {
      const batchIds = batches.map((batch) => batch.id);
      const stockRows = await prisma.transaction.groupBy({
        by: ['batchId'],
        where: { batchId: { in: batchIds } },
        _sum: { qty: true }
      });
      batchStockMap = new Map(
        stockRows.map((row) => [row.batchId ?? '', row._sum.qty ?? 0])
      );
    }

    const batchWithStock: BatchStock[] = batches.map((batch) => ({
      expiryDate: batch.expiryDate,
      stock: batchStockMap.get(batch.id) ?? 0
    }));

    reply.send({
      product: {
        ...barcode.product,
        stock: stock._sum.qty ?? 0,
        alerts: buildProductAlerts(
          barcode.product,
          stock._sum.qty ?? 0,
          batchWithStock
        )
      }
    });
  });
}
