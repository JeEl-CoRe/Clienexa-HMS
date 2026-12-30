import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }

  const isCloudPostgres =
    connectionString.includes("supabase.") ||
    connectionString.includes("neon.tech") ||
    connectionString.includes("sslmode=require");

  const adapter = new PrismaPg({
    connectionString,
    max: process.env.NODE_ENV === "production" ? 2 : 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    ...(isCloudPostgres ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  return new PrismaClient({ adapter });
}

function isPrismaClientCurrent(
  client: PrismaClient | undefined
): client is PrismaClient {
  return (
    client !== undefined &&
    "hospitalBed" in client &&
    "bedBooking" in client &&
    "admissionRequest" in client &&
    "billSetting" in client &&
    "bill" in client &&
    "billItem" in client &&
    "payment" in client &&
    "subscription" in client &&
    "subscriptionAddon" in client
  );
}

export const prisma = isPrismaClientCurrent(globalForPrisma.prisma)
  ? globalForPrisma.prisma
  : createPrismaClient();
globalForPrisma.prisma = prisma;
