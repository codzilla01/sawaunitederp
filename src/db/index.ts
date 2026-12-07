import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __sawaPgPool?: Pool;
};

function createPool() {
  const ssl = ["1", "true", "require"].includes((process.env.DATABASE_SSL ?? "").toLowerCase())
    ? { rejectUnauthorized: (process.env.DATABASE_SSL_REJECT_UNAUTHORIZED ?? "true").toLowerCase() !== "false" }
    : undefined;
  const p = new Pool({
    connectionString: databaseUrl,
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl,
  });
  // خطأ في اتصال خامل لا يجب أن يُسقط العملية
  p.on("error", (err) => console.error("[db] idle client error:", err.message));
  return p;
}

// نخزّن المجمّع على globalThis دائمًا: Next قد يحمّل هذه الوحدة أكثر من مرة (instrumentation/routes)
export const pool = globalForDb.__sawaPgPool ?? (globalForDb.__sawaPgPool = createPool());

export const db = drizzle(pool);
