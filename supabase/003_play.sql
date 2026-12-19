-- ===== 003: اللعب المحسوب: الليدربورد، تحدي اليوم، وغرف تحدي الصور =====
-- السيرفر هو اللي يختار الصور والأسئلة، ويصحح الأجوبة، ويحسب الوقت والنقاط.
-- المتصفح يرسل الأجوبة بس، وما يقدر يرسل نتيجة جاهزة.

create extension if not exists fuzzystrmatch with schema extensions;

-- ===== الصور والأسئلة وأجوبتها (تتعبى من 004_items.sql) =====
create table public.game_items (
  game text not null check (game in ('photos', 'quiz')),
  id text not null,                       -- مثل world/00 أو general-3
  answer text not null,                   -- الجواب اللي ينعرض
  fuzzy text[] not null default '{}',     -- أجوبة مقبولة مع السماح بغلطة إملائية
  exact text[] not null default '{}',     -- كلمات قصيرة لازم تنكتب بالضبط
  active boolean not null default true,
  primary key (game, id)
);

-- صور تحدي اليوم: نفس القائمة للكل
create table public.daily_sets (
  day date primary key,
  items text[] not null
);

-- كل جولة محسوبة
create table public.game_runs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.profiles (id) on delete cascade,
  game text not null,
  mode text not null,                     -- الصور: 60 / 90 / 120 / daily، والأسئلة: quiz
  day date not null,                      -- اليوم بتوقيت الرياض
  items text[] not null,
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  score integer,
  correct integer
);
create unique index game_runs_one_daily on public.game_runs (player_id, day) where mode = 'daily';
create index game_runs_board on public.game_runs (game, mode, score desc) where finished_at is not null;
create index game_runs_player on public.game_runs (player_id);

alter table public.game_items enable row level security;
alter table public.daily_sets enable row level security;
alter table public.game_runs enable row level security;
revoke all on public.game_items, public.daily_sets, public.game_runs from anon, authenticated;


