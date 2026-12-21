begin;

create table public.cards (
    id uuid primary key default gen_random_uuid(),
    gift_id uuid not null references public.gifts(id) on delete cascade,
    type text not null default 'text' check (type in ('text','photo')),
    title text not null default '',
    body text not null default '',
    author_name text,
    position integer not null check (position >= 0),
    is_visible boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.card_links (
    id uuid primary key default gen_random_uuid(),
    card_id uuid not null references public.cards(id) on delete cascade,
    kind text not null check (kind in ('video','music','map','wishlist','certificate','custom')),
    url text not null check (length(url) <= 2048 and url ~ '^https://[^/@?#[:space:][:cntrl:]]+([/?#][^[:space:][:cntrl:]]*)?$'
        and strpos(url, chr(92)) = 0),
    label text not null,
    position integer not null check (position >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index cards_gift_order_idx on public.cards(gift_id, position, created_at);
create index links_card_order_idx on public.card_links(card_id, position, created_at);
create trigger cards_touch before update on public.cards
    for each row execute function public.unseal_touch_row();
create trigger links_touch before update on public.card_links
    for each row execute function public.unseal_touch_row();

alter table public.cards enable row level security;
revoke all on public.cards from public, anonymous, authenticated;
grant select, delete, insert (gift_id, type, title, body, author_name, position, is_visible),
    update (type, title, body, author_name, position, is_visible) on public.cards to authenticated;

create policy cards_read on public.cards for select to authenticated
    using (exists (select 1 from public.gifts g
        where g.id = cards.gift_id and g.owner_id::text = (select auth.user_id())));
create policy cards_write on public.cards for all to authenticated
    using (exists (select 1 from public.gifts g
        where g.id = cards.gift_id and g.owner_id::text = (select auth.user_id())
        and g.status in ('draft','collecting')))
    with check (exists (select 1 from public.gifts g
        where g.id = cards.gift_id and g.owner_id::text = (select auth.user_id())
        and g.status in ('draft','collecting')));

alter table public.card_links enable row level security;
revoke all on public.card_links from public, anonymous, authenticated;
grant select, delete, insert (card_id, kind, url, label, position),
    update (kind, url, label, position) on public.card_links to authenticated;

create policy card_links_read on public.card_links for select to authenticated
    using (exists (select 1 from public.cards c join public.gifts g on g.id = c.gift_id
        where c.id = card_links.card_id and g.owner_id::text = (select auth.user_id())));
create policy card_links_write on public.card_links for all to authenticated
    using (exists (select 1 from public.cards c join public.gifts g on g.id = c.gift_id
        where c.id = card_links.card_id and g.owner_id::text = (select auth.user_id())
        and g.status in ('draft','collecting')))
    with check (exists (select 1 from public.cards c join public.gifts g on g.id = c.gift_id
        where c.id = card_links.card_id and g.owner_id::text = (select auth.user_id())
        and g.status in ('draft','collecting')));

create function public.reorder_gift_cards(p_gift_id uuid, p_card_ids uuid[])
returns void language plpgsql security invoker set search_path = pg_catalog as $$
declare
    existing uuid[];
begin
    if not exists (select 1 from public.gifts
        where id = p_gift_id and owner_id::text = auth.user_id()
        and status in ('draft','collecting')) then
        raise exception 'Gift unavailable' using errcode = '42501';
    end if;

    -- Lock in stable order. Comparing sorted arrays also rejects repeats and null entries.
    existing := array(select id from public.cards where gift_id = p_gift_id order by id for update);
    if p_card_ids is null or existing <> array(select unnest(p_card_ids) order by 1) then
        raise exception 'Expected every card exactly once' using errcode = '22023';
    end if;

    update public.cards c set position = (ordered.n - 1)::integer
    from unnest(p_card_ids) with ordinality as ordered(id,n)
    where c.gift_id = p_gift_id and c.id = ordered.id;
    if not found and cardinality(existing) > 0 then
        raise exception 'Gift no longer editable';
    end if;
end;
$$;
revoke all on function public.reorder_gift_cards(uuid,uuid[]) from public, anonymous, authenticated;
grant execute on function public.reorder_gift_cards(uuid,uuid[]) to authenticated;

commit;
