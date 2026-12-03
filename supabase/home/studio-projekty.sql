-- Stullers Studio: projekty. Súbory ostávajú v zariadení, sem idú len texty, analýzy a malé náhľady (~30 KB).
-- Iba pre rodičov (is_parent), deti ani iní používatelia k tomu nemajú prístup.

create table public.studio_projekty (
    id uuid primary key default gen_random_uuid(),
    nazov text not null check (char_length(nazov) between 1 and 120),
    klient text not null default '' check (char_length(klient) <= 120),
    poznamka text not null default '' check (char_length(poznamka) <= 4000),
    analyza text not null default '' check (char_length(analyza) <= 20000),
    archiv boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Podklady (druh = podklad) aj výstupy (druh = vystup | web) jedného projektu.
create table public.studio_subory (
    id uuid primary key default gen_random_uuid(),
    projekt_id uuid not null references public.studio_projekty(id) on delete cascade,
    druh text not null check (druh in ('podklad', 'vystup', 'web')),
    nazov text not null check (char_length(nazov) between 1 and 200),
    typ text not null default '',
    velkost bigint not null default 0,
    tech jsonb not null default '{}'::jsonb,
    nahlad text check (nahlad is null or char_length(nahlad) <= 120000),
    created_at timestamptz not null default now()
);
create index studio_subory_projekt on public.studio_subory (projekt_id, druh, created_at);

alter table public.studio_projekty enable row level security;
alter table public.studio_subory enable row level security;

create policy "rodicia spravuju projekty" on public.studio_projekty
    for all to authenticated using (public.is_parent()) with check (public.is_parent());
create policy "rodicia spravuju subory" on public.studio_subory
    for all to authenticated using (public.is_parent()) with check (public.is_parent());

grant select, insert, update, delete on public.studio_projekty, public.studio_subory to authenticated;

-- Farby projektu (Pantone a iné), ktoré si Peter vyberie vo vzorkovníku: [{ "code": "PANTONE 186 C", "hex": "#c8102e" }]
alter table public.studio_projekty add column farby jsonb not null default '[]'::jsonb
    check (jsonb_typeof(farby) = 'array' and jsonb_array_length(farby) <= 60);
