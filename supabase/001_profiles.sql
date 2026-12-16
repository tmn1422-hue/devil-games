-- ===== 001: جدول اللاعبين =====
-- كل لاعب يدخل بالديسكورد يصير له صف هنا تلقائياً.
-- الاسم والأفتار يعدّلها اللاعب بنفسه، والإحصائيات (الفوزات والإجابات الصحيحة)
-- ما يقدر يعدّلها، تتحدث بس من اللعبة نفسها في مرحلة الغرف.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text,                                  -- الاسم اللي يختاره اللاعب
  avatar text not null default 'discord',         -- 'discord' أو رمز أفتار من القائمة
  discord_avatar_url text,                        -- صورته في الديسكورد
  wins integer not null default 0,                -- عدد الفوزات بالتحديات
  games_played integer not null default 0,        -- عدد التحديات اللي لعبها
  correct_answers integer not null default 0,     -- عدد الإجابات الصحيحة
  created_at timestamptz not null default now(),
  constraint username_length check (username is null or char_length(username) between 2 and 20),
  constraint avatar_format check (avatar ~ '^[a-z0-9-]{1,32}$')
);

-- ما يصير لاعبين بنفس الاسم (بغض النظر عن الحروف الكبيرة والصغيرة)
create unique index profiles_username_unique on public.profiles (lower(username));

-- ===== الحماية =====
alter table public.profiles enable row level security;

-- الكل يشوف اللاعبين (عشان الليدربورد وقوائم الغرف)
create policy "profiles are visible to everyone"
  on public.profiles for select
  using (true);

-- اللاعب يعدّل صفه هو بس
create policy "players update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- وبس عمودين: الاسم والأفتار. الإحصائيات ممنوعة
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (username, avatar) on public.profiles to authenticated;

-- ===== إنشاء الصف تلقائياً أول ما يسجل =====
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, discord_avatar_url)
  values (new.id, new.raw_user_meta_data ->> 'avatar_url');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
