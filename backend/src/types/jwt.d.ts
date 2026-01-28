import '@fastify/jwt';
import { Role } from '@prisma/client';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { id: string; role: Role; username: string };
    user: { id: string; role: Role; username: string };
  }
}
