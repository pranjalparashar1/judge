// Judge sync Worker. Three routes, all behind one shared secret (the pairing code):
//   GET  /health                 → { ok: true }                       (checks the code)
//   POST /push  { records }      → { applied }                        (last write wins on updatedAt)
//   GET  /pull?since=<seq>       → { records, cursor }                (everything received after seq)
// A record is { table, row } where row has at least { id, updatedAt }.

export interface Env {
  DB: D1Database;
  SYNC_TOKEN: string;
}

const TABLES = new Set(['activities', 'entries', 'dayCloses', 'settings']);
const MAX_PUSH = 500;

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin ?? '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors(origin) },
  });
}

/** Constant-time compare, so the code can't be guessed a character at a time. */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

interface InRecord {
  table: string;
  row: { id: string; updatedAt: number; [k: string]: unknown };
}

function valid(r: unknown): r is InRecord {
  const x = r as InRecord;
  return (
    !!x && typeof x.table === 'string' && TABLES.has(x.table) && !!x.row &&
    typeof x.row.id === 'string' && x.row.id.length > 0 && x.row.id.length <= 100 &&
    typeof x.row.updatedAt === 'number' && Number.isFinite(x.row.updatedAt)
  );
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    const auth = req.headers.get('Authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!env.SYNC_TOKEN || !token || !sameSecret(token, env.SYNC_TOKEN)) {
      return json({ error: 'unauthorized' }, 401, origin);
    }

    const url = new URL(req.url);
    try {
      if (req.method === 'GET' && url.pathname === '/health') return json({ ok: true }, 200, origin);

      if (req.method === 'POST' && url.pathname === '/push') {
        const body = (await req.json()) as { records?: unknown[] };
        const records = (body.records ?? []).filter(valid);
        if (records.length > MAX_PUSH) return json({ error: 'too many records' }, 413, origin);
        if (!records.length) return json({ applied: 0 }, 200, origin);
        // One batch = one transaction, so seq numbers are handed out without gaps or clashes.
        // The upsert only replaces a row when the incoming one is newer (last write wins).
        const stmt = env.DB.prepare(
          `INSERT INTO records (tbl, id, updated_at, seq, data)
           VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(seq), 0) + 1 FROM records), ?4)
           ON CONFLICT (tbl, id) DO UPDATE SET
             updated_at = excluded.updated_at, seq = excluded.seq, data = excluded.data
           WHERE excluded.updated_at > records.updated_at`,
        );
        const results = await env.DB.batch(
          records.map((r) => stmt.bind(r.table, r.row.id, r.row.updatedAt, JSON.stringify(r.row))),
        );
        const applied = results.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
        return json({ applied }, 200, origin);
      }

      if (req.method === 'GET' && url.pathname === '/pull') {
        const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
        const { results } = await env.DB.prepare(
          'SELECT tbl, seq, data FROM records WHERE seq > ?1 ORDER BY seq LIMIT 2000',
        ).bind(since).all<{ tbl: string; seq: number; data: string }>();
        const cursor = results.length ? results[results.length - 1].seq : since;
        return json(
          { records: results.map((r) => ({ table: r.tbl, row: JSON.parse(r.data) })), cursor, more: results.length === 2000 },
          200,
          origin,
        );
      }

      return json({ error: 'not found' }, 404, origin);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'server error' }, 500, origin);
    }
  },
};
