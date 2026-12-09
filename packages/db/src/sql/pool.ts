import { Pool, type PoolClient, type PoolConfig } from "pg";
import { DbError } from "../errors";

export interface PoolOptions {
  max?: number;
  connectionTimeoutMillis?: number;
}

export function createPool(connectionString: string, options: PoolOptions & PoolConfig = {}): Pool {
  const pool = new Pool({ max: 5, connectionTimeoutMillis: 5000, ...options, connectionString });
  pool.on("error", () => console.error("An idle database connection failed."));
  return pool;
}

export async function withTransaction<T>(pool: Pick<Pool, "connect">, run: (client: PoolClient) => Promise<T>): Promise<T> {
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch (error) {
    throw DbError.from(error);
  }
  let discard = false;
  try {
    await client.query("begin");
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      discard = true;
    }
    throw DbError.from(error);
  } finally {
    if (discard) client.release(true);
    else client.release();
  }
}
