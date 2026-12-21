-- Run once as the database owner after enabling Managed Better Auth and Data API.
begin;

-- Read the managed key type without writing to neon_auth or installing hooks on it.
do $migration$
declare
    user_key regtype;
begin
    select atttypid::regtype into user_key
    from pg_attribute
    where attrelid = 'neon_auth."user"'::regclass and attname = 'id' and not attisdropped;

    if user_key is null or user_key not in ('uuid'::regtype, 'text'::regtype) then
        raise exception 'Unexpected Managed Better Auth user key type: %', user_key;
    end if;

    execute format('create table public.profiles (
        id %1$s primary key default (auth.user_id()::%1$s)
            references neon_auth."user"(id) on delete cascade
    )', user_key);

    execute format('create table public.gifts (
        id uuid primary key default gen_random_uuid(),
        owner_id %1$s not null default (auth.user_id()::%1$s)
            references public.profiles(id) on delete cascade
    )', user_key);
end;
$migration$;

alter table public.profiles
    add display_name text not null default '' check (length(display_name) <= 100),
    add locale text not null default 'en',
    add timezone text not null default 'UTC',
    add created_at timestamptz not null default now(),
    add updated_at timestamptz not null default now();

alter table public.gifts
    add title text not null check (length(btrim(title)) between 1 and 200),
    add recipient_name text not null default '',
    add sender_name text not null default '',
    add locale text not null default 'en',
    add theme text not null default 'romantic',
    add packaging text not null default 'envelope',
    add packaging_variant text not null default 'wax-seal',
    add mode text not null default 'pick-one' check (mode in ('pick-one', 'open-all')),
    add status text not null default 'draft' check (status in ('draft','collecting','sealed','opened')),
    add is_collective boolean not null default false,
    add shuffle boolean not null default true,
    add content jsonb not null default '{}' check (jsonb_typeof(content) = 'object'),
    add effects jsonb not null default '{}' check (jsonb_typeof(effects) = 'object'),
    add settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
    add version integer not null default 1,
    add archived_at timestamptz,
    add created_at timestamptz not null default now(),
    add updated_at timestamptz not null default now();

create index gifts_owner_archive_updated_idx on public.gifts(owner_id, archived_at, updated_at desc);

create function public.unseal_touch_row() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
    new.updated_at := statement_timestamp();
    if tg_table_name = 'gifts' then
        new.version := old.version + 1;
    end if;
    return new;
end;
$$;
revoke all on function public.unseal_touch_row() from public, anonymous, authenticated;
create trigger profiles_touch before update on public.profiles
    for each row execute function public.unseal_touch_row();
create trigger gifts_touch before update on public.gifts
    for each row execute function public.unseal_touch_row();

alter table public.profiles enable row level security;
alter table public.gifts enable row level security;
revoke all on public.profiles, public.gifts from public, anonymous, authenticated;
grant usage on schema public to authenticated;
grant select on public.profiles, public.gifts to authenticated;
-- On first login insert the user's editable fields only. The JWT supplies id.
grant insert (display_name, locale, timezone), update (display_name, locale, timezone)
    on public.profiles to authenticated;

grant insert (title, recipient_name, sender_name, locale, theme, packaging, packaging_variant,
    mode, is_collective, shuffle, content, effects, settings),
    update (title, recipient_name, sender_name, locale, theme, packaging, packaging_variant,
    mode, is_collective, shuffle, content, effects, settings, archived_at),
    delete on public.gifts to authenticated;

create policy profile_self on public.profiles for all to authenticated
    using (id::text = (select auth.user_id()))
    with check (id::text = (select auth.user_id()));

create policy gift_read on public.gifts for select to authenticated
    using (owner_id::text = (select auth.user_id()));
create policy gift_create on public.gifts for insert to authenticated
    with check (owner_id::text = (select auth.user_id()) and status = 'draft');
create policy gift_edit on public.gifts for update to authenticated
    using (owner_id::text = (select auth.user_id()) and status = 'draft')
    with check (owner_id::text = (select auth.user_id()) and status = 'draft');
create policy gift_delete on public.gifts for delete to authenticated
    using (owner_id::text = (select auth.user_id()) and status = 'draft');

commit;
