-- 仅补授权（在 cloudrank.sql 已执行、报 401 permission denied 时跑这一段）
grant select, insert on public.route_scores to anon, authenticated;
grant usage, select on sequence public.route_scores_id_seq to anon, authenticated;
