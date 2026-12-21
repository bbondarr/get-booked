import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

// Prisma types stay inside Sources/Storage (ts-storage-005, D26).
// Storage implementations in this folder map them to clean records.

export type Database = PrismaClient;

export function createPrismaClient(databaseUrl: string): Database {
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}
