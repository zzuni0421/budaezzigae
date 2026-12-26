-- 부대찌개 실시간 게임 엔진 추가 마이그레이션
create table if not exists public.game_sessions (
  room_id uuid primary key,
  game_type text not null check (game_type in ('mafia','liar','kart','obstacle','bomb','nunchi')),
  phase text not null default 'playing',
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.game_sessions enable row level security;
drop policy if exists "room members read game sessions" on public.game_sessions;
create policy "room members read game sessions" on public.game_sessions
for select to authenticated using (
  exists (select 1 from public.room_players rp where rp.room_id = game_sessions.room_id and rp.user_id = auth.uid())
);

create or replace function public.start_game(p_room_id uuid)
returns public.game_sessions
language plpgsql security definer set search_path = public, auth
as $$
declare r public.game_rooms; n integer; g public.game_sessions;
begin
  select * into r from public.game_rooms where id = p_room_id for update;
  if not found then raise exception '방을 찾을 수 없어.'; end if;
  if r.host_id <> auth.uid() then raise exception '방장만 게임을 시작할 수 있어.'; end if;
  select count(*) into n from public.room_players where room_id = p_room_id;
  if n < 2 then raise exception '게임은 2명 이상일 때 시작할 수 있어.'; end if;
  if n > r.max_players then raise exception '방 인원을 초과했어.'; end if;
  insert into public.game_sessions(room_id,game_type,phase,state,updated_at)
  values (p_room_id,r.game_type,'playing',jsonb_build_object(
    'players',(select coalesce(jsonb_agg(jsonb_build_object('id',user_id,'name',nickname) order by created_at),'[]'::jsonb) from public.room_players where room_id=p_room_id),
    'round',1,'turn',0,'scores','{}'::jsonb,'log',jsonb_build_array('게임이 시작됐어.')
  ),now())
  on conflict(room_id) do update set game_type=excluded.game_type,phase='playing',state=excluded.state,updated_at=now()
  returning * into g;
  return g;
end $$;

create or replace function public.update_game_session(p_room_id uuid,p_phase text,p_state jsonb)
returns public.game_sessions
language plpgsql security definer set search_path = public, auth
as $$
declare g public.game_sessions;
begin
  if not exists(select 1 from public.room_players where room_id=p_room_id and user_id=auth.uid()) then
    raise exception '이 방의 참가자만 게임을 진행할 수 있어.';
  end if;
  if p_phase not in ('playing','finished') then raise exception '잘못된 게임 상태야.'; end if;
  update public.game_sessions set phase=p_phase,state=p_state,updated_at=now()
  where room_id=p_room_id returning * into g;
  if not found then raise exception '게임이 시작되지 않았어.'; end if;
  return g;
end $$;

grant select on public.game_sessions to authenticated;
grant execute on function public.start_game(uuid) to authenticated;
grant execute on function public.update_game_session(uuid,text,jsonb) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.game_sessions;
exception when duplicate_object then null;
when undefined_object then null;
end $$;


-- 폭탄 자동 처리: 참가자 브라우저가 타이머를 감시하되, 탈락 처리는 DB 잠금으로 한 번만 수행한다.
create or replace function public.advance_bomb_if_expired(p_room_id uuid)
returns public.game_sessions
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  g public.game_sessions;
  holder_id text;
  dead_ids text[];
  alive_ids text[];
  next_holder text;
  next_state jsonb;
begin
  if not exists (
    select 1 from public.room_players
    where room_id = p_room_id and user_id = auth.uid()
  ) then
    raise exception '이 방의 참가자만 폭탄 게임을 진행할 수 있어.';
  end if;

  select * into g
  from public.game_sessions
  where room_id = p_room_id
  for update;

  if not found then raise exception '게임이 시작되지 않았어.'; end if;
  if g.game_type <> 'bomb' or g.phase = 'finished' then return g; end if;
  if coalesce((g.state->>'deadline')::numeric, 0) > extract(epoch from clock_timestamp()) * 1000 then
    return g;
  end if;

  holder_id := g.state->>'holder';
  if holder_id is null then return g; end if;

  select coalesce(array_agg(value), array[]::text[])
  into dead_ids
  from jsonb_array_elements_text(coalesce(g.state->'dead','[]'::jsonb));

  if not (holder_id = any(dead_ids)) then
    dead_ids := array_append(dead_ids, holder_id);
  end if;

  select coalesce(array_agg(p.user_id::text), array[]::text[])
  into alive_ids
  from public.room_players p
  where p.room_id = p_room_id
    and not (p.user_id::text = any(dead_ids));

  next_state := jsonb_set(
    jsonb_set(g.state, '{dead}', to_jsonb(dead_ids), true),
    '{log}',
    coalesce(g.state->'log','[]'::jsonb) || jsonb_build_array(
      coalesce((select nickname from public.room_players where room_id=p_room_id and user_id=holder_id::uuid), '플레이어') || '에게 폭탄이 터졌어!'
    ),
    true
  );

  if cardinality(alive_ids) <= 1 then
    next_state := jsonb_set(next_state, '{result}',
      to_jsonb(coalesce((select nickname from public.room_players where room_id=p_room_id and user_id=alive_ids[1]::uuid), '생존자 없음') || ' 최종 생존!'), true);
    update public.game_sessions
    set phase='finished', state=next_state, updated_at=now()
    where room_id=p_room_id returning * into g;
    return g;
  end if;

  select user_id::text into next_holder
  from public.room_players
  where room_id=p_room_id and user_id::text = any(alive_ids)
  order by random()
  limit 1;

  next_state := jsonb_set(next_state, '{holder}', to_jsonb(next_holder), true);
  next_state := jsonb_set(next_state, '{deadline}',
    to_jsonb((extract(epoch from clock_timestamp()) * 1000)::bigint + 12000), true);

  update public.game_sessions
  set state=next_state, updated_at=now()
  where room_id=p_room_id returning * into g;
  return g;
end;
$$;

grant execute on function public.advance_bomb_if_expired(uuid) to authenticated;
