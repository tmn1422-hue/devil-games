-- فحص غرف الأسئلة. ينتهي بخطأ ROOMRESULT عن قصد عشان يتراجع كل شي وما يتغير شي في البيانات.
do $t$
declare
  a uuid; b uuid; res jsonb := '{}'; v_code text; r public.rooms; msg text; ans text[]; n int;
begin
  select id into a from public.profiles where username is not null order by created_at limit 1;
  select id into b from public.profiles where id <> a order by created_at limit 1;
  update public.profiles set username = 'tester_b' where id = b and username is null;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
  v_code := public.create_room();
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_room(v_code);
  begin perform public.start_room(v_code, 60, 'quiz'); msg := 'allowed'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('guest_start', msg);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.start_room(v_code, 60, 'chess'); msg := 'allowed'; exception when others then msg := sqlerrm; end;
  res := res || jsonb_build_object('bad_game', msg);

  perform public.start_room(v_code, 120, 'quiz');
  update public.rooms set starts_at = clock_timestamp() - interval '20 seconds' where rooms.code = v_code returning * into r;
  select array_agg(g.answer order by i.o) into ans
    from unnest(r.items) with ordinality i(id, o) join public.game_items g on g.game = 'quiz' and g.id = i.id;
  res := res || jsonb_build_object('game', r.game, 'items', array_length(r.items, 1), 'known', array_length(ans, 1));
  res := res || jsonb_build_object(
    'right', public.room_answer(v_code, 0, ans[1]),
    'right_again', public.room_answer(v_code, 0, ans[1]),
    'wrong', public.room_answer(v_code, 1, 'zzz'),
    'wrong_then_right', public.room_answer(v_code, 1, ans[2]));
  res := res || jsonb_build_object('score_a', (select score from public.room_players where room_id = r.id and player_id = a));
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.room_answer(v_code, 1, ans[2]);
  perform public.room_answer(v_code, 2, ans[3]);
  res := res || jsonb_build_object('score_b', (select score from public.room_players where room_id = r.id and player_id = b));

  update public.rooms set ends_at = clock_timestamp() - interval '2 seconds' where id = r.id;
  select wins into n from public.profiles where id = b;
  perform public.finish_room(v_code);
  res := res || jsonb_build_object('b_wins_added', (select wins from public.profiles where id = b) - n);

  -- جولة ثانية صور، بنفس نداء النسخة القديمة (بدون اسم اللعبة)
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.back_to_lobby(v_code);
  perform public.start_room(p_code => v_code, p_seconds => 60);
  update public.rooms set starts_at = clock_timestamp() - interval '20 seconds' where rooms.code = v_code returning * into r;
  select regexp_replace(answer, '\(.*?\)', '', 'g') into msg from public.game_items where game = 'photos' and id = r.items[1];
  res := res || jsonb_build_object('game2', r.game, 'score_reset', (select score from public.room_players where room_id = r.id and player_id = a),
    'photo_wrong', public.room_answer(v_code, 0, 'zzzzzz'), 'photo_retry_right', public.room_answer(v_code, 0, msg));

  raise exception 'ROOMRESULT %', res;
end $t$;
