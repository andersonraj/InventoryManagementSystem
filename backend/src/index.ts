import dotenv from 'dotenv';
import { buildServer } from './server.js';

dotenv.config();

const port = Number(process.env.PORT ?? 4000);

async function start() {
  const app = await buildServer();

  try {
    await app.listen({ port, host: '0.0.0.0' });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

start();
