-- فحص حساب الستريك على أيام وهمية. قراءة بس، ما يلمس أي بيانات.
-- الرقمين بعد كل اسم: الستريك الحالي / أطول ستريك، ولازم يطابقون اللي في الاسم.
with cases(name, ds) as (values
  ('a_empty_0_0', array[]::int[]),
  ('b_until_yesterday_3_4', array[1,2,3,6,7,8,9]),
  ('c_today_4_4', array[0,1,2,3,6,7,8,9]),
  ('d_broken_0_4', array[2,3,6,7,8,9]),
  ('e_today_only_1_1', array[0])
), mine as (
  select c.name, public.today_riyadh() - n as day from cases c, unnest(c.ds) n
), streaks as (
  select name, max(day) as last_day, count(*)::int as days
  from (select name, day, day - (row_number() over (partition by name order by day))::int as grp from mine) d
  group by name, grp
)
select string_agg(c.name || '=' ||
  coalesce((select days from streaks s where s.name = c.name and last_day >= public.today_riyadh() - 1), 0) || '/' ||
  coalesce((select max(days) from streaks s where s.name = c.name), 0), ' ; ' order by c.name) as streakcheck
from cases c;
