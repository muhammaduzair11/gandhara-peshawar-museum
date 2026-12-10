-- Live visit tickets for Gandhara. Run once in the Supabase SQL Editor.
-- Database: slots + tickets under Row Level Security, booked through a locked function (no overbooking).
-- Realtime: slot changes are published so every open page sees places left change.

create table public.visit_slots (
  id bigint generated always as identity primary key,
  starts_at timestamptz not null unique,
  capacity int not null check (capacity > 0),
  booked int not null default 0 check (booked >= 0 and booked <= capacity)
);

create table public.tickets (
  id bigint generated always as identity primary key,
  slot_id bigint not null references public.visit_slots(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  qty int not null check (qty between 1 and 8),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 10)),
  created_at timestamptz not null default now()
);
create index on public.tickets (user_id);

alter table public.visit_slots enable row level security;
alter table public.tickets enable row level security;
create policy "slots are readable by everyone" on public.visit_slots for select to anon, authenticated using (true);
create policy "visitors read their own tickets" on public.tickets for select to authenticated using (user_id = (select auth.uid()));

create function public.book_visit(p_slot bigint, p_qty int) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare v public.visit_slots; t public.tickets;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_qty < 1 or p_qty > 8 then raise exception 'BAD_QTY'; end if;
  select * into v from public.visit_slots where id = p_slot for update;
  if not found or v.starts_at < now() then raise exception 'NO_SLOT'; end if;
  if v.booked + p_qty > v.capacity then raise exception 'SLOT_FULL'; end if;
  update public.visit_slots set booked = booked + p_qty where id = p_slot;
  insert into public.tickets (slot_id, user_id, qty) values (p_slot, auth.uid(), p_qty) returning * into t;
  return t;
end $$;
revoke execute on function public.book_visit(bigint, int) from public, anon;
grant execute on function public.book_visit(bigint, int) to authenticated;

-- Sample schedule: hourly 09:00-15:00 Peshawar time for the next 7 days, 40 places each (to be confirmed by the Directorate)
insert into public.visit_slots (starts_at, capacity)
select (d::date + make_interval(hours => h)) at time zone 'Asia/Karachi', 40
from generate_series(current_date + 1, current_date + 7, interval '1 day') d, generate_series(9, 15) h;

alter publication supabase_realtime add table public.visit_slots;
