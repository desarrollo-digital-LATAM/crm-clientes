import type { Prisma } from '@prisma/client';

// Both writers take this lock before reading status or the client relation.
export async function lockLead(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Lead" WHERE id = ${id}::uuid FOR UPDATE`;
}
