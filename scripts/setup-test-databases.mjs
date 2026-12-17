// Dedicated loopback integration databases only. No environment-selected server.
import { Client } from 'pg';

const client = new Client({
  connectionString: 'postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres',
  connectionTimeoutMillis: 5000,
});
try {
  await client.connect();
  for (const slice of ['002', '004', '017', '018', '019', '020', '021', '022', '023', '024']) {
    const name = `manifest_feat${slice}_test`;
    if (!(await client.query('select 1 from pg_database where datname = $1', [name])).rowCount) {
      await client.query(`create database "${name}"`);
    }
    console.log(`${name}: ready`);
  }
} finally {
  await client.end();
}
