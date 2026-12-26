const { supabase, games, showToast } = window.BJ;
const root = () => document.querySelector("#modal-root");
let roomChannel = null;
let sessionChannel = null;
let currentRoom = null;
let currentUser = null;
let members = [];
let session = null;
let bombTimer = null;
let bombResolving = false;
let bombLastCheck = 0;
const safe = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const title = id => games.find(g => g.id === id)?.name || "미니게임";
const words = ["사과","피자","수영장","도서관","고양이","비행기","아이스크림","축구","놀이공원","라면"];
const shuffle = a => [...a].sort(() => Math.random() - .5);
const me = () => members.find(p => p.user_id === currentUser);
const isHost = () => currentRoom?.host_id === currentUser;

async function loadMembers() {
  const {data,error}=await supabase.from("room_players").select("user_id,nickname,created_at").eq("room_id",currentRoom.id).order("created_at");
  if(error) throw error;
  members=data||[];
}
async function loadSession() {
  const {data,error}=await supabase.from("game_sessions").select("*").eq("room_id",currentRoom.id).maybeSingle();
  if(error) throw error;
  session=data;
}
function baseState(game) {
  const ids=members.map(p=>p.user_id);
  const players=members.map(p=>({id:p.user_id,name:p.nickname,score:0,progress:0,boost:3,challenge:Math.random()<.5?"jump":"slide"}));
  const state={players,round:1,log:["게임이 시작됐어."],used:[],votes:{},phase:"playing",turn:0};
  if(game==="mafia"){
    const order=shuffle(ids), mafiaCount=ids.length>=6?2:1;
    state.roles=Object.fromEntries(ids.map(id=>[id,order.indexOf(id)<mafiaCount?"mafia":"citizen"]));
    state.phase="night";state.target=null;state.votes={};state.dead=[];
  } else if(game==="liar"){
    state.word=words[Math.floor(Math.random()*words.length)];state.liar=shuffle(ids)[0];state.phase="clue";state.votes={};state.clues={};
  } else if(game==="bomb"){
    state.holder=ids[Math.floor(Math.random()*ids.length)];state.dead=[];state.deadline=Date.now()+12000;
  } else if(game==="nunchi"){
    state.phase="choose";state.choices={};state.turn=0;state.score=Object.fromEntries(ids.map(id=>[id,0]));state.maxRounds=5;
  } else if(game==="kart"){
    state.raceRound=1;state.raceRounds=15;state.raceDistance=180;
    state.trackEvents=[
      {name:"긴 직선",detail:"가속 +3, 부스터 +2",type:"straight"},
      {name:"급커브",detail:"드리프트 +5, 가속 -3",type:"corner"},
      {name:"미끄러운 노면",detail:"드리프트가 가장 안전해",type:"slick"},
      {name:"점프 램프",detail:"부스터 +5",type:"ramp"},
      {name:"터널 구간",detail:"가속 +2, 드리프트 +1",type:"tunnel"}
    ];
    state.players=players.map(p=>({...p,distance:0,nitro:2,heat:0,action:null,lap:1,score:0}));
  } else if(game==="obstacle"){
    const course=[
      {name:"낮은 담장",detail:"담장을 뛰어넘어!",choices:["점프","슬라이드"],answer:"점프"},
      {name:"바닥 함정",detail:"바닥이 무너진다!",choices:["점프","슬라이드"],answer:"점프"},
      {name:"낮은 통나무",detail:"몸을 낮춰 통과해!",choices:["점프","슬라이드"],answer:"슬라이드"},
      {name:"갈림길",detail:"왼쪽 길이 안전해!",choices:["왼쪽","오른쪽"],answer:"왼쪽"},
      {name:"레이저 문",detail:"레이저 아래로 지나가!",choices:["점프","슬라이드"],answer:"슬라이드"},
      {name:"무너지는 다리",detail:"오른쪽 발판을 밟아!",choices:["왼쪽","오른쪽"],answer:"오른쪽"},
      {name:"색상 스위치",detail:"파란색 스위치를 눌러!",choices:["빨강","파랑","초록"],answer:"파랑"},
      {name:"회전 기둥",detail:"기둥이 왼쪽으로 비켜 있어!",choices:["왼쪽","오른쪽"],answer:"왼쪽"},
      {name:"낮은 터널",detail:"기어서 통과해!",choices:["점프","슬라이드"],answer:"슬라이드"},
      {name:"흔들다리",detail:"가운데 발판을 선택해!",choices:["왼쪽","가운데","오른쪽"],answer:"가운데"},
      {name:"마지막 레이저",detail:"초록불일 때 통과!",choices:["대기","질주"],answer:"질주"},
      {name:"결승 장애물",detail:"마지막 담장을 넘어!",choices:["점프","슬라이드"],answer:"점프"}
    ];
    state.obstacles=course;state.players=players.map(p=>({...p,stage:0,lives:3,combo:0,score:0,finished:false,eliminated:false}));
  }
  return state;
}
async function saveState(state, phase) {
  const dbPhase = phase || (state.phase === "finished" ? "finished" : "playing");
  const {data,error}=await supabase.rpc("update_game_session",{p_room_id:currentRoom.id,p_phase:dbPhase,p_state:state});
  if(error) throw error;
  session=data;renderRoom();
}
async function startGame() {
  const minimum={mafia:4,liar:3,kart:2,obstacle:2,bomb:3,nunchi:2}[currentRoom.game_type]||2;
  if(members.length<minimum) return showToast(currentRoom.game_type==="mafia"?"마피아는 4명 이상 모여야 시작할 수 있어.":currentRoom.game_type==="liar"?"라이어는 3명 이상 모여야 시작할 수 있어.":currentRoom.game_type==="bomb"?"폭탄 돌리기는 3명 이상 모여야 시작할 수 있어.":minimum+"명 이상 모이면 시작할 수 있어.");
  const {data,error}=await supabase.rpc("start_game",{p_room_id:currentRoom.id});
  if(error) throw error;
  const state=baseState(currentRoom.game_type);
  const saved=await supabase.rpc("update_game_session",{p_room_id:currentRoom.id,p_phase:"playing",p_state:state});
  if(saved.error) throw saved.error;
  session=saved.data;renderRoom();
}
function actionButton(label,fn,disabled=false){return '<button class="primary-button game-action" data-action="'+safe(label)+'" '+(disabled?"disabled":"")+'>'+label+'</button>';}
function minPlayers(game){return ({mafia:4,liar:3,kart:2,obstacle:2,bomb:3,nunchi:2})[game]||2;}
function gameBody() {
  if(!session) return '<div class="room-member-head"><b>참가자</b><span>'+members.length+'/'+currentRoom.max_players+'</span></div><div class="room-member-list">'+members.map(p=>'<div class="room-player"><span class="player-avatar">'+safe(p.nickname.slice(0,1))+'</span><span>'+safe(p.nickname)+'</span>'+(p.user_id===currentRoom.host_id?'<b class="host-label">방장</b>':'')+'</div>').join('')+'</div><p class="room-wait-note">'+title(currentRoom.game_type)+' 시작 조건: '+minPlayers(currentRoom.game_type)+'명 이상</p>'+(isHost()?actionButton("게임 시작",startGame,members.length<minPlayers(currentRoom.game_type)):'<p class="room-wait-note">방장이 게임을 시작할 때까지 기다려 줘.</p>');
  const s=session.state||{}, id=currentUser, finished=session.phase==="finished";
  let html='<div class="game-panel"><div class="game-status">'+(finished?"게임 종료": "ROUND "+(s.round||1))+'</div>';
  if(finished){
    html+='<div class="result-banner"><span>GAME COMPLETE</span><h3>게임 결과</h3><p>'+safe(s.result||"게임이 끝났어.")+'</p></div>';
    if(currentRoom.game_type==="nunchi")html+='<div class="score-strip">'+members.map(p=>'<span>'+safe(p.nickname)+' <b>'+(s.score?.[p.user_id]||0)+'점</b></span>').join("")+'</div>';
    if(currentRoom.game_type==="kart"){
      const ranked=[...(s.players||[])].sort((a,b)=>(b.distance||0)-(a.distance||0));
      html+='<div class="final-rankings"><h4>레이스 최종 순위</h4>'+ranked.map((p,i)=>'<div class="final-rank-row"><b class="rank-number">'+(i+1)+'</b><span>'+safe(p.name)+'</span><strong>'+Math.round(p.distance||0)+'m</strong><small>'+Math.min(3,Math.floor((p.distance||0)/60)+1)+' LAP</small></div>').join("")+'</div>';
    }
    if(currentRoom.game_type==="obstacle"){
      const ranked=[...(s.players||[])].sort((a,b)=>(Number(b.finished)-Number(a.finished))||b.score-a.score||b.stage-a.stage);
      html+='<div class="final-rankings"><h4>장애물 코스 최종 순위</h4>'+ranked.map((p,i)=>'<div class="final-rank-row"><b class="rank-number">'+(i+1)+'</b><span>'+safe(p.name)+'</span><strong>'+p.score+'점</strong><small>'+(p.finished?"완주":p.eliminated?"탈락":p.stage+"/12")+'</small></div>').join("")+'</div>';
    }
  }
  else if(currentRoom.game_type==="mafia"){
    const role=s.roles?.[id], dead=s.dead||[], alive=members.filter(p=>!dead.includes(p.user_id));
    html+='<div class="game-progress"><span>ROUND '+(s.round||1)+'</span><b>'+alive.length+'명 생존</b></div><h3>'+(s.phase==="night"?"밤이 됐어":"마피아 토론")+'</h3><div class="role-card '+(role==="mafia"?"role-mafia":"role-citizen")+'"><span>YOUR SECRET ROLE</span><strong>'+(role==="mafia"?"마피아":"시민")+'</strong><small>'+(role==="mafia"?"들키지 않고 시민을 제거해.":"토론과 투표로 마피아를 찾아내!")+'</small></div>';
    if(s.phase==="night"){
      html+='<p>'+(role==="mafia"?"제거할 플레이어를 선택해.":"밤이야. 마피아의 행동을 기다려 줘.")+'</p>';
      if(role==="mafia"&&!dead.includes(id)) html+=alive.filter(p=>p.user_id!==id&&s.roles[p.user_id]!=="mafia").map(p=>'<button class="secondary-button game-choice" data-target="'+p.user_id+'">'+safe(p.nickname)+' 지목</button>').join("");
      html+=actionButton("밤 종료 및 낮으로",()=>advanceMafia(s),!isHost()||!s.target);
    } else {
      const voted=alive.filter(p=>s.votes?.[p.user_id]).length;
      html+='<p>마피아를 찾아 투표해. 투표 완료 '+voted+'/'+alive.length+'</p>';
      html+='<div class="clue-list">'+alive.map(p=>'<div class="clue-item"><b>'+safe(p.nickname)+'</b><span>'+(s.votes?.[p.user_id]?"투표 완료":"투표 대기")+'</span></div>').join("")+'</div>';
      if(!dead.includes(id)&&!s.votes?.[id])html+=alive.filter(p=>p.user_id!==id).map(p=>'<button class="secondary-button game-choice" data-vote="'+p.user_id+'">'+safe(p.nickname)+' 투표</button>').join("");
      html+=actionButton("투표 결과 공개",()=>resolveMafia(s),!isHost()||voted<alive.length);
    }
  } else if(currentRoom.game_type==="liar"){
    const clueCount=Object.keys(s.clues||{}).length;
    html+='<div class="game-progress"><span>CLUE ROUND</span><b>'+clueCount+'/'+members.length+' 힌트 제출</b></div><h3>'+(s.phase==="clue"?"제시어 라운드":"라이어 찾기")+'</h3>';
    html+='<div class="secret-word-card"><span>'+(s.liar===id?"YOUR ROLE":"SECRET WORD")+'</span><strong>'+(s.liar===id?"라이어":safe(s.word))+'</strong><small>'+(s.liar===id?"눈치껏 자연스럽게 힌트를 말해!":"정답을 직접 말하지 말고 힌트를 남겨!")+'</small></div>';
    if(s.phase==="clue"){
      html+='<p>각자 한 번씩 힌트를 입력해. 모두 제출하면 자동으로 투표가 시작돼.</p>';
      html+='<div class="clue-list">'+members.filter(p=>s.clues?.[p.user_id]).map(p=>'<div class="clue-item"><b>'+safe(p.nickname)+'</b><span>'+safe(s.clues[p.user_id])+'</span></div>').join("")+'</div>';
      if(!s.clues?.[id])html+='<div class="clue-entry"><input class="field-control clue-input" maxlength="40" placeholder="내 힌트를 입력해 줘 (최대 40자)"><button class="primary-button" data-submit-clue>힌트 제출</button></div>';
      else html+='<p class="submitted-note">힌트를 제출했어. 다른 친구들을 기다리는 중!</p>';
    } else {
      const voted=Object.keys(s.votes||{}).length;
      html+='<p>힌트를 비교해서 라이어를 찾아봐. 투표 완료 '+voted+'/'+members.length+'</p><div class="clue-list">'+members.map(p=>'<div class="clue-item"><b>'+safe(p.nickname)+'</b><span>'+safe(s.clues?.[p.user_id]||"힌트 없음")+'</span></div>').join("")+'</div>';
      if(!s.votes?.[id])html+=members.filter(p=>p.user_id!==id).map(p=>'<button class="secondary-button game-choice" data-vote="'+p.user_id+'">'+safe(p.nickname)+' 지목</button>').join("");
      html+=actionButton("투표 결과 공개",()=>resolveLiar(s),!isHost()||voted<members.length);
    }
  } else if(currentRoom.game_type==="kart"){
    const mine=s.players.find(p=>p.id===id)||{},event=s.trackEvents?.[(s.raceRound-1)%((s.trackEvents||[]).length||1)]||{name:"일반 도로",detail:"안전하게 달려!",type:"straight"};
    const pct=Math.min(100,Math.round((mine.distance||0)/(s.raceDistance||180)*100));
    html+='<div class="race-head"><div><span class="race-kicker">GRAND PRIX · 3 LAPS</span><h3>카트 레이싱</h3></div><div class="race-round"><b>'+(s.raceRound||1)+'</b><small>/ '+(s.raceRounds||15)+' TURN</small></div></div>';
    html+='<div class="track-event"><span class="track-event-tag">CURRENT TRACK</span><strong>'+safe(event.name)+'</strong><p>'+safe(event.detail)+'</p></div>';
    html+='<div class="kart-hud"><div><small>내 진행</small><b>'+Math.min(3,Math.floor((mine.distance||0)/60)+1)+' / 3 LAP</b></div><div><small>NITRO</small><b>'+("◆".repeat(mine.nitro||0))+("◇".repeat(3-(mine.nitro||0)))+'</b></div><div><small>ENGINE HEAT</small><b>'+("●".repeat(mine.heat||0))+("○".repeat(3-(mine.heat||0)))+'</b></div></div>';
    html+='<div class="kart-track">'+s.players.map((p,i)=>'<div class="kart-lane"><div class="kart-lane-head"><b>'+safe(p.name)+'</b><span>'+(p.action?"선택 완료":"선택 대기")+'</span></div><div class="kart-lane-road"><div class="kart-distance" style="width:'+Math.min(100,(p.distance||0)/(s.raceDistance||180)*100)+'%"></div><i class="kart-marker" style="left:'+Math.min(98,(p.distance||0)/(s.raceDistance||180)*100)+'%"></i></div><small>'+Math.min(3,Math.floor((p.distance||0)/60)+1)+' LAP · '+Math.round(p.distance||0)+'m</small></div>').join("")+'</div>';
    if(!finished&&mine.distance<(s.raceDistance||180)){
      html+='<div class="kart-action-area"><div class="kart-action-title"><b>'+(mine.action?"이번 턴 선택 완료":"이번 턴 운전 전략을 골라!")+'</b><span>'+s.players.filter(p=>p.action).length+'/'+s.players.length+' READY</span></div><div class="kart-actions">';
      html+='<button class="kart-action-card" data-race-action="가속" '+(mine.action?"disabled":"")+'><strong>가속</strong><b>+12~16m</b><small>속도를 올리고 엔진 열이 쌓여.</small></button>';
      html+='<button class="kart-action-card" data-race-action="드리프트" '+(mine.action?"disabled":"")+'><strong>드리프트</strong><b>+9~13m · 니트로 +1</b><small>급커브와 미끄러운 길에 유리해.</small></button>';
      html+='<button class="kart-action-card kart-boost" data-race-action="부스터" '+(mine.action||!(mine.nitro>0)?"disabled":"")+'><strong>부스터</strong><b>+22~28m</b><small>니트로 1칸을 사용해 폭발적인 가속!</small></button></div></div>';
      if(mine.action)html+='<p class="race-waiting">다른 친구들이 운전 전략을 고르고 있어. 모두 선택하면 다음 턴으로 넘어가!</p>';
    }else if(!finished)html+='<p class="submitted-note">결승선 통과! 다른 친구들의 레이스가 끝나길 기다리는 중.</p>';
  } else if(currentRoom.game_type==="obstacle"){
    const mine=s.players.find(p=>p.id===id)||{},stage=s.obstacles?.[mine.stage];
    html+='<div class="obstacle-head"><div><span class="race-kicker">12 STAGE SURVIVAL</span><h3>장애물 레이스</h3></div><div class="race-round"><b>'+Math.min(12,mine.stage||0)+'</b><small>/ 12 STAGE</small></div></div>';
    html+='<div class="obstacle-hud"><div><small>체력</small><b>'+("♥".repeat(mine.lives||0))+("♡".repeat(3-(mine.lives||0)))+'</b></div><div><small>연속 성공</small><b>'+ (mine.combo||0)+' COMBO</b></div><div><small>점수</small><b>'+(mine.score||0)+'</b></div></div>';
    html+='<div class="obstacle-course">'+s.players.map(p=>'<div class="obstacle-runner"><div><b>'+safe(p.name)+'</b><small>'+(p.eliminated?"탈락":p.finished?"완주":(p.stage||0)+"/12 구간")+'</small></div><div class="obstacle-progress"><i style="width:'+Math.min(100,(p.stage||0)/12*100)+'%"></i></div><strong>'+(p.score||0)+'점</strong></div>').join("")+'</div>';
    if(!finished&&!mine.finished&&!mine.eliminated&&stage){
      html+='<div class="obstacle-challenge"><span class="obstacle-kicker">STAGE '+(mine.stage+1)+' · CHALLENGE</span><h4>'+safe(stage.name)+'</h4><p>'+safe(stage.detail)+'</p><div class="obstacle-options">'+stage.choices.map(choice=>'<button class="obstacle-option" data-obstacle-action="'+safe(choice)+'">'+safe(choice)+'</button>').join("")+'</div></div>';
      html+='<p class="race-waiting">정답을 고르면 다음 구간으로 이동해. 실수하면 체력이 1 감소해!</p>';
    }else if(mine.finished)html+='<p class="submitted-note">12개 구간 완주! 다른 친구들을 기다리는 중.</p>';
    else if(mine.eliminated)html+='<p class="race-waiting">체력을 모두 잃었어. 다른 친구들의 결과를 기다려 줘.</p>';
  } else if(currentRoom.game_type==="bomb"){
    html+='<div class="game-progress"><span>LAST PLAYER STANDING</span><b>'+Math.max(0,members.length-(s.dead||[]).length)+'명 생존</b></div><h3>폭탄 돌리기</h3><p>'+(s.holder===id?"폭탄을 가지고 있어! 남은 시간 안에 친구에게 넘겨!":safe(members.find(p=>p.user_id===s.holder)?.nickname||"누군가")+"에게 폭탄이 있어.")+'</p><div class="bomb-clock"><span class="bomb-clock-label">폭발까지 남은 시간</span><strong class="bomb-timer">12.0</strong><span class="bomb-clock-unit">초</span></div><p>폭탄을 넘겨도 카운트다운은 초기화되지 않아. 시간이 끝나면 소지자가 탈락해.</p>';
    if(s.holder===id) html+=members.filter(p=>p.user_id!==id&&!s.dead.includes(p.user_id)).map(p=>'<button class="secondary-button game-choice" data-pass="'+p.user_id+'">'+safe(p.nickname)+'에게 전달</button>').join("");
  } else if(currentRoom.game_type==="nunchi"){
    const mineChosen=Object.prototype.hasOwnProperty.call(s.choices||{},id);
    html+='<div class="game-progress"><span>ROUND '+(s.round||1)+' / '+(s.maxRounds||5)+'</span><b>내 점수 '+(s.score?.[id]||0)+'점</b></div><h3>눈치 게임</h3><p>1~9 중 하나를 골라! 다른 사람과 숫자가 겹치면 이번 라운드 점수는 0점이야.</p><div class="number-grid">'+Array.from({length:9},(_,i)=>i+1).map(n=>'<button class="secondary-button number-choice" data-number="'+n+'" '+(mineChosen?"disabled":"")+'>'+n+'</button>').join("")+'</div><p>'+(mineChosen?"내 선택: "+s.choices[id]:"아직 숫자를 고르지 않았어.")+' · 제출 '+Object.keys(s.choices||{}).length+'/'+members.length+'</p><div class="score-strip">'+members.map(p=>'<span>'+safe(p.nickname)+' <b>'+(s.score?.[p.user_id]||0)+'</b></span>').join("")+'</div>';
  }
  html+='<div class="game-log">'+(s.log||[]).slice(-4).map(x=>'<p>'+safe(x)+'</p>').join("")+'</div></div>';
  return html;
}
function renderRoom(){
  if(!root().querySelector("#room-backdrop")) return;
  root().querySelector(".room-modal").innerHTML='<button class="modal-close" id="room-close" aria-label="닫기">×</button><span class="modal-kicker">'+(session?"GAME ROOM":"ROOM LOBBY")+'</span><h2>'+ (session?"게임 플레이":"친구들을 기다리는 중")+'</h2><p class="modal-description">'+title(currentRoom.game_type)+' · 초대 코드 '+safe(currentRoom.code)+'</p>'+(!session?'<div class="room-code-card"><span>친구에게 공유할 초대 코드</span><strong>'+safe(currentRoom.code)+'</strong><button class="secondary-button" id="copy-room-code">코드 복사</button></div>':'')+gameBody()+'<button class="secondary-button room-leave" id="leave-room">방 나가기</button>';
  root().querySelector("#room-close").onclick=leaveRoom;
  root().querySelector("#leave-room").onclick=leaveRoom;
  const copy=root().querySelector("#copy-room-code");if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(currentRoom.code);showToast("초대 코드를 복사했어.");}catch{showToast("초대 코드: "+currentRoom.code);}};
  root().querySelectorAll("[data-target]").forEach(b=>b.onclick=()=>submitMafiaTarget(b.dataset.target));
  root().querySelectorAll("[data-vote]").forEach(b=>b.onclick=()=>submitVote(b.dataset.vote));
  root().querySelectorAll("[data-pass]").forEach(b=>b.onclick=()=>passBomb(b.dataset.pass));
  root().querySelectorAll("[data-number]").forEach(b=>b.onclick=()=>chooseNumber(Number(b.dataset.number)));
  root().querySelectorAll("[data-race-action]").forEach(b=>b.onclick=()=>{if(!b.disabled)raceStep(session.state,b.dataset.raceAction).catch(e=>showToast(e.message));});
  root().querySelectorAll("[data-obstacle-action]").forEach(b=>b.onclick=()=>{if(!b.disabled)raceStep(session.state,b.dataset.obstacleAction).catch(e=>showToast(e.message));});
  const clueSubmit=root().querySelector("[data-submit-clue]");
  if(clueSubmit)clueSubmit.onclick=()=>{const input=root().querySelector(".clue-input");submitClue(input?.value||"");};
  root().querySelectorAll(".game-action").forEach(b=>b.onclick=async()=>{if(b.disabled)return;try{const a=b.dataset.action;if(a==="게임 시작")await startGame();else if(a==="밤 종료 및 낮으로")await advanceMafia(session.state);else if(a==="투표 결과 공개")await resolveMafia(session.state);else if(a==="투표 결과")await resolveLiar(session.state);else if(a==="힌트 라운드 완료")await saveState({...session.state,phase:"vote",votes:{}});else if(a==="결과 확인")await resolveNunchi(session.state);else await raceStep(session.state,a);}catch(e){showToast(e.message);}});
}
async function submitMafiaTarget(target){const s=session.state;if(s.phase!=="night"||s.roles?.[currentUser]!=="mafia"||(s.dead||[]).includes(currentUser))return showToast("마피아만 밤에 대상을 고를 수 있어.");if(s.roles?.[target]==="mafia"||(s.dead||[]).includes(target))return showToast("선택할 수 없는 대상이야.");try{await saveState({...s,target,log:[...(s.log||[]),"마피아가 대상을 지목했어."]});}catch(e){showToast(e.message);}}
async function advanceMafia(s){if(!isHost())return;if(!s.target)return showToast("마피아가 대상을 먼저 골라야 해.");if((s.dead||[]).includes(s.target))return showToast("이미 탈락한 플레이어야.");const dead=[...(s.dead||[]),s.target];const remaining=members.filter(p=>!dead.includes(p.user_id));const mafia=remaining.filter(p=>s.roles[p.user_id]==="mafia").length;const citizens=remaining.length-mafia;const end=mafia===0||mafia>=citizens;const next={...s,dead,phase:"vote",target:null,votes:{},log:[...(s.log||[]),members.find(p=>p.user_id===s.target)?.nickname+" 밤에 탈락했어."]};if(end){await finish({...next,result:mafia===0?"시민 팀 승리!":"마피아 팀 승리!"});return;}await saveState(next);}
async function submitVote(target){const s=session.state;if((s.dead||[]).includes(currentUser)||target===currentUser||(s.dead||[]).includes(target)||s.votes?.[currentUser])return showToast("현재는 투표할 수 없어.");const votes={...s.votes,[currentUser]:target};await saveState({...s,votes});}
async function submitClue(value){const clue=String(value||"").trim().slice(0,40);const s=session?.state;if(!clue)return showToast("힌트를 한 글자 이상 입력해 줘.");if(s?.phase!=="clue"||s.clues?.[currentUser])return;const clues={...(s.clues||{}),[currentUser]:clue};const allSubmitted=members.every(p=>Boolean(clues[p.user_id]));await saveState({...s,clues,phase:allSubmitted?"vote":"clue",votes:allSubmitted?{}:s.votes,log:[...(s.log||[]),members.find(p=>p.user_id===currentUser)?.nickname+" 힌트 제출 완료"]});}
async function resolveMafia(s){const alive=members.filter(p=>!(s.dead||[]).includes(p.user_id));if(alive.some(p=>!s.votes?.[p.user_id]))return showToast("생존자 모두 투표해야 해.");const tally={};Object.values(s.votes||{}).forEach(id=>tally[id]=(tally[id]||0)+1);const ranked=Object.entries(tally).sort((a,b)=>b[1]-a[1]);const tied=ranked.length>1&&ranked[0][1]===ranked[1][1];const out=tied?null:ranked[0]?.[0];const dead=out?[...(s.dead||[]),out]:[...(s.dead||[])];const remaining=members.filter(p=>!dead.includes(p.user_id));const m=remaining.filter(p=>s.roles[p.user_id]==="mafia").length;const citizens=remaining.length-m;const end=m===0||m>=citizens;const next={...s,dead,phase:"night",votes:{},round:(s.round||1)+1,log:[...(s.log||[]),out?(members.find(p=>p.user_id===out)?.nickname+" 투표 탈락"):"투표 동률! 아무도 탈락하지 않았어."]};if(end){await finish({...next,result:m===0?"시민 팀 승리!":"마피아 팀 승리!"});return;}await saveState(next);}
async function resolveLiar(s){const votes={};Object.values(s.votes).forEach(id=>votes[id]=(votes[id]||0)+1);const ranked=Object.entries(votes).sort((a,b)=>b[1]-a[1]);const out=ranked[0]?.[0];const tied=ranked.length>1&&ranked[0][1]===ranked[1][1];const caught=!tied&&out===s.liar;await finish({...s,result:caught?"라이어를 찾았어! 시민 팀 승리":tied?"최다 득표 동률! 라이어 팀 승리":"라이어가 살아남았어! 라이어 팀 승리",log:[...(s.log||[]),"정답: "+s.word,"라이어: "+(members.find(p=>p.user_id===s.liar)?.nickname||"알 수 없음")]});}
async function raceStep(s,action){
  const kart=currentRoom.game_type==="kart";
  if(kart){
    const mePlayer=s.players.find(p=>p.id===currentUser);
    if(!mePlayer||mePlayer.action||mePlayer.distance>=(s.raceDistance||180))return;
    if(!["가속","드리프트","부스터"].includes(action))return;
    if(action==="부스터"&&(mePlayer.nitro||0)<=0)return showToast("니트로가 부족해! 드리프트로 충전해.");
    let players=s.players.map(p=>p.id===currentUser?{...p,action}:p);
    if(!players.every(p=>p.action))return saveState({...s,players,log:[...(s.log||[]),mePlayer.name+" 운전 전략 선택 완료"]});
    const event=s.trackEvents?.[((s.raceRound||1)-1)%((s.trackEvents||[]).length||1)]||{type:"straight"};
    players=players.map(p=>{
      let gain=0,nitro=p.nitro||0,heat=p.heat||0;
      if(p.action==="가속"){gain=12+Math.floor(Math.random()*5)+(heat>=3?-5:0);heat=Math.min(3,heat+1);}
      if(p.action==="드리프트"){gain=9+Math.floor(Math.random()*5);nitro=Math.min(3,nitro+1);heat=Math.max(0,heat-1);}
      if(p.action==="부스터"){gain=22+Math.floor(Math.random()*7);nitro=Math.max(0,nitro-1);heat=Math.min(3,heat+1);}
      if(event.type==="corner"){if(p.action==="드리프트")gain+=5;else gain-=3;}
      if(event.type==="slick"){if(p.action==="드리프트")gain+=4;else gain-=4;}
      if(event.type==="ramp"&&p.action==="부스터")gain+=5;
      if(event.type==="straight"&&p.action==="가속")gain+=3;
      if(event.type==="tunnel"&&p.action==="드리프트")gain+=1;
      return {...p,distance:Math.max(0,(p.distance||0)+Math.max(2,gain)),nitro,heat,action:null,lap:Math.min(3,Math.floor(((p.distance||0)+Math.max(2,gain))/60)+1)};
    });
    const raceRound=(s.raceRound||1)+1;
    const first=[...players].sort((a,b)=>b.distance-a.distance)[0];
    const done=players.some(p=>p.distance>=(s.raceDistance||180))||raceRound>(s.raceRounds||15);
    const next={...s,players,raceRound:done?s.raceRounds:raceRound,log:[...(s.log||[]),event.name+" 구간 종료 · "+players.map(p=>p.name+" "+Math.round(p.distance)+"m").join(" / ")]};
    if(done){const winner=[...players].sort((a,b)=>b.distance-a.distance)[0];await finish({...next,result:winner.name+" 우승! 최종 거리 "+Math.round(winner.distance)+"m"});return;}
    await saveState(next);return;
  }
  const player=s.players.find(p=>p.id===currentUser);
  if(!player||player.finished||player.eliminated)return;
  const obstacle=s.obstacles?.[player.stage];
  if(!obstacle||!obstacle.choices.includes(action))return;
  const correct=action===obstacle.answer;
  const players=s.players.map(p=>p.id!==currentUser?p:{
    ...p,stage:p.stage+1,lives:Math.max(0,(p.lives??3)-(correct?0:1)),
    combo:correct?(p.combo||0)+1:0,
    score:(p.score||0)+(correct?100+Math.min(5,p.combo||0)*20:0),
    finished:p.stage+1>=s.obstacles.length&&(correct||(p.lives??3)>1),
    eliminated:!correct&&(p.lives??3)<=1
  });
  const mine=players.find(p=>p.id===currentUser);
  const log=[...(s.log||[]),player.name+(correct?" "+obstacle.name+" 통과!":" "+obstacle.name+" 실패 · 체력 -1")];
  const allDone=players.every(p=>p.finished||p.eliminated);
  const next={...s,players,log};
  if(allDone){
    const ranked=[...players].sort((a,b)=>(Number(b.finished)-Number(a.finished))||b.score-a.score||b.stage-a.stage);
    await finish({...next,result:ranked[0].finished?ranked[0].name+" 장애물 코스 우승! ("+ranked[0].score+"점)": "전원 탈락! 최고 점수 "+ranked[0].score+"점"});
    return;
  }
  await saveState(next);
}
async function explodeBomb(){const s=session?.state;if(!s||s.deadline>Date.now()||!s.holder)return;const dead=[...(s.dead||[]),s.holder];const alive=members.filter(p=>!dead.includes(p.user_id));const log=[...(s.log||[]),members.find(p=>p.user_id===s.holder)?.nickname+"에게 폭탄이 터졌어!"];
  if(alive.length<=1){await finish({...s,dead,log,result:(alive[0]?.nickname||"생존자 없음")+" 최종 생존!"});return;}
  const holder=alive[Math.floor(Math.random()*alive.length)].user_id;
  await saveState({...s,dead,holder,deadline:Date.now()+12000,log});
}
async function passBomb(to){const s=session.state;if(s.holder!==currentUser||s.dead?.includes(to)||s.phase==="finished")return;if(!s.deadline||s.deadline<=Date.now())return showToast("이미 폭발 시간이 지났어!");const next={...s,holder:to,log:[...(s.log||[]),members.find(p=>p.user_id===currentUser)?.nickname+" → "+(members.find(p=>p.user_id===to)?.nickname||"친구")+"에게 폭탄 전달 (남은 시간 유지)"]};await saveState(next);}
async function chooseNumber(n){const s=session.state;if(s.phase!=="choose"||s.choices?.[currentUser]||n<1||n>9)return;const choices={...s.choices,[currentUser]:n};if(Object.keys(choices).length===members.length){const counts={};Object.values(choices).forEach(v=>counts[v]=(counts[v]||0)+1);const unique=Object.entries(choices).filter(([uid,v])=>counts[v]===1).map(([uid])=>uid);const score={...(s.score||{})};unique.forEach(uid=>score[uid]=(score[uid]||0)+1);const roundLog=unique.length?unique.map(uid=>members.find(p=>p.user_id===uid)?.nickname).join(", ")+" 점수 획득":"이번 라운드는 전원 점수 없음";const nextRound=(s.round||1)+1;const done=nextRound>(s.maxRounds||5);const top=Math.max(0,...Object.values(score));const champions=members.filter(p=>(score[p.user_id]||0)===top&&top>0).map(p=>p.nickname);const next={...s,choices,score,round:done?s.round:nextRound,phase:done?"finished":"choose",log:[...(s.log||[]),roundLog,...(done?["최종 점수 "+members.map(p=>p.nickname+" "+(score[p.user_id]||0)+"점").join(" · ")]:[])],result:done?(champions.length?champions.join(", ")+" 최종 우승!":"무승부!"):""};await saveState(next,done?"finished":"playing");}else await saveState({...s,choices});}
async function resolveNunchi(s){return chooseNumber(0);}
async function finish(s,ended=true){await saveState({...s,phase:ended?"finished":s.phase},ended?"finished":"playing");}
async function leaveRoom(){if(bombTimer){clearInterval(bombTimer);bombTimer=null;}try{await supabase.rpc("leave_room",{p_room_id:currentRoom.id});}catch(e){showToast(e.message);}if(roomChannel)await supabase.removeChannel(roomChannel);if(sessionChannel)await supabase.removeChannel(sessionChannel);roomChannel=sessionChannel=null;currentRoom=null;session=null;root().innerHTML="";}
async function showRoom(room){
  currentRoom=room;
  const auth=await supabase.auth.getUser();currentUser=auth.data.user?.id;
  if(!currentUser)throw new Error("로그인 정보를 확인할 수 없어.");
  await loadMembers();await loadSession();
  root().innerHTML='<div class="modal-backdrop" id="room-backdrop"><section class="modal room-modal" role="dialog" aria-modal="true"></section></div>';
  renderRoom();
  roomChannel=supabase.channel("room-members-"+room.id).on("postgres_changes",{event:"*",schema:"public",table:"room_players",filter:"room_id=eq."+room.id},async()=>{try{await loadMembers();if(!session)renderRoom();}catch(e){showToast(e.message);}}).subscribe();
  sessionChannel=supabase.channel("game-session-"+room.id).on("postgres_changes",{event:"*",schema:"public",table:"game_sessions",filter:"room_id=eq."+room.id},async()=>{try{await loadSession();renderRoom();}catch(e){showToast(e.message);}}).subscribe();
  root().querySelector("#room-backdrop").onclick=e=>{if(e.target.id==="room-backdrop")leaveRoom();};
  if(bombTimer)clearInterval(bombTimer);
  bombTimer=setInterval(async()=>{
    if(!currentRoom||currentRoom.game_type!=="bomb"||!session||session.phase==="finished")return;
    const timer=root().querySelector(".bomb-timer");
    const remaining=Math.max(0,((session.state?.deadline||Date.now())-Date.now())/1000);
    if(timer){timer.textContent=remaining.toFixed(1);const clock=timer.closest(".bomb-clock");if(clock)clock.classList.toggle("urgent",remaining<=4);}
    const now=Date.now();
    if(remaining<=0&&!bombResolving&&now-bombLastCheck>900){
      bombResolving=true;bombLastCheck=now;
      try{
        const {data,error}=await supabase.rpc("advance_bomb_if_expired",{p_room_id:currentRoom.id});
        if(error)throw error;
        if(data){session=data;renderRoom();}
      }catch(e){showToast(e.message||"폭탄 처리에 실패했어.");}
      finally{bombResolving=false;}
    }
  },250);
}
window.BJRoom={
 async create({nickname,gameType,maxPlayers}){const {data,error}=await supabase.rpc("create_room",{p_nickname:nickname,p_game_type:gameType,p_max_players:maxPlayers});if(error)throw error;await showRoom(data);},
 async join({nickname,code}){if(!/^[A-Z0-9]{6}$/.test(code))throw new Error("초대 코드는 영문 또는 숫자 6자리야.");const {data,error}=await supabase.rpc("join_room",{p_code:code,p_nickname:nickname});if(error)throw error;await showRoom(data);}
};