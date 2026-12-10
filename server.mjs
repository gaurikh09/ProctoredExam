import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';
import { readAssets } from './assets.mjs';
import { makeStore, FIND_PUBLISHED_SQL, FIND_ATTEMPT_SQL } from './store.mjs';

mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
const database = new DatabaseSync(fileURLToPath(new URL('./data/proctorlab.sqlite', import.meta.url)));
database.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
database.exec(readFileSync(new URL('./drizzle/0000_workspaces.sql', import.meta.url), 'utf8'));
const store = makeStore({
  read: id => database.prepare('SELECT version, data FROM workspaces WHERE id = ?').get(id),
  findPublished: (code, excluding) => database.prepare(FIND_PUBLISHED_SQL).all(excluding, code),
  findLinkedAttempt: id => database.prepare(FIND_ATTEMPT_SQL).get(id),
  write(id, version, data) {
    const result = version === undefined
      ? database.prepare('INSERT OR IGNORE INTO workspaces (id, version, data) VALUES (?, 1, ?)').run(id, data)
      : database.prepare('UPDATE workspaces SET version = version + 1, data = ? WHERE id = ? AND version = ?').run(data, id, version);
    return Boolean(result.changes);
  }
});
const config = process.env;
const handler = createApp({ store, assets: readAssets(), config });
const server = createServer(async (incoming, outgoing) => {
  try {
    const target = new URL(incoming.url, config.APP_ORIGIN || 'http://' + incoming.headers.host);
    const options = { method: incoming.method, headers: incoming.headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) Object.assign(options, { body: Readable.toWeb(incoming), duplex: 'half' });
    const response = await handler(new Request(target, options));
    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie') outgoing.setHeader(name, value);
    }
    const cookies = response.headers.getSetCookie();
    if (cookies.length) outgoing.setHeader('Set-Cookie', cookies);
    outgoing.statusCode = response.status;
    if (!response.body) outgoing.end();
    else Readable.fromWeb(response.body).pipe(outgoing);
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end('Server error');
  }
});
server.listen(Number(config.PORT || 4173), config.HOST || '127.0.0.1', () => {
  const { address, port } = server.address();
  console.log(`ProctorLab is running at http://${address}:${port}`);
});
