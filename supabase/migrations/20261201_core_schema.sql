-- Applied to Supabase project "house-planner" on 2026-12-01.
create extension if not exists pg_net with schema extensions;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Our home',
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index on public.household_members(user_id);

create or replace function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m where m.household_id = h and m.user_id = (select auth.uid()));
$$;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  data jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create index on public.rooms(household_id);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null default 'Layout A',
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create index on public.plans(room_id);
create index on public.plans(household_id);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  path text not null,
  caption text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create index on public.photos(room_id);
create index on public.photos(household_id);

create table public.ikea_cache (
  item_no text primary key,
  data jsonb not null,
  fetched_at timestamptz not null default now()
);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.rooms enable row level security;
alter table public.plans enable row level security;
alter table public.photos enable row level security;
alter table public.ikea_cache enable row level security;

create policy "members read household" on public.households for select to authenticated using (public.is_member(id));
create policy "members rename household" on public.households for update to authenticated using (public.is_member(id)) with check (public.is_member(id));
create policy "members see members" on public.household_members for select to authenticated using (public.is_member(household_id));
create policy "member updates own name" on public.household_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "member leaves" on public.household_members for delete to authenticated using (user_id = (select auth.uid()));
create policy "members all rooms" on public.rooms for all to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy "members all plans" on public.plans for all to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy "members all photos" on public.photos for all to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
-- ikea_cache: no policies; only the edge function (service role) touches it.

create or replace function public.create_household(p_name text, p_display_name text)
returns public.households language plpgsql security definer set search_path = '' as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.households(name, created_by) values (coalesce(nullif(trim(p_name),''),'Our home'), auth.uid()) returning * into h;
  insert into public.household_members(household_id, user_id, display_name) values (h.id, auth.uid(), p_display_name);
  return h;
end $$;

create or replace function public.join_household(p_code text, p_display_name text)
returns public.households language plpgsql security definer set search_path = '' as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into h from public.households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'No household with that invite code'; end if;
  insert into public.household_members(household_id, user_id, display_name) values (h.id, auth.uid(), p_display_name)
    on conflict (household_id, user_id) do nothing;
  return h;
end $$;

revoke execute on function public.create_household(text,text) from public, anon;
revoke execute on function public.join_household(text,text) from public, anon;
grant execute on function public.create_household(text,text) to authenticated;
grant execute on function public.join_household(text,text) to authenticated;

create or replace function public.touch_updated() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); new.updated_by = auth.uid(); return new; end $$;
create trigger rooms_touch before insert or update on public.rooms for each row execute function public.touch_updated();
create trigger plans_touch before insert or update on public.plans for each row execute function public.touch_updated();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "members read photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "members upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "members delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_member(((storage.foldername(name))[1])::uuid));

alter publication supabase_realtime add table public.plans, public.rooms;
