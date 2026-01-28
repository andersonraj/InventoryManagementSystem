import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const username = 'admin';
  const password = 'admin123';

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    console.log('Seed: admin user already exists.');
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.create({
    data: {
      username,
      passwordHash,
      role: Role.ADMIN,
      isActive: true
    }
  });

  console.log('Seed: created admin user (admin/admin123).');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
