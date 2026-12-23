-- ============================================================
-- 雪谷圣树 · 全新 Supabase 项目的一键初始化（含 ornaments）
-- 仅在「另起新项目」时用；已有项目的请用 cloudrank.sql
-- ============================================================

-- 1) 彩球表（若已存在则只补列）
create table if not exists public.ornaments (
  slot integer primary key check (slot between 1 and 100),
  name text not null,
  wish text default '',
  color integer default 0,
  stars integer not null default 0
);
alter table public.ornaments add column if not exists wish text default '';
alter table public.ornaments add column if not exists color integer default 0;
alter table public.ornaments add column if not exists stars integer not null default 0;

alter table public.ornaments enable row level security;
drop policy if exists "anon read ornaments" on public.ornaments;
create policy "anon read ornaments" on public.ornaments for select to anon using (true);
drop policy if exists "anon insert ornaments" on public.ornaments;
create policy "anon insert ornaments" on public.ornaments for insert to anon with check (true);
drop policy if exists "anon update ornaments" on public.ornaments;
create policy "anon update ornaments" on public.ornaments for update to anon using (true) with check (true);

-- 2) 原子点星
create or replace function public.inc_ornament_star(p_slot integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_stars integer;
begin
  update public.ornaments
     set stars = coalesce(stars, 0) + 1
   where slot = p_slot
  returning stars into new_stars;
  return coalesce(new_stars, 0);
end;
$$;
grant execute on function public.inc_ornament_star(integer) to anon, authenticated;

-- 3) 全服速降榜
create table if not exists public.route_scores (
  id bigint generated always as identity primary key,
  route_id text not null,
  player_name text not null check (char_length(player_name) between 1 and 12),
  total_time numeric(8,2) not null check (total_time > 0),
  trick_score integer not null default 0,
  medal text not null default '铜',
  created_at timestamptz not null default now()
);
create index if not exists idx_route_scores_rank on public.route_scores (route_id, total_time asc, trick_score desc);
alter table public.route_scores enable row level security;
drop policy if exists "anon read route_scores" on public.route_scores;
create policy "anon read route_scores" on public.route_scores for select to anon using (true);
drop policy if exists "anon insert route_scores" on public.route_scores;
create policy "anon insert route_scores" on public.route_scores for insert to anon with check (true);

-- 匿名角色还需要表级授权（Supabase 默认可能没给新表）
grant select, insert on public.route_scores to anon, authenticated;
grant usage, select on sequence public.route_scores_id_seq to anon, authenticated;
