begin;

create table public.media_assets (
    id uuid primary key default gen_random_uuid(),
    gift_id uuid not null references public.gifts(id) on delete cascade,
    object_key text not null unique,
    mime_type text not null check (mime_type in ('image/webp','image/jpeg','image/png')),
    size_bytes integer not null check (size_bytes between 1 and 2097152),
    width integer check (width between 1 and 4096),
    height integer check (height between 1 and 4096),
    alt_text text not null default '' check (char_length(alt_text) <= 200),
    status text not null default 'pending' check (status in ('pending','ready','deleted')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index media_assets_gift_status on public.media_assets(gift_id,status);
create trigger media_touch before update on public.media_assets
    for each row execute function public.unseal_touch_row();

alter table public.cards add column media_id uuid references public.media_assets(id) on delete set null;
create unique index cards_single_photo on public.cards(media_id) where media_id is not null;
-- 002 grants only specific columns. The new foreign key must remain server-only.
revoke insert(media_id), update(media_id) on public.cards from public, anonymous, authenticated;
alter table public.media_assets enable row level security;
revoke all on public.media_assets from public, anonymous, authenticated;
grant select on public.media_assets to authenticated;
create policy media_owner_read on public.media_assets for select to authenticated
    using (exists (select 1 from public.gifts g where g.id = media_assets.gift_id));

-- Keep keys even when a Data API deletion cascades through the entire gift.
create table public.media_cleanup (
    object_key text primary key,
    queued_at timestamptz not null default now()
);
alter table public.media_cleanup enable row level security;
revoke all on public.media_cleanup from public, anonymous, authenticated;

create function public.unseal_queue_photo() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
    if tg_table_name = 'cards' then
        delete from public.media_assets where id = old.media_id and gift_id = old.gift_id;
    else
        insert into public.media_cleanup(object_key) values(old.object_key) on conflict do nothing;
    end if;
    return old;
end;
$$;
revoke all on function public.unseal_queue_photo() from public, anonymous, authenticated;
create trigger card_photo_cleanup after delete on public.cards
    for each row when (old.media_id is not null) execute function public.unseal_queue_photo();
create trigger media_object_cleanup after delete on public.media_assets
    for each row execute function public.unseal_queue_photo();

commit;
