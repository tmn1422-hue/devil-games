-- ===== 002: الغرف =====
-- اللاعب يسوي غرفة ويطلع لها رمز من 5 حروف، والباقين يدخلون بالرمز.
-- كل التعديلات تصير عن طريق دوال (create_room, join_room, leave_room, start_room)
-- عشان ما أحد يقدر يعدّل الجداول مباشرة، مثلاً يخلي نفسه المضيف أو يغيّر نقاطه.

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                       -- الرمز اللي ينشارك
  host_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'lobby'
    check (status in ('lobby', 'playing', 'finished')),
  max_players integer not null default 12,
  created_at timestamptz not null default now(),
  started_at timestamptz
);

create table public.room_players (
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_id, player_id)
);
create index room_players_player_idx on public.room_players (player_id);

-- ===== الحماية =====
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;

-- اللي مسجلين دخول يشوفون الغرف واللاعبين اللي فيها
create policy "signed-in players see rooms"
  on public.rooms for select to authenticated using (true);
create policy "signed-in players see room members"
  on public.room_players for select to authenticated using (true);

-- قراءة بس. أي تعديل يمر من الدوال تحت
revoke all on public.rooms, public.room_players from anon, authenticated;
grant select on public.rooms, public.room_players to authenticated;

-- تنظيف صلاحيات زايدة على جدول اللاعبين
revoke truncate, references, trigger on public.profiles from anon, authenticated;


-- ===== سوِّ غرفة: ترجع الرمز =====
create function public.create_room()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- بدون O و0 و I و1 عشان ما تلخبط
  new_code text;
  new_room uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'no_name';
  end if;

  loop
    new_code := '';
    for i in 1..5 loop
      new_code := new_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.rooms where code = new_code);
  end loop;

  insert into public.rooms (code, host_id) values (new_code, me) returning id into new_room;
  insert into public.room_players (room_id, player_id) values (new_room, me);
  return new_code;
end;
$$;


-- ===== ادخل غرفة بالرمز =====
create function public.join_room(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
  player_count integer;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me and username is not null) then
    raise exception 'no_name';
  end if;

  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception 'room_not_found'; end if;

  -- موجود فيها من قبل
  if exists (select 1 from public.room_players where room_id = r.id and player_id = me) then
    return r.code;
  end if;

  if r.status <> 'lobby' then raise exception 'room_started'; end if;

  select count(*) into player_count from public.room_players where room_id = r.id;
  if player_count >= r.max_players then raise exception 'room_full'; end if;

  insert into public.room_players (room_id, player_id) values (r.id, me);
  return r.code;
end;
$$;


-- ===== اطلع من الغرفة =====
-- لو المضيف طلع، أقدم لاعب يصير المضيف. ولو ما بقى أحد، الغرفة تنحذف
create function public.leave_room(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
  next_host uuid;
begin
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then return; end if;

  delete from public.room_players where room_id = r.id and player_id = me;

  if r.host_id = me then
    select player_id into next_host
      from public.room_players
      where room_id = r.id
      order by joined_at
      limit 1;

    if next_host is null then
      delete from public.rooms where id = r.id;
    else
      update public.rooms set host_id = next_host where id = r.id;
    end if;
  end if;
end;
$$;


-- ===== المضيف يبدأ التحدي =====
create function public.start_room(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.rooms;
begin
  select * into r from public.rooms where code = upper(trim(p_code));
  if not found then raise exception 'room_not_found'; end if;
  if r.host_id <> me then raise exception 'not_host'; end if;
  if r.status <> 'lobby' then raise exception 'room_started'; end if;

  update public.rooms set status = 'playing', started_at = now() where id = r.id;
end;
$$;


-- الدوال للي مسجلين دخول بس
revoke execute on function public.create_room(), public.join_room(text),
  public.leave_room(text), public.start_room(text) from public, anon;
grant execute on function public.create_room(), public.join_room(text),
  public.leave_room(text), public.start_room(text) to authenticated;

-- التحديث اللحظي: أي تغيير في الغرف يوصل للاعبين على طول
alter publication supabase_realtime add table public.rooms, public.room_players;
