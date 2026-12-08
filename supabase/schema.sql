-- Схема серверного учёта бонусов для AI Контент Студия PRO.
-- Выполните один раз в Supabase → SQL Editor.

create table if not exists public.user_bonuses (
    user_id bigint primary key,
    bonus integer not null default 10 check (bonus >= 0),
    updated_at timestamptz not null default now()
);

-- Доступ только через service-role ключ на сервере.
alter table public.user_bonuses enable row level security;

create or replace function public.consume_bonus(p_user_id bigint, p_amount integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    new_bonus integer;
begin
    if p_amount is null or p_amount < 1 or p_amount > 50 then
        raise exception 'invalid amount';
    end if;

    insert into user_bonuses (user_id, bonus)
    values (p_user_id, 10)
    on conflict (user_id) do nothing;

    update user_bonuses
       set bonus = bonus - p_amount,
           updated_at = now()
     where user_id = p_user_id
       and bonus >= p_amount
    returning bonus into new_bonus;

    return new_bonus; -- null, если бонусов не хватает
end;
$$;

create or replace function public.add_bonus(p_user_id bigint, p_amount integer default 5)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    new_bonus integer;
begin
    if p_amount is null or p_amount < 1 or p_amount > 50 then
        raise exception 'invalid amount';
    end if;

    insert into user_bonuses (user_id, bonus)
    values (p_user_id, 10)
    on conflict (user_id) do nothing;

    update user_bonuses
       set bonus = bonus + p_amount,
           updated_at = now()
     where user_id = p_user_id
    returning bonus into new_bonus;

    return new_bonus;
end;
$$;

revoke all on function public.consume_bonus(bigint, integer) from public, anon, authenticated;
revoke all on function public.add_bonus(bigint, integer) from public, anon, authenticated;
