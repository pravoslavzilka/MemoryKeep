import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { passwordKeys } from '../src/crypto';
async function main() {
  const env = readFileSync('.env.local', 'utf8');
  const sb = createClient(/SUPABASE_URL=(.+)/.exec(env)![1]!.trim(), /PUBLISHABLE_KEY=(.+)/.exec(env)![1]!.trim(), { auth: { persistSession: false } });
  const sheet = readFileSync('secrets/members/pravoslav.txt', 'utf8');
  const u = /Používateľské meno:\s+(\S+)/.exec(sheet)![1]!;
  const pw = await passwordKeys(u, /^\s*Heslo:\s+(\S+)/m.exec(sheet)![1]!);
  await sb.auth.signInWithPassword({ email: `${u}@users.memorykeep.eu`, password: pw.authSecret });
  const r = await sb.from('records').select('kind, updated_at, version').eq('trip_id', '2b534d27-7e9a-418a-828d-23c35fc9c931').order('updated_at');
  const by: Record<string, number> = {};
  for (const x of r.data ?? []) { const k = `${x.updated_at.slice(11, 19)} ${x.kind}`; by[k] = (by[k] ?? 0) + 1; }
  console.log(by);
  const f = await sb.from('files').select('key', { count: 'exact', head: true }).eq('trip_id', '2b534d27-7e9a-418a-828d-23c35fc9c931');
  console.log('files now', f.count, new Date().toISOString());
  await sb.auth.signOut();
}
void main();
