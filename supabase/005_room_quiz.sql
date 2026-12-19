-- ===== 005: الغرف صارت صور أو أسئلة، والمضيف يختار =====
-- في الأسئلة لكل لاعب محاولة وحدة على كل سؤال، فنسجل الجواب الغلط بعد.

alter table public.rooms
  add column game text not null default 'photos' check (game in ('photos', 'quiz'));
alter table public.room_answers add column ok boolean not null default true;

drop function public.start_room(text, integer);
create function public.start_room(p_code text, p_seconds integer default 90, p_game text default 'photos')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rooms;
begin
  if p_seconds is null or p_seconds not in (60, 90, 120)
     or p_game is null or p_game not in ('photos', 'quiz') then
    raise exception 'bad_mode';
  end if;
  select * into r from public.rooms where code = upper(trim(p_code)) for update;
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id is distinct from auth.uid() then raise exception 'not_host'; end if;
  if r.status = 'playing' then raise exception 'room_started'; end if;

  -- تنظيف: الغرف اللي مر عليها يوم
  delete from public.rooms where created_at < now() - interval '1 day' and id <> r.id;

  delete from public.room_answers where room_id = r.id;
  update public.room_players set score = 0, last_right_at = null where room_id = r.id;
  update public.rooms
    set status = 'playing', started_at = now(), game = p_game,
        items = public.pick_items(p_game, p_seconds),
        starts_at = clock_timestamp() + interval '5 seconds',
        ends_at = clock_timestamp() + make_interval(secs => p_seconds + 5)
    where id = r.id;
end;
$$;

-- جواب لاعب. يرجع true إذا صح
create or replace function public.room_answer(p_code text, p_idx integer, p_answer text)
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
  good boolean;
begin
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception 'room_not_found'; end if;
  select * into mine from public.room_players where room_id = r.id and player_id = me for update;
  if not found then raise exception 'not_in_room'; end if;
  if r.status <> 'playing' or t < r.starts_at or t > r.ends_at + interval '1 second' then
    raise exception 'too_late';
  end if;
  if p_idx is null or p_idx < 0 or p_idx >= array_length(r.items, 1) then return false; end if;

  good := public.is_right(r.game, r.items[p_idx + 1], p_answer);
  -- الصور: يقدر يحاول لين يصيب، فالغلط ما ينسجل
  if not good and r.game = 'photos' then return false; end if;
  -- أسرع من إن إنسان يجاوب
  if good and mine.score + 1 > extract(epoch from t - r.starts_at) + 1 then raise exception 'too_fast'; end if;

  insert into public.room_answers (room_id, player_id, idx, ok) values (r.id, me, p_idx, good)
    on conflict do nothing;
  if not found then
    return (select ok from public.room_answers where room_id = r.id and player_id = me and idx = p_idx);
  end if;
  if good then
    update public.room_players set score = score + 1, last_right_at = t
      where room_id = r.id and player_id = me;
  end if;
  return good;
end;
$$;

revoke execute on function public.start_room(text, integer, text) from public, anon, authenticated;
grant execute on function public.start_room(text, integer, text) to authenticated;

notify pgrst, 'reload schema';
