export const FIND_PUBLISHED_SQL = `SELECT w.id AS ownerId, json_extract(e.value, '$.id') AS examId
  FROM workspaces w, json_each(w.data, '$.exams') e
  WHERE w.id <> ? AND json_extract(e.value, '$.code') = ?
    AND json_extract(e.value, '$.status') = 'published' LIMIT 2`;

export const FIND_ATTEMPT_SQL = `SELECT w.id AS ownerId, json_extract(a.value, '$.id') AS attemptId
  FROM workspaces w, json_each(w.data, '$.attempts') a
  WHERE json_extract(a.value, '$.examLink.sessionId') = ? LIMIT 1`;

export function makeStore(backend) {
  return {
    findPublished: backend.findPublished,
    findLinkedAttempt: backend.findLinkedAttempt,
    async read(id, initial) {
      const row = await backend.read(id);
      return row ? JSON.parse(row.data) : initial();
    },
    async change(id, initial, action) {
      for (let retry = 0; retry < 12; retry++) {
        const row = await backend.read(id);
        const state = row ? JSON.parse(row.data) : initial();
        const result = await action(state);
        const next = JSON.stringify(state);
        if (next === row?.data || await backend.write(id, row?.version, next)) return result;
      }
      throw Object.assign(new Error('The server is busy. Please retry.'), { status: 503 });
    }
  };
}
