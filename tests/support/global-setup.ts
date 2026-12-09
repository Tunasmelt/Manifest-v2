import { Client } from "pg";

// Integration suites rebuild schemas in dedicated loopback databases.
export async function setup(): Promise<void> {
  const client = new Client({
    connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres",
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    await client.query("select 1");
  } finally {
    await client.end();
  }
}
