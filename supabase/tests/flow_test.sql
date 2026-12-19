-- فحص الجولات والغرف. ينتهي بخطأ FLOWRESULT عن قصد عشان يتراجع كل شي وما يتغير شي في البيانات.
do $t$
declare
  a uuid; b uuid; res jsonb := '{}'; run jsonb; fin jsonb; code text; r public.rooms; ans jsonb; n int; ok boolean; msg text;
begin
  select id into a from public.profiles where username is not null order by created_at limit 1;
  select id into b from public.profiles where username is not null and id <> a order by created_at limit 1;
  res := res || jsonb_build_object('two_players', b is not null);
  if b is null then
    select id into b from public.profiles where id <> a limit 1;
    update public.profiles set username = 'tester_b' where id = b;
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- matching
  select jsonb_object_agg(k, v) into ans from (values
    ('eagle', public.is_right('photos','animals/m22','النسر')),
    ('bald_only', public.is_right('photos','animals/m22','أصلع')),
    ('eiffel', public.is_right('photos','world/00','ايفل')),
    ('tower_only', public.is_right('photos','world/00','برج')),
    ('english', public.is_right('photos','world/00','Eiffel Tower')),
    ('typo', public.is_right('photos','nature/m09','كلمنجارو')),
    ('quiz_ok', public.is_right('quiz','general-0','7')),
    ('quiz_bad', public.is_right('quiz','general-0','5'))) x(k, v);
  res := res || jsonb_build_object('match', ans);

  -- photos run
  run := public.start_run('photos', '60');
  select jsonb_agg(jsonb_build_object('i', o - 1, 'a', case when o = 1 then 'zzzzzz' else regexp_replace(g.answer, '\(.*?\)', '', 'g') end)) into ans
    from jsonb_array_elements_text(run -> 'items') with ordinality i(id, o) join public.game_items g on g.game = 'photos' and g.id = i.id where o <= 5;
  begin perform public.finish_run((run ->> 'run')::uuid, ans); msg := 'accepted'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('instant', msg);
  update public.game_runs set started_at = clock_timestamp() - interval '10 minutes' where id = (run ->> 'run')::uuid;
  begin perform public.finish_run((run ->> 'run')::uuid, ans); msg := 'accepted'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('late', msg);
  update public.game_runs set started_at = clock_timestamp() - interval '65 seconds' where id = (run ->> 'run')::uuid;
  fin := public.finish_run((run ->> 'run')::uuid, ans);
  res := res || jsonb_build_object('items60', jsonb_array_length(run -> 'items'), 'photos_fin', fin);
  -- duplicate index must not count twice
  run := public.start_run('photos', '90');
  update public.game_runs set started_at = clock_timestamp() - interval '90 seconds' where id = (run ->> 'run')::uuid;
  select jsonb_agg(jsonb_build_object('i', 0, 'a', regexp_replace(g.answer, '\(.*?\)', '', 'g'))) into ans
    from generate_series(1, 9) s, public.game_items g where g.game = 'photos' and g.id = run -> 'items' ->> 0;
  res := res || jsonb_build_object('dupes', public.finish_run((run ->> 'run')::uuid, ans) -> 'score');

  -- quiz: honest, then claims instant answers over a long time
  for n in 1 .. 2 loop
    run := public.start_run('quiz', 'quiz');
    update public.game_runs set started_at = clock_timestamp() - case n when 1 then interval '70 seconds' else interval '170 seconds' end where id = (run ->> 'run')::uuid;
    select jsonb_agg(jsonb_build_object('i', o - 1, 'a', g.answer, 'left', case n when 1 then 10 else 15 end)) into ans
      from jsonb_array_elements_text(run -> 'items') with ordinality i(id, o) join public.game_items g on g.game = 'quiz' and g.id = i.id;
    res := res || jsonb_build_object('quiz' || n, public.finish_run((run ->> 'run')::uuid, ans) -> 'score');
  end loop;

  -- daily: one try, same photos for both players
  run := public.start_run('photos', 'daily');
  begin perform public.start_run('photos', 'daily'); msg := 'second allowed'; exception when others then msg := sqlerrm; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
  res := res || jsonb_build_object('daily_second', msg, 'daily_same', (public.start_run('photos', 'daily') -> 'items') = (run -> 'items'), 'status', public.daily_status());
  begin perform public.finish_run((run ->> 'run')::uuid, '[]'); msg := 'allowed'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('other_players_run', msg);
  select count(*) into n from public.get_board('photos', '60', 'week');
  res := res || jsonb_build_object('board_rows', n);

  -- room
  code := public.create_room();
  begin perform public.start_room(code, 45); msg := 'allowed'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('bad_seconds', msg);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.join_room(code);
  begin perform public.start_room(code, 60); msg := 'allowed'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('guest_start', msg);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.start_room(code, 60);
  begin perform public.room_answer(code, 0, 'x'); msg := 'allowed'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('before_start', msg);
  update public.rooms x set starts_at = clock_timestamp() - interval '20 seconds', ends_at = clock_timestamp() + interval '40 seconds' where x.host_id = b;
  select * into r from public.rooms x where x.host_id = b order by created_at desc limit 1;
  select public.room_answer(r.code, 0, regexp_replace(answer, '\(.*?\)', '', 'g')) into ok from public.game_items where game = 'photos' and id = r.items[1];
  perform public.room_answer(r.code, 0, regexp_replace(answer, '\(.*?\)', '', 'g')) from public.game_items where game = 'photos' and id = r.items[1];
  res := res || jsonb_build_object('room_right', ok, 'room_wrong', public.room_answer(r.code, 1, 'zzzzzz'),
    'room_score', (select score from public.room_players where room_id = r.id and player_id = b));
  perform public.finish_room(r.code);
  res := res || jsonb_build_object('early_finish', (select status from public.rooms where id = r.id));
  update public.rooms set ends_at = clock_timestamp() - interval '2 seconds' where id = r.id;
  select wins into n from public.profiles where id = b;
  perform public.finish_room(r.code); perform public.finish_room(r.code);
  res := res || jsonb_build_object('finished', (select status from public.rooms where id = r.id),
    'wins_added', (select wins from public.profiles where id = b) - n);
  perform public.back_to_lobby(r.code);
  perform public.start_room(r.code, 60);
  res := res || jsonb_build_object('second_round_score', (select score from public.room_players where room_id = r.id and player_id = b));

  raise exception 'FLOWRESULT %', res;
end $t$;
