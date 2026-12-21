begin;

alter table public.gift_collection_links add unique (id,gift_id);
alter table public.gift_submissions
    add gift_id uuid,
    add title text not null default '' check (char_length(title)<=120),
    add reviewed_at timestamptz,
    add card_id uuid unique references public.cards(id) on delete set null;

update public.gift_submissions s set gift_id=l.gift_id
from public.gift_collection_links l where l.id=s.link_id;

alter table public.gift_submissions
    alter column gift_id set not null,
    add foreign key (link_id,gift_id) references public.gift_collection_links(id,gift_id) on delete cascade,
    add check ((status='approved') = (card_id is not null));
create index submissions_queue on public.gift_submissions(gift_id,status,created_at);
revoke all on public.gift_submissions from public, anonymous, authenticated;

-- Keep old collection clients working during rollout. A removed card returns its original note.
create function public.unseal_note_link() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
    if tg_op='INSERT' and new.gift_id is null then
        select gift_id into new.gift_id from public.gift_collection_links where id=new.link_id;
    elsif tg_op='UPDATE' and old.card_id is not null and new.card_id is null then
        new.status='pending';
        new.reviewed_at=null;
    end if;
    return new;
end;
$$;
revoke all on function public.unseal_note_link() from public, anonymous, authenticated;
create trigger note_link before insert or update of card_id on public.gift_submissions
    for each row execute function public.unseal_note_link();

-- Both the original note and its editable card can own a reference to the same asset.
create or replace function public.unseal_queue_photo() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
    if tg_table_name='media_assets' then
        insert into public.media_cleanup(object_key) values(old.object_key) on conflict do nothing;
    else
        delete from public.media_assets m where m.id=old.media_id and m.gift_id=old.gift_id
            and not exists(select from public.cards where media_id=m.id)
            and not exists(select from public.gift_submissions where media_id=m.id);
    end if;
    return old;
end;
$$;
create trigger note_photo_cleanup after delete on public.gift_submissions
    for each row when (old.media_id is not null) execute function public.unseal_queue_photo();
create trigger replaced_photo_cleanup after update of media_id on public.cards
    for each row when (old.media_id is not null and old.media_id is distinct from new.media_id)
    execute function public.unseal_queue_photo();

-- Serialize Data API inserts with moderation and enforce capacity even for hidden cards.
create function public.unseal_check_capacity() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare
    parent public.gifts;
begin
    select * into parent from public.gifts where id=new.gift_id for update;
    if parent.status not in ('draft','collecting') then
        raise exception 'Gift is read-only';
    end if;
    if parent.is_collective and (select count(*) from public.cards where gift_id=new.gift_id)>=60 then
        raise exception 'Group gifts can have up to 60 cards';
    end if;
    return new;
end;
$$;
revoke all on function public.unseal_check_capacity() from public, anonymous, authenticated;
create trigger group_capacity before insert on public.cards
    for each row execute function public.unseal_check_capacity();

commit;
