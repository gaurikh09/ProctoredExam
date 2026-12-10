import postgres from 'postgres';
import { createClient } from '@libsql/client/web';
import { createApp } from '../app.mjs';
import { FIND_ATTEMPT_SQL, makeStore } from '../store.mjs';

let sql;
let initialized;
let libsql;
let libsqlReady;
const tursoConfigured = Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN);
const postgresConfigured = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);

async function database() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL is missing.');
  sql ||= postgres(url, { max: 3, prepare: false, idle_timeout: 20, connect_timeout: 10 });
  initialized ||= sql.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(891306202)`;
    await tx`CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)`;
  }).catch(error => { initialized = null; throw error; });
  await initialized;
  return sql;
}

const postgresBackend = {
  async read(id) {
    const db = await database();
    const [row] = await db`SELECT version, data FROM workspaces WHERE id = ${id}`;
    return row;
  },
  async write(id, version, data) {
    const db = await database();
    const changed = version === undefined
      ? await db`INSERT INTO workspaces (id, version, data) VALUES (${id}, 1, ${data}) ON CONFLICT DO NOTHING RETURNING id`
      : await db`UPDATE workspaces SET version = version + 1, data = ${data} WHERE id = ${id} AND version = ${version} RETURNING id`;
    return changed.length > 0;
  },
  async findLinkedAttempt(id) {
    const db = await database();
    const [row] = await db`SELECT w.id AS "ownerId", a.item->>'id' AS "attemptId" FROM workspaces w
      CROSS JOIN LATERAL jsonb_array_elements(w.data::jsonb->'attempts') AS a(item)
      WHERE a.item->'examLink'->>'sessionId' = ${id} LIMIT 1`;
    return row;
  }
};

async function executeTurso(query, args = []) {
  libsql ||= createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  libsqlReady ||= libsql.execute('CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)')
    .catch(error => { libsqlReady = null; throw error; });
  await libsqlReady;
  return libsql.execute({ sql: query, args });
}

const tursoBackend = {
  async read(id) {
    const result = await executeTurso('SELECT version, data FROM workspaces WHERE id = ?', [id]);
    return result.rows[0];
  },
  async write(id, version, data) {
    const changed = version === undefined
      ? await executeTurso('INSERT OR IGNORE INTO workspaces (id, version, data) VALUES (?, 1, ?)', [id, data])
      : await executeTurso('UPDATE workspaces SET version = version + 1, data = ? WHERE id = ? AND version = ?', [data, id, version]);
    return changed.rowsAffected > 0;
  },
  async findLinkedAttempt(id) {
    return (await executeTurso(FIND_ATTEMPT_SQL, [id])).rows[0];
  }
};

const store = makeStore(tursoConfigured ? tursoBackend : postgresBackend);

export default async function handler(incoming, outgoing) {
  try {
    if (!process.env.ADMIN_PASSWORD || !(tursoConfigured || postgresConfigured)) {
      outgoing.status(503).json({ error: 'The exam administrator needs to finish server setup.' });
      return;
    }
    const original = new URL(incoming.url, 'https://' + incoming.headers.host);
    const route = original.searchParams.get('route');
    const pathname = route === null ? original.pathname : '/api/' + route;
    if (!/^\/api\/[\w/-]+$/.test(pathname)) return outgoing.status(404).json({ error: 'Page not found.' });
    const target = new URL(pathname, original.origin);
    const options = {method:incoming.method,headers:incoming.headers};
    if (!['GET','HEAD'].includes(incoming.method)) {
      options.body = typeof incoming.body === 'string' || Buffer.isBuffer(incoming.body) ? incoming.body : JSON.stringify(incoming.body || {});
    }
    const response = await createApp({ store, assets: {}, config: process.env })(new Request(target, options));
    for (const [name, value] of response.headers) if (name !== 'set-cookie') outgoing.setHeader(name, value);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) outgoing.setHeader('Set-Cookie', cookies);
    outgoing.status(response.status).send(await response.text());
  } catch (error) {
    console.error('ProctorLab request failed', error.code || error.name);
    outgoing.status(500).json({ error: 'A server error occurred.' });
  }
}
