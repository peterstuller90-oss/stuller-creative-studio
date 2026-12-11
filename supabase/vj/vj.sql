-- VJ Engine (public/apps/vj): zdieľané presety nastavení, bez prihlásenia, projekt „stullers home“.
-- Iba čítanie a pridávanie (žiadne úpravy ani mazanie), novší preset s rovnakým názvom prepíše starší v appke.
create table if not exists public.vj_presets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 40),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000)
);
alter table public.vj_presets enable row level security;
create policy "vj_presets read" on public.vj_presets for select to anon, authenticated using (true);
create policy "vj_presets add" on public.vj_presets for insert to anon, authenticated with check (true);
revoke all on public.vj_presets from anon, authenticated;
grant select, insert on public.vj_presets to anon, authenticated;
create index if not exists vj_presets_created_idx on public.vj_presets (created_at desc);
