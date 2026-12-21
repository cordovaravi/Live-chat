import pg from "pg";

const globalForPg = globalThis as unknown as { pgPool?: pg.Pool };

export const pool =
  globalForPg.pgPool ??
  new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX ?? 10) });
if (process.env.NODE_ENV !== "production") globalForPg.pgPool = pool;

// bigint sums come back as strings; parse them as numbers (paise fit safely in a JS number).
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export async function q<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) {
  return (await pool.query<T>(text, params)).rows;
}

export async function q1<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params: unknown[] = []) {
  return (await pool.query<T>(text, params)).rows[0] as T | undefined;
}

export type Tx = pg.PoolClient;

export async function tx<T>(fn: (c: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
