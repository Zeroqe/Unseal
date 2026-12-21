begin;

create table public.gift_publications (
    id uuid primary key default gen_random_uuid(),
    gift_id uuid not null references public.gifts(id) on delete cascade,
    slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{22,128}$'),
    status text not null default 'active' check (status in ('active','revoked')),
    snapshot jsonb not null,
    published_at timestamptz not null default now(),
    revoked_at timestamptz,
    check ((status = 'revoked') = (revoked_at is not null))
);
create unique index gift_publications_one_active on public.gift_publications(gift_id)
    where status = 'active';

create table public.gift_opens (
    publication_id uuid primary key references public.gift_publications(id) on delete cascade,
    envelope_opened_at timestamptz,
    deck_order jsonb,
    selected_card_id uuid,
    selected_at timestamptz,
    open_count integer not null default 0 check (open_count >= 0),
    last_opened_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check ((selected_card_id is null) = (selected_at is null)),
    check (selected_card_id is null or envelope_opened_at is not null)
);

create function public.unseal_guard_publication() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
    if old.status <> 'active' or new.status <> 'revoked'
        or (to_jsonb(old) - 'status' - 'revoked_at') <> (to_jsonb(new) - 'status' - 'revoked_at') then
        raise exception 'Published gifts are immutable';
    end if;
    return new;
end;
$$;
revoke all on function public.unseal_guard_publication() from public, anonymous, authenticated;
create trigger publication_guard before update on public.gift_publications
    for each row execute function public.unseal_guard_publication();
create trigger opens_touch before update on public.gift_opens
    for each row execute function public.unseal_touch_row();

alter table public.gift_publications enable row level security;
alter table public.gift_opens enable row level security;
revoke all on public.gift_publications, public.gift_opens from public, anonymous, authenticated;
grant select on public.gift_publications, public.gift_opens to authenticated;
create policy publication_read on public.gift_publications for select to authenticated
    using (exists (select 1 from public.gifts g where g.id = gift_publications.gift_id));
create policy opens_read on public.gift_opens for select to authenticated
    using (exists (select 1 from public.gift_publications p where p.id = gift_opens.publication_id));

commit;
