begin;

create table public.gift_collection_links (
    id uuid primary key default gen_random_uuid(),
    gift_id uuid not null references public.gifts(id) on delete cascade,
    token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
    is_active boolean not null default true,
    max_submissions integer not null default 60 check (max_submissions between 1 and 60),
    expires_at timestamptz,
    created_at timestamptz not null default now(),
    revoked_at timestamptz,
    check (is_active = (revoked_at is null))
);
create unique index collection_one_active on public.gift_collection_links(gift_id) where is_active;
create index collection_history on public.gift_collection_links(gift_id,created_at desc);

-- The player's cards remain owner-authored. Incoming notes never enter this table in 4A.
alter table public.cards
    add column status text not null default 'approved' check (status in ('pending','approved','rejected')),
    add column source text not null default 'owner' check (source in ('owner','collaborator'));
revoke insert(status,source), update(status,source) on public.cards from public, anonymous, authenticated;

create table public.gift_submissions (
    id uuid primary key default gen_random_uuid(),
    link_id uuid not null references public.gift_collection_links(id) on delete cascade,
    author_name text check (char_length(author_name) <= 80),
    body text not null check (char_length(btrim(body)) between 1 and 2000),
    media_id uuid unique references public.media_assets(id) on delete set null,
    status text not null default 'pending' check (status in ('pending','approved','rejected')),
    source text not null default 'collaborator' check (source = 'collaborator'),
    created_at timestamptz not null default now()
);
create index submissions_by_link on public.gift_submissions(link_id,created_at);

create table public.submission_rate_limits (
    key text primary key check (key ~ '^[0-9a-f]{64}$'),
    link_id uuid not null references public.gift_collection_links(id) on delete cascade,
    window_start timestamptz not null default now(),
    count integer not null default 1 check (count between 1 and 5)
);
create index rate_limits_by_link on public.submission_rate_limits(link_id);

alter table public.gift_collection_links enable row level security;
alter table public.gift_submissions enable row level security;
alter table public.submission_rate_limits enable row level security;
revoke all on public.gift_collection_links, public.gift_submissions, public.submission_rate_limits
    from public, anonymous, authenticated;

commit;
