import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.mjs';
import { createApp } from './workspace.mjs';

const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.');
const db = await openDatabase({
  connectionString: process.env.DATABASE_URL,
  dataDir: fileURLToPath(new URL('./.data/postgres', import.meta.url)),
});
const server = createApp(db).listen(port, '127.0.0.1', () => {
  console.log(`VyaparDrishti workspace: http://127.0.0.1:${port}/workspace`);
});
server.on('error', async (error) => { console.error(error.message); await db.close(); process.exitCode = 1; });
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close(async () => { await db.close(); }));
