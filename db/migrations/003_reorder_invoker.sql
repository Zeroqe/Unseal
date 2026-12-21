begin;
-- SECURITY INVOKER: gifts.gift_read enforces ownership. Avoid direct auth schema lookup.
create or replace function public.reorder_gift_cards(p_gift_id uuid, p_card_ids uuid[])
returns void language plpgsql security invoker set search_path = pg_catalog as $$
declare
    existing uuid[];
begin
    if not exists (select 1 from public.gifts
        where id = p_gift_id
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

