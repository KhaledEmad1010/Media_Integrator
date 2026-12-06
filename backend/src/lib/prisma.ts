import { PrismaClient } from '@prisma/client';

// A single shared client. Creating several would open several connection pools.
export const prisma = new PrismaClient();
