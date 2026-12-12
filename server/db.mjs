import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');

export async function openDatabase({ connectionString, dataDir } = {}) {
  if (connectionString) {
    const pool = new pg.Pool({ connectionString, max: 10 });
    try { await pool.query(schema); }
    catch (error) { await pool.end(); throw error; }
    return { query: (sql, values) => pool.query(sql, values), close: () => pool.end() };
  }

  if (dataDir) await mkdir(dirname(dataDir), { recursive: true });
  const db = new PGlite(dataDir);
  try { await db.exec(schema); }
  catch (error) { await db.close(); throw error; }
  return { query: (sql, values) => db.query(sql, values), close: () => db.close() };
}
