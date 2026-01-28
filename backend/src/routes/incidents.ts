import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { parseWithSchema } from '../lib/validation.js';
import { broadcast } from '../lib/ws.js';
import { createWriteStream } from 'fs';
import { mkdir, unlink } from 'fs/promises';
import path from 'path';
import { pipeline } from 'stream/promises';
import { randomUUID } from 'crypto';

const incidentTypeSchema = z.enum(['DAMAGE', 'MISSING', 'OTHER']);

async function ensureUploadDir(uploadDir: string) {
  await mkdir(uploadDir, { recursive: true });
}

export default async function incidentRoutes(app: FastifyInstance) {
  app.post('/', { preHandler: app.authenticate }, async (request, reply) => {
    const body = parseWithSchema(
      z.object({
        type: incidentTypeSchema.optional(),
        note: z.string().min(2)
      }),
      request.body,
      reply
    );

    if (!body) return;

    const incident = await prisma.incident.create({
      data: {
        type: body.type ?? null,
        note: body.note.trim(),
        createdById: request.user.id
      },
      include: { createdBy: { select: { id: true, username: true } } }
    });

    broadcast('incident.created', incident);

    reply.code(201).send({ incident });
  });

  app.post('/:id/photos', { preHandler: app.authenticate }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const incident = await prisma.incident.findUnique({ where: { id: params.id } });
    if (!incident) {
      reply.code(404).send({ message: 'Incident not found' });
      return;
    }

    if (request.user.role !== 'ADMIN' && incident.createdById !== request.user.id) {
      reply.code(403).send({ message: 'Forbidden' });
      return;
    }

    const file = await request.file();
    if (!file) {
      reply.code(400).send({ message: 'File required' });
      return;
    }

    const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads');
    await ensureUploadDir(uploadDir);

    const extension = path.extname(file.filename) || '';
    const filename = `${randomUUID()}${extension}`;
    const filePath = path.join(uploadDir, filename);

    await pipeline(file.file, createWriteStream(filePath));

    const record = await prisma.incidentPhoto.create({
      data: {
        incidentId: incident.id,
        filePath: `/uploads/${filename}`,
        mimeType: file.mimetype
      }
    });

    reply.code(201).send({ photo: record });
  });

  app.get('/', { preHandler: app.authenticate }, async (request, reply) => {
    const query = parseWithSchema(
      z.object({
        status: z.enum(['OPEN', 'IN_REVIEW', 'CLOSED']).optional(),
        createdById: z.string().uuid().optional(),
        from: z.string().optional(),
        to: z.string().optional()
      }),
      request.query,
      reply
    );

    if (!query) return;

    const where: {
      status?: 'OPEN' | 'IN_REVIEW' | 'CLOSED';
      createdById?: string;
      createdAt?: { gte?: Date; lte?: Date };
    } = {};

    const isAdmin = request.user.role === 'ADMIN';
    if (isAdmin && query.createdById) {
      where.createdById = query.createdById;
    }

    if (!isAdmin) {
      where.createdById = request.user.id;
    }

    if (query.status) {
      where.status = query.status;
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

    const incidents = await prisma.incident.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        photos: true,
        createdBy: { select: { id: true, username: true } }
      }
    });

    reply.send({ incidents });
  });

  app.get('/summary', { preHandler: app.authenticate }, async (request, reply) => {
    const query = parseWithSchema(
      z.object({
        limit: z.coerce.number().int().min(1).max(200).optional()
      }),
      request.query,
      reply
    );

    if (!query) return;

    const incidents = await prisma.incident.findMany({
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
      include: {
        photos: { take: 1, orderBy: { createdAt: 'asc' } },
        createdBy: { select: { id: true, username: true } }
      }
    });

    reply.send({ incidents });
  });

  app.get('/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const incident = await prisma.incident.findUnique({
      where: { id: params.id },
      include: {
        photos: true,
        createdBy: { select: { id: true, username: true } }
      }
    });

    if (!incident) {
      reply.code(404).send({ message: 'Incident not found' });
      return;
    }

    if (request.user.role !== 'ADMIN' && incident.createdById !== request.user.id) {
      reply.code(403).send({ message: 'Forbidden' });
      return;
    }

    reply.send({ incident });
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
        status: z.enum(['OPEN', 'IN_REVIEW', 'CLOSED'])
      }),
      request.body,
      reply
    );

    if (!body) return;

    const incident = await prisma.incident.update({
      where: { id: params.id },
      data: { status: body.status }
    });

    reply.send({ incident });
  });

  app.delete('/:id', { preHandler: app.requireAdmin }, async (request, reply) => {
    const params = parseWithSchema(
      z.object({ id: z.string().uuid() }),
      request.params,
      reply
    );

    if (!params) return;

    const incident = await prisma.incident.findUnique({
      where: { id: params.id },
      include: { photos: true }
    });

    if (!incident) {
      reply.code(404).send({ message: 'Incident not found' });
      return;
    }

    await prisma.$transaction([
      prisma.incidentPhoto.deleteMany({ where: { incidentId: params.id } }),
      prisma.incident.delete({ where: { id: params.id } })
    ]);

    const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads');
    await Promise.all(
      incident.photos.map(async (photo) => {
        const filename = path.basename(photo.filePath);
        const filePath = path.join(uploadDir, filename);
        try {
          await unlink(filePath);
        } catch (_error) {
          // Ignore missing files.
        }
      })
    );

    reply.send({ ok: true });
  });
}
