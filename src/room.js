const { supabase, games, showToast } = window.BJ;
const root = () => document.querySelector('#modal-root');
let activeChannel = null;
const safe = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const gameTitle = id => games.find(game => game.id === id)?.name || '미니게임';
async function showRoom(room) {
  if (activeChannel) await supabase.removeChannel(activeChannel);
  const result = await supabase.from('room_players').select('user_id,nickname,created_at').eq('room_id',room.id).order('created_at');
  if (result.error) throw result.error;
  const draw = list => list.map(member => '<div class="room-player"><span class="player-avatar">' + safe(member.nickname.slice(0,1)) + '</span><span>' + safe(member.nickname) + '</span>' + (member.user_id === room.host_id ? '<b class="host-label">방장</b>' : '') + '</div>').join('');
  root().innerHTML = '<div class="modal-backdrop" id="room-backdrop"><section class="modal room-modal" role="dialog" aria-modal="true" aria-labelledby="room-title"><button class="modal-close" id="room-close" aria-label="닫기">×</button><span class="modal-kicker">ROOM CREATED</span><h2 id="room-title">친구들을 기다리는 중</h2><p class="modal-description">' + gameTitle(room.game_type) + ' · 최대 ' + room.max_players + '명</p><div class="room-code-card"><span>친구에게 공유할 초대 코드</span><strong id="room-code">' + room.code + '</strong><button class="secondary-button" id="copy-room-code">코드 복사</button></div><div class="room-member-head"><b>참가자</b><span id="room-member-count">' + result.data.length + '/' + room.max_players + '</span></div><div class="room-member-list" id="room-member-list">' + draw(result.data) + '</div><p class="room-wait-note">친구가 초대 코드로 들어오면 여기에 표시돼.</p><button class="secondary-button room-leave" id="leave-room">방 나가기</button></section></div>';
  const close = async () => {
    const { error } = await supabase.rpc('leave_room',{p_room_id:room.id});
    if (error) showToast(error.message);
    if (activeChannel) await supabase.removeChannel(activeChannel);
    activeChannel = null; root().innerHTML = '';
  };
  document.querySelector('#room-close').onclick = close;
  document.querySelector('#room-backdrop').onclick = event => { if (event.target.id === 'room-backdrop') close(); };
  document.querySelector('#leave-room').onclick = close;
  document.querySelector('#copy-room-code').onclick = async () => { try { await navigator.clipboard.writeText(room.code); showToast('초대 코드를 복사했어.'); } catch { showToast('복사에 실패했어. 코드를 직접 선택해 줘.'); } };
  activeChannel = supabase.channel('room-members-' + room.id).on('postgres_changes',{event:'*',schema:'public',table:'room_players',filter:'room_id=eq.'+room.id},async()=>{
    const latest = await supabase.from('room_players').select('user_id,nickname,created_at').eq('room_id',room.id).order('created_at');
    if (latest.error) return;
    const list = document.querySelector('#room-member-list');
    if (list) { list.innerHTML = draw(latest.data); document.querySelector('#room-member-count').textContent = latest.data.length + '/' + room.max_players; }
  }).subscribe();
}
window.BJRoom = {
  async create({nickname,gameType,maxPlayers}) {
    const {data,error} = await supabase.rpc('create_room',{p_nickname:nickname,p_game_type:gameType,p_max_players:maxPlayers});
    if (error) throw error;
    await showRoom(data);
  },
  async join({nickname,code}) {
    if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error('초대 코드는 영문 또는 숫자 6자리야.');
    const {data,error} = await supabase.rpc('join_room',{p_code:code,p_nickname:nickname});
    if (error) throw error;
    await showRoom(data);
  }
};