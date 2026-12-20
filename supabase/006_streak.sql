-- ===== 006: الستريك: كم يوم ورا بعض لعبت تحدي اليوم =====
-- اليوم ينحسب إذا كملت التحدي. الستريك يبقى لين آخر اليوم الجاي، وبعده يرجع صفر.
create or replace function public.daily_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select day, score, finished_at from public.game_runs
    where player_id = auth.uid() and mode = 'daily'
  ), streaks as (
    select max(day) as last_day, count(*)::int as days
    from (select day, day - (row_number() over (order by day))::int as grp
          from mine where finished_at is not null) d
    group by grp
  )
  select jsonb_build_object(
    'played', exists (select 1 from mine where day = public.today_riyadh()),
    'score', (select score from mine where day = public.today_riyadh()),
    'streak', coalesce((select days from streaks where last_day >= public.today_riyadh() - 1), 0),
    'best_streak', coalesce((select max(days) from streaks), 0));
$$;

notify pgrst, 'reload schema';
