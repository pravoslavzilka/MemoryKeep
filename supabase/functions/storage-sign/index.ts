// storage-sign: short-lived Backblaze B2 links for encrypted trip files.
//
// The browser never gets the B2 key. It asks this function, signed in as a member, for a link per file:
//   put    — upload a new file to trips/<tripId>/<uuid> (recorded in `files` with the caller as owner)
//   get    — download a file of a trip the caller is a member of
//   delete — remove a file the caller uploaded
// Membership and ownership are checked with the caller's own session, so the database's row-level
// security decides, exactly as for the app. Files are already encrypted in the browser (E2E).
//
// Secrets (Supabase: Edge Functions -> Secrets): B2_KEY_ID, B2_APPLICATION_KEY.
// Optional: B2_BUCKET (memorykeep-files), B2_ENDPOINT, B2_REGION, ALLOWED_ORIGINS.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const BUCKET = Deno.env.get('B2_BUCKET') ?? 'memorykeep-files';
const REGION = Deno.env.get('B2_REGION') ?? 'eu-central-003';
const ENDPOINT = Deno.env.get('B2_ENDPOINT') ?? `https://s3.${REGION}.backblazeb2.com`;
const ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://app.memorykeep.eu,http://localhost:8081').split(',');
const LINK_SECONDS = 15 * 60;
const MAX_ITEMS = 100;
const MAX_BYTES = 5 * 1024 * 1024 * 1024; // one S3 PUT

const b2 = new AwsClient({
  accessKeyId: Deno.env.get('B2_KEY_ID') ?? '',
  secretAccessKey: Deno.env.get('B2_APPLICATION_KEY') ?? '',
  service: 's3',
  region: REGION,
});

type Item = { op: 'put' | 'get' | 'delete'; tripId: string; key: string; bytes?: number };
type Result = { url?: string; error?: string };

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0]!,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

const objectUrl = (key: string) => `${ENDPOINT}/${BUCKET}/${key}`;

async function sign(method: 'PUT' | 'GET', key: string): Promise<string> {
  const url = new URL(objectUrl(key));
  url.searchParams.set('X-Amz-Expires', String(LINK_SECONDS));
  const signed = await b2.sign(url.toString(), { method, aws: { signQuery: true } });
  return signed.url;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'POST only' });
  if (!Deno.env.get('B2_KEY_ID') || !Deno.env.get('B2_APPLICATION_KEY')) return json(req, 500, { error: 'B2 secrets missing' });

  // The caller's own session: every query below runs under their row-level security.
  const authorization = req.headers.get('Authorization') ?? '';
  const publicKey =
    Deno.env.get('SUPABASE_ANON_KEY') ?? (JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}') as Record<string, string>).default;
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, publicKey!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: who, error: authError } = await supabase.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
  if (authError || !who.user) return json(req, 401, { error: 'not signed in' });
  const me = who.user.id;

  let items: Item[];
  try {
    const body = await req.json();
    if (body?.op === 'ping') return json(req, 200, { ok: true, me });
    items = body?.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) throw new Error();
  } catch {
    return json(req, 400, { error: `send { items: [...] } with 1-${MAX_ITEMS} items` });
  }

  const results: Result[] = [];
  for (const it of items) {
    try {
      if (!['put', 'get', 'delete'].includes(it?.op)) throw new Error('bad op');
      if (typeof it.tripId !== 'string' || typeof it.key !== 'string') throw new Error('bad item');
      if (!new RegExp(`^trips/${it.tripId.replace(/[^A-Za-z0-9-]/g, '')}/[0-9a-f-]{36}$`).test(it.key)) throw new Error('bad key');

      if (it.op === 'put') {
        const bytes = Number(it.bytes);
        if (!Number.isFinite(bytes) || bytes < 0 || bytes > MAX_BYTES) throw new Error('bad size');
        const existing = await supabase.from('files').select('owner_id').eq('key', it.key).maybeSingle();
        if (existing.error) throw new Error(existing.error.message);
        if (existing.data && existing.data.owner_id !== me) throw new Error('not yours');
        if (!existing.data) {
          // RLS: only members of the trip may add, and only as themselves.
          const ins = await supabase.from('files').insert({ key: it.key, trip_id: it.tripId, owner_id: me, bytes });
          if (ins.error) throw new Error(ins.error.code === '42501' ? 'not a member' : ins.error.message);
        }
        results.push({ url: await sign('PUT', it.key) });
      } else if (it.op === 'get') {
        const row = await supabase.from('files').select('key').eq('key', it.key).eq('trip_id', it.tripId).maybeSingle();
        if (row.error) throw new Error(row.error.message);
        if (!row.data) throw new Error('not found');
        results.push({ url: await sign('GET', it.key) });
      } else {
        const row = await supabase.from('files').select('owner_id').eq('key', it.key).maybeSingle();
        if (!row.data) throw new Error('not found');
        if (row.data.owner_id !== me) throw new Error('not yours');
        const res = await b2.fetch(objectUrl(it.key), { method: 'DELETE' });
        if (!res.ok && res.status !== 404) throw new Error(`B2 ${res.status}`);
        await supabase.from('files').delete().eq('key', it.key);
        results.push({});
      }
    } catch (e) {
      results.push({ error: e instanceof Error ? e.message : String(e) });
    }
  }
  return json(req, 200, { results });
});
