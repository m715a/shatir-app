// A throw-away Postgres in memory with every migration of the project, so database rules can be tested without touching the real server.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
const DIR = new URL("../../supabase/migrations/", import.meta.url);
export async function localDb() {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema extensions; create schema storage; create schema cron;
    grant usage on schema auth, public, extensions, storage to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role; alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, is_anonymous boolean not null default false, created_at timestamptz default now(), last_sign_in_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('app.aal', true), ''), 'aal1')) $$;
    create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, status text, factor_type text default 'totp', created_at timestamptz default now());
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb); grant all on storage.objects to authenticated; alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
    create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;`);
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(new URL(f, DIR), "utf8").replace(/create extension if not exists pg_cron;?/g, "");
    try { await db.exec(sql); } catch (e) { throw new Error(`${f}: ${e.message}`); }
  }
  let chain = Promise.resolve();
  /** Runs one statement exactly as a signed-in student would: their id, and none of the owner's powers. */
  const as = (uid, sql, args = [], aal = "aal1") => (chain = chain.catch(() => {}).then(() => db.transaction(async (t) => {
    await t.query("select set_config('app.uid', $1, true), set_config('app.aal', $2, true)", [uid ?? "", aal]); await t.exec(`set local role ${uid ? "authenticated" : "anon"}`); return (await t.query(sql, args)).rows;
  })));
  const user = async (email) => (await db.query("insert into auth.users (email, is_anonymous) values ($1, $2) returning id", [email, !email])).rows[0].id;
  return { db, as, user };
}
