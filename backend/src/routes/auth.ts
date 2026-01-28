import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { verifyPassword } from '../lib/auth.js';
import { parseWithSchema } from '../lib/validation.js';

export default async function authRoutes(app: FastifyInstance) {
  app.post('/auth/login', async (request, reply) => {
    const body = parseWithSchema(
      z.object({
        username: z.string().min(1),
        password: z.string().min(1)
      }),
      request.body,
      reply
    );

    if (!body) return;

    const username = body.username.trim();
    const user = await prisma.user.findUnique({
      where: { username }
    });

    if (!user || !user.isActive) {
      reply.code(401).send({ message: 'Invalid credentials' });
      return;
    }

    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      reply.code(401).send({ message: 'Invalid credentials' });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    });

    const token = app.jwt.sign({
      id: user.id,
      role: user.role,
      username: user.username
    });

    reply.send({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role
      }
    });
  });

  app.post('/auth/logout', async (_request, reply) => {
    reply.send({ ok: true });
  });

  app.get('/me', { preHandler: app.authenticate }, async (request, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.id },
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true
      }
    });

    if (!user || !user.isActive) {
      reply.code(401).send({ message: 'Unauthorized' });
      return;
    }

    reply.send({ user });
  });
}