-- ===== التصحيح (نفس قواعد js/check.js) =====
create function public.norm_answer(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(string_agg(
           case when w = 'طايره' then 'طياره'
                when length(w) > 3 and left(w, 2) = 'ال' then substr(w, 3)
                else w end, '' order by ord), '')
  from regexp_split_to_table(
         translate(
           regexp_replace(normalize(lower(coalesce(t, '')), NFD),
                          '[\u0300-\u036f\u064b-\u065f\u0670\u0640]', '', 'g'),
           'ٱىة٠١٢٣٤٥٦٧٨٩', 'ايه0123456789'),
         '[[:space:]_.,،؛:!?؟"''()/-]+') with ordinality as s(w, ord)
  where w <> '';
$$;

create function public.close_enough(a text, b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select a = b
      or (greatest(length(a), length(b)) between 3 and 4
          and length(a) = length(b) and left(a, -1) = left(b, -1))
      or (greatest(length(a), length(b)) >= 5
          and extensions.levenshtein(a, b) <= case when greatest(length(a), length(b)) >= 9 then 2 else 1 end);
$$;

create function public.is_right(p_game text, p_item text, p_answer text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  it public.game_items;
  t text;
begin
  if p_answer is null or length(p_answer) > 100 then return false; end if;
  select * into it from public.game_items where game = p_game and id = p_item;
  if not found then return false; end if;
  if p_game = 'quiz' then return p_answer = it.answer; end if;

  t := public.norm_answer(p_answer);
  if length(t) < 2 then return false; end if;
  return t = any (it.exact)
      or exists (select 1 from unnest(it.fuzzy) f where public.close_enough(t, f));
end;
$$;

create function public.today_riyadh()
returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Riyadh')::date $$;

create function public.pick_items(p_game text, p_count integer)
returns text[] language sql volatile set search_path = ''
as $$
  select array_agg(id) from (
    select id from public.game_items where game = p_game and active order by random() limit p_count) s
$$;


-- ===== ابدأ جولة محسوبة =====
create function public.start_run(p_game text, p_mode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  today date := public.today_riyadh();
  list text[];
  new_id uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'no_name';
  end if;
  if not ((p_game = 'photos' and p_mode in ('60', '90', '120', 'daily'))
       or (p_game = 'quiz' and p_mode = 'quiz')) then
    raise exception 'bad_mode';
  end if;

  if p_mode = 'daily' then
    if exists (select 1 from public.game_runs where player_id = me and mode = 'daily' and day = today) then
      raise exception 'daily_done';
    end if;
    insert into public.daily_sets (day, items) values (today, public.pick_items('photos', 60))
      on conflict (day) do nothing;
    select items into list from public.daily_sets where day = today;
  else
    list := public.pick_items(p_game, case when p_game = 'quiz' then 10 else p_mode::int end);
  end if;
  if list is null then raise exception 'no_items'; end if;

  -- نشيل الجولات اللي بدأها وما كملها
  delete from public.game_runs where player_id = me and finished_at is null and mode <> 'daily';

  begin
    insert into public.game_runs (player_id, game, mode, day, items)
      values (me, p_game, p_mode, today, list) returning id into new_id;
  exception when unique_violation then
    raise exception 'daily_done';
  end;
  return jsonb_build_object('run', new_id, 'items', to_jsonb(list));
end;
$$;


-- ===== أنهِ الجولة: نصحح كل الأجوبة هنا =====
-- p_answers: [{"i": رقم الصورة من 0, "a": "الجواب", "left": الثواني الباقية (للأسئلة)}]
create function public.finish_run(p_run uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.game_runs;
  elapsed numeric;
  seconds integer;
  n_correct integer := 0;
  n_sent integer;
  pts numeric := 0;
  used numeric := 0;
  old_best integer;
begin
  select * into r from public.game_runs where id = p_run and player_id = me for update;
  if not found then raise exception 'run_not_found'; end if;
  if r.finished_at is not null then
    return jsonb_build_object('score', r.score, 'correct', r.correct, 'best', r.score, 'record', false);
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) > 200 then
    raise exception 'bad_answers';
  end if;

  elapsed := extract(epoch from clock_timestamp() - r.started_at);

  with sent as (
    select distinct on (i) i, a, left_s from (
      select (x ->> 'i')::int as i, x ->> 'a' as a,
             least(15, greatest(0, coalesce((x ->> 'left')::numeric, 0))) as left_s
      from jsonb_array_elements(p_answers) x) s
    where i >= 0 and i < array_length(r.items, 1)
    order by i
  ), marked as (
    select *, public.is_right(r.game, r.items[i + 1], a) as ok from sent
  )
  select count(*), count(*) filter (where ok),
         coalesce(sum(case when ok then 50 + round(50 * left_s / 15) end), 0),
         coalesce(sum(15 - left_s), 0)
    into n_sent, n_correct, pts, used
    from marked;

  if r.game = 'photos' then
    seconds := case when r.mode = 'daily' then 60 else r.mode::int end;
    -- الوقت يوقف وقت تحميل الصورة وبعد الجواب الصح، فنسمح بزيادة معقولة
    if elapsed > seconds + 20 + n_sent * 4 then raise exception 'too_late'; end if;
    -- أسرع من إن إنسان يكتب
    if n_correct > elapsed then raise exception 'too_fast'; end if;
    pts := n_correct;
  else
    -- لو قال إنه جاوب أسرع من الوقت الفعلي، ننقص الفرق
    pts := greatest(n_correct * 50, pts - greatest(0, elapsed - 12 - n_sent * 2.5 - used) * 50 / 15);
  end if;

  select max(score) into old_best from public.game_runs
    where player_id = me and game = r.game and mode = r.mode and finished_at is not null;

  update public.game_runs
    set finished_at = clock_timestamp(), score = round(pts)::int, correct = n_correct
    where id = r.id;
  update public.profiles
    set games_played = games_played + 1, correct_answers = correct_answers + n_correct
    where id = me;

  return jsonb_build_object('score', round(pts)::int, 'correct', n_correct,
    'best', greatest(coalesce(old_best, 0), round(pts)::int),
    'record', round(pts) > coalesce(old_best, 0));
end;
$$;


-- ===== الليدربورد: أفضل نتيجة لكل لاعب =====
-- p_period: today / week (آخر 7 أيام) / all. تحدي اليوم دايم لليوم نفسه
create function public.get_board(p_game text, p_mode text, p_period text default 'all')
returns table (place bigint, username text, avatar text, discord_avatar_url text,
               score integer, is_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with best as (
    select distinct on (g.player_id) g.player_id, g.score, g.finished_at
    from public.game_runs g
    where g.game = p_game and g.mode = p_mode and g.finished_at is not null and g.score > 0
      and g.day >= case
            when p_mode = 'daily' or p_period = 'today' then public.today_riyadh()
            when p_period = 'week' then public.today_riyadh() - 6
            else '-infinity'::date end
    order by g.player_id, g.score desc, g.finished_at
  )
  select row_number() over (order by b.score desc, b.finished_at), p.username, p.avatar,
         p.discord_avatar_url, b.score, coalesce(p.id = auth.uid(), false)
  from best b join public.profiles p on p.id = b.player_id
  order by b.score desc, b.finished_at
  limit 50;
$$;

-- هل لعبت تحدي اليوم؟
create function public.daily_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'played', exists (select 1 from public.game_runs
                      where player_id = auth.uid() and mode = 'daily' and day = public.today_riyadh()),
    'score', (select score from public.game_runs
              where player_id = auth.uid() and mode = 'daily' and day = public.today_riyadh()));
$$;


-- ===== الغرف: كلكم على نفس الصور، واللي يجاوب أكثر خلال الوقت يفوز =====
alter table public.rooms
  add column items text[] not null default '{}',
  add column starts_at timestamptz,
  add column ends_at timestamptz;
alter table public.room_players add column last_right_at timestamptz;

create table public.room_answers (
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  idx integer not null,
  primary key (room_id, player_id, idx)
);
alter table public.room_answers enable row level security;
revoke all on public.room_answers from anon, authenticated;

create function public.server_now()
returns timestamptz language sql volatile set search_path = ''
as $$ select clock_timestamp() $$;

drop function public.start_room(text);
create function public.start_room(p_code text, p_seconds integer default 90)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rooms;
begin
  if p_seconds not in (60, 90, 120) then raise exception 'bad_mode'; end if;
  select * into r from public.rooms where code = upper(trim(p_code)) for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id is distinct from auth.uid() then raise exception 'not_host'; end if;
  if r.status = 'playing' then raise exception 'room_started'; end if;

  -- تنظيف: الغرف اللي مر عليها يوم
  delete from public.rooms where created_at < now() - interval '1 day' and id <> r.id;

  delete from public.room_answers where room_id = r.id;
  update public.room_players set score = 0, last_right_at = null where room_id = r.id;
  update public.rooms
    set status = 'playing', started_at = now(), items = public.pick_items('photos', p_seconds),
        starts_at = clock_timestamp() + interval '5 seconds',
        ends_at = clock_timestamp() + make_interval(secs => p_seconds + 5)
    where id = r.id;
end;
$$;

-- جواب لاعب على صورة. يرجع true إذا صح
create function public.room_answer(p_code text, p_idx integer, p_answer text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
  mine public.room_players;
  t timestamptz := clock_timestamp();
begin
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception 'room_not_found'; end if;
  select * into mine from public.room_players where room_id = r.id and player_id = me for update;
  if not found then raise exception 'not_in_room'; end if;
  if r.status <> 'playing' or t < r.starts_at or t > r.ends_at + interval '1 second' then
    raise exception 'too_late';
  end if;
  if p_idx is null or p_idx < 0 or p_idx >= array_length(r.items, 1) then return false; end if;
  if not public.is_right('photos', r.items[p_idx + 1], p_answer) then return false; end if;
  -- أسرع من إن إنسان يكتب
  if mine.score + 1 > extract(epoch from t - r.starts_at) + 1 then raise exception 'too_fast'; end if;

  insert into public.room_answers (room_id, player_id, idx) values (r.id, me, p_idx)
    on conflict do nothing;
  if found then
    update public.room_players set score = score + 1, last_right_at = t
      where room_id = r.id and player_id = me;
  end if;
  return true;
end;
$$;

-- إذا خلص الوقت، أي لاعب يطلب إنهاء الجولة
create function public.finish_room(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rooms;
  winner uuid;
begin
  select * into r from public.rooms where code = upper(trim(p_code)) for update;
  if not found or r.status <> 'playing' then return; end if;
  if clock_timestamp() < r.ends_at + interval '1 second' then return; end if;
  if not exists (select 1 from public.room_players where room_id = r.id and player_id = auth.uid()) then
    return;
  end if;

  update public.rooms set status = 'finished' where id = r.id;

  -- الفوز ينحسب بس إذا لعبوا اثنين أو أكثر
  if (select count(*) from public.room_players where room_id = r.id) >= 2 then
    select player_id into winner from public.room_players
      where room_id = r.id and score > 0
      order by score desc, last_right_at limit 1;
    update public.profiles p
      set games_played = p.games_played + 1,
          correct_answers = p.correct_answers + rp.score,
          wins = p.wins + case when p.id = winner then 1 else 0 end
      from public.room_players rp
      where rp.room_id = r.id and rp.player_id = p.id;
  end if;
end;
$$;

-- المضيف يرجّع الغرفة للانتظار
create function public.back_to_lobby(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rooms;
begin
  select * into r from public.rooms where code = upper(trim(p_code)) for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id is distinct from auth.uid() then raise exception 'not_host'; end if;
  if r.status <> 'finished' then return; end if;
  update public.rooms set status = 'lobby', items = '{}', starts_at = null, ends_at = null where id = r.id;
end;
$$;


-- ===== الصلاحيات =====
revoke execute on function
  public.norm_answer(text), public.close_enough(text, text), public.is_right(text, text, text),
  public.today_riyadh(), public.pick_items(text, integer),
  public.start_run(text, text), public.finish_run(uuid, jsonb), public.get_board(text, text, text),
  public.daily_status(), public.server_now(), public.start_room(text, integer),
  public.room_answer(text, integer, text), public.finish_room(text), public.back_to_lobby(text)
  from public, anon, authenticated;
grant execute on function
  public.start_run(text, text), public.finish_run(uuid, jsonb), public.daily_status(),
  public.server_now(), public.start_room(text, integer), public.room_answer(text, integer, text),
  public.finish_room(text), public.back_to_lobby(text)
  to authenticated;
grant execute on function public.get_board(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
