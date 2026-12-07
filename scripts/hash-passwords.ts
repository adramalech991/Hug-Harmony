import prisma from "../src/lib/prisma";
import { hashPassword, isBcryptHash } from "../src/modules/auth/lib/password";

async function main() {
  const users = await prisma.user.findMany({
    where: { password: { not: null } },
    select: { id: true, email: true, password: true },
  });

  let migrated = 0;
  let skipped = 0;

  for (const user of users) {
    if (!user.password) {
      skipped++;
      continue;
    }
    if (isBcryptHash(user.password)) {
      skipped++;
      continue;
    }

    const hashedPassword = await hashPassword(user.password);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });
    migrated++;
  }

  console.log(
    `Password migration complete. Migrated: ${migrated}, Skipped (already hashed/empty): ${skipped}`
  );
}

main()
  .catch((error) => {
    console.error("Failed to backfill password hashes:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
