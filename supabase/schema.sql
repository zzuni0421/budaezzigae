-- 부대찌개: Supabase SQL Editor에서 전체 실행
-- Authentication > Providers에서 Anonymous Sign-Ins를 활성화해야 합니다.

create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  game_type text not null check (game_type in ('mafia','liar','kart','obstacle','bomb','nunchi')),
  host_id uuid not null references auth.users(id) on delete cascade,
  max_players int not null check (max_players between 2 and 8),
  status text not null default 'waiting' check (status in ('waiting','playing','closed')),
  created_at timestamptz not null default now()
);
create table if not exists public.room_players (
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 12),
  created_at timestamptz not null default now(),
  primary key(room_id,user_id)
);
create index if not exists room_players_user_idx on public.room_players(user_id);
alter table public.game_rooms enable row level security;
alter table public.room_players enable row level security;
create or replace function public.is_room_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path=public,auth as $function$
 select exists(select 1 from public.room_players where room_id=p_room_id and user_id=auth.uid());
$function$;
revoke all on function public.is_room_member(uuid) from public;
grant execute on function public.is_room_member(uuid) to authenticated;
drop policy if exists "room members can read room" on public.game_rooms;
create policy "room members can read room" on public.game_rooms for select to authenticated using (public.is_room_member(id));
drop policy if exists "players can read members of their rooms" on public.room_players;
create policy "players can read members of their rooms" on public.room_players for select to authenticated using (public.is_room_member(room_id));

create or replace function public.create_room(p_nickname text,p_game_type text,p_max_players int)
returns public.game_rooms language plpgsql security definer set search_path=public,auth as $function$$
declare v_room public.game_rooms; v_code text;
begin
 if auth.uid() is null then raise exception '로그인이 필요해.'; end if;
 if char_length(trim(p_nickname)) not between 1 and 12 then raise exception '닉네임은 1~12자로 입력해 줘.'; end if;
 if p_game_type not in ('mafia','liar','kart','obstacle','bomb','nunchi') then raise exception '지원하지 않는 게임이야.'; end if;
 if p_max_players not between 2 and 8 then raise exception '인원은 2~8명이어야 해.'; end if;
 loop
  v_code := upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  exit when not exists(select 1 from public.game_rooms where code=v_code);
 end loop;
 insert into public.game_rooms(code,game_type,host_id,max_players) values(v_code,p_game_type,auth.uid(),p_max_players) returning * into v_room;
 insert into public.room_players(room_id,user_id,nickname) values(v_room.id,auth.uid(),trim(p_nickname));
 return v_room;
end; $function$;

create or replace function public.join_room(p_code text,p_nickname text)
returns public.game_rooms language plpgsql security definer set search_path=public,auth as $function$$
declare v_room public.game_rooms; v_count int;
begin
 if auth.uid() is null then raise exception '로그인이 필요해.'; end if;
 if char_length(trim(p_nickname)) not between 1 and 12 then raise exception '닉네임은 1~12자로 입력해 줘.'; end if;
 select * into v_room from public.game_rooms where code=upper(trim(p_code)) and status='waiting' for update;
 if not found then raise exception '방을 찾을 수 없거나 이미 시작한 방이야.'; end if;
 select count(*) into v_count from public.room_players where room_id=v_room.id;
 if v_count >= v_room.max_players and not exists(select 1 from public.room_players where room_id=v_room.id and user_id=auth.uid()) then raise exception '방 인원이 가득 찼어.'; end if;
 insert into public.room_players(room_id,user_id,nickname) values(v_room.id,auth.uid(),trim(p_nickname))
 on conflict(room_id,user_id) do update set nickname=excluded.nickname;
 return v_room;
end; $function$;

create or replace function public.leave_room(p_room_id uuid)
returns void language plpgsql security definer set search_path=public,auth as $function$$
declare v_host uuid;
begin
 delete from public.room_players where room_id=p_room_id and user_id=auth.uid();
 select host_id into v_host from public.game_rooms where id=p_room_id;
 if not found then return; end if;
 if v_host=auth.uid() then
  delete from public.game_rooms where id=p_room_id;
 elsif not exists(select 1 from public.room_players where room_id=p_room_id) then
  delete from public.game_rooms where id=p_room_id;
 end if;
end; $function$;

revoke all on function public.create_room(text,text,int) from public;
revoke all on function public.join_room(text,text) from public;
revoke all on function public.leave_room(uuid) from public;
grant execute on function public.create_room(text,text,int) to authenticated;
grant execute on function public.join_room(text,text) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant select on public.game_rooms,public.room_players to authenticated;

alter table public.room_players replica identity full;
do $block$
begin
 if not exists (
  select 1 from pg_publication_tables
  where pubname='supabase_realtime' and schemaname='public' and tablename='room_players'
 ) then
  alter publication supabase_realtime add table public.room_players;
 end if;
end $block$;