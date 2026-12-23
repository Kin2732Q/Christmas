-- ============================================================
-- 雪谷圣树 · 群峰之旅 Stage15 云端功能（在 Supabase SQL Editor 一次性执行）
-- 1) 彩球「为 TA 点亮一颗星」全服共享：ornaments.stars + 原子递增 RPC
-- 2) 每条赛道的全服速降榜：route_scores 表 + 匿名可读/可写策略
-- ============================================================

-- ---------- 1. 彩球点星 ----------
alter table public.ornaments
  add column if not exists stars integer not null default 0;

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

-- ---------- 2. 全服速降榜 ----------
create table if not exists public.route_scores (
  id bigint generated always as identity primary key,
  route_id text not null,
  player_name text not null check (char_length(player_name) between 1 and 12),
  total_time numeric(8,2) not null check (total_time > 0),
  trick_score integer not null default 0,
  medal text not null default '铜',
  created_at timestamptz not null default now()
);

create index if not exists idx_route_scores_rank
  on public.route_scores (route_id, total_time asc, trick_score desc);

alter table public.route_scores enable row level security;

drop policy if exists "anon read route_scores" on public.route_scores;
create policy "anon read route_scores"
  on public.route_scores for select to anon using (true);

drop policy if exists "anon insert route_scores" on public.route_scores;
create policy "anon insert route_scores"
  on public.route_scores for insert to anon with check (true);

-- 匿名角色还需要表级授权（Supabase 默认可能没给新表）
grant select, insert on public.route_scores to anon, authenticated;
grant usage, select on sequence public.route_scores_id_seq to anon, authenticated;

-- 校验（可选）：把结果贴给我，我可以确认前端能读到
-- select count(*) from public.route_scores;
-- select column_name from information_schema.columns where table_name = 'ornaments';
