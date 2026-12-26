import "./style.css";
import { createClient } from "@supabase/supabase-js";
import mafiaThumb from "./assets/mafia.svg";
import liarThumb from "./assets/liar.svg";
import kartThumb from "./assets/kart.svg";
import obstacleThumb from "./assets/obstacle.svg";
import bombThumb from "./assets/bomb.svg";
import nunchiThumb from "./assets/nunchi.svg";

const games = [
  { id: "mafia", name: "마피아 게임", description: "친구들 사이에 숨어든 마피아를 찾아라", players: "4~8명", image: mafiaThumb, tone: "lavender" },
  { id: "liar", name: "라이어 게임", description: "정답을 모르는 단 한 명을 찾아라", players: "3~8명", image: liarThumb, tone: "mint" },
  { id: "kart", name: "카트 레이싱", description: "아이템 없이 실력으로 달리는 레이스", players: "2~6명", image: kartThumb, tone: "blue" },
  { id: "obstacle", name: "장애물 레이스", description: "끝까지 살아남아 결승선을 통과하라", players: "2~8명", image: obstacleThumb, tone: "yellow" },
  { id: "bomb", name: "폭탄 돌리기", description: "폭탄이 터지기 전에 친구에게 넘겨라", players: "3~8명", image: bombThumb, tone: "pink" },
  { id: "nunchi", name: "눈치 게임", description: "겹치지 않는 숫자를 외치는 사람이 승리", players: "2~8명", image: nunchiThumb, tone: "orange" }
];

const app = document.querySelector("#app");
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "https://ulwtlwkjukkjdsbqwbvs.supabase.co";
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_SPIUxKNo9keMjoew-BqODQ_wLYMv7O1";
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
window.BJ = { supabase, games, showToast: (message) => showToast(message) };
import("./room.js").catch(error => console.error("Room module load failed", error));
if (supabase) supabase.auth.getSession().then(async ({data,error}) => { if(error) throw error; if(!data.session){const result=await supabase.auth.signInAnonymously();if(result.error)throw result.error;} }).catch(error => showToast("서버 연결 실패: "+error.message));
let selectedGame = games[0];
let modalMode = "";
let nickname = localStorage.getItem("budae-nickname") || "";

const icon = (name) => {
  const paths = {
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14a5 5 0 0 1 3 4.6V20"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H3v2a5 5 0 0 0 5 5M17 6h4v2a5 5 0 0 1-5 5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    close: '<path d="m18 6-12 12M6 6l12 12"/>',
    game: '<rect x="3" y="7" width="18" height="12" rx="4"/><path d="M8 13h4M10 11v4M16 12h.01M18 15h.01"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
};

function render() {
  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#" aria-label="부대찌개 홈">
        <span class="brand-mark">ㅂ</span>
        <span>부대찌개</span>
      </a>
      <div class="top-actions">
        <button class="text-button" id="ranking-link">${icon("trophy")} 게임별 랭킹</button>
        <button class="profile-button" id="profile-button"><span class="profile-dot"></span><span>${escapeHtml(nickname || "닉네임 설정")}</span></button>
      </div>
    </header>

    <main>
      <section class="hero">
        <div class="hero-copy">
          <span class="eyebrow"><span class="eyebrow-dot"></span> FRIENDS ONLY GAME CLUB</span>
          <h1>오늘은 뭐 하고<br/><span>놀아볼까?</span></h1>
          <p>친구들이랑 모여서 가볍게 한 판.<br/>웃음이 끊이지 않는 우리만의 놀이터, 부대찌개.</p>
          <div class="hero-actions">
            <button class="primary-button" id="create-room">${icon("plus")} 방 만들기</button>
            <button class="secondary-button" id="join-room">초대 코드로 참가 ${icon("arrow")}</button>
          </div>
          <div class="hero-note">${icon("users")} 2~8명이 함께 즐기는 미니게임</div>
        </div>
        <div class="hero-art" aria-label="부대찌개 게임 모임 일러스트">
          <div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div>
          <div class="art-card art-card-one"><span class="art-symbol">?</span><b>WHO IS LIAR?</b></div>
          <div class="art-card art-card-two"><span class="art-symbol">!</span><b>READY?</b></div>
          <div class="art-center"><span class="pot-lid"></span><span class="pot-body"><i></i><i></i><i></i><i></i></span><span class="pot-handle left"></span><span class="pot-handle right"></span></div>
          <span class="spark spark-a"></span><span class="spark spark-b"></span><span class="spark spark-c"></span>
          <div class="art-caption">PLAY TOGETHER, LAUGH TOGETHER</div>
        </div>
      </section>

      <section class="games-section">
        <div class="section-heading">
          <div><span class="section-kicker">PICK YOUR GAME</span><h2>오늘의 게임</h2><p>하고 싶은 게임을 골라 친구들을 초대해 봐.</p></div>
          <span class="game-count">TOTAL <b>06</b></span>
        </div>
        <div class="game-grid">
          ${games.map((game, index) => `
            <article class="game-card ${game.tone}" data-game="${game.id}" tabindex="0" role="button" aria-label="${game.name} 선택">
              <div class="game-image"><img src="${game.image}" alt="" /><span class="game-number">0${index + 1}</span></div>
              <div class="game-info"><div class="game-title-row"><h3>${game.name}</h3><span class="player-count">${game.players}</span></div><p>${game.description}</p><span class="card-link">게임 선택 ${icon("arrow")}</span></div>
            </article>`).join("")}
        </div>
      </section>
      <footer><span class="footer-brand">부대찌개</span><span>친구들과 함께라서 더 재밌는 시간.</span><span class="footer-copy">© 2026 BUDAEJJIIGAE</span></footer>
    </main>
    <div id="modal-root"></div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
  `;

  document.querySelector("#create-room").addEventListener("click", () => openModal("create"));
  document.querySelector("#join-room").addEventListener("click", () => openModal("join"));
  document.querySelector("#profile-button").addEventListener("click", editNickname);
  document.querySelector("#ranking-link").addEventListener("click", showRankings);
  document.querySelectorAll(".game-card").forEach(card => {
    card.addEventListener("click", () => {
      selectedGame = games.find(game => game.id === card.dataset.game);
      openModal("create");
    });
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); card.click(); }
    });
  });
}

function openModal(mode) {
  modalMode = mode;
  const root = document.querySelector("#modal-root");
  const isCreate = mode === "create";
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button class="modal-close" id="modal-close" aria-label="닫기">${icon("close")}</button>
        <span class="modal-kicker">${isCreate ? "MAKE A ROOM" : "JOIN YOUR FRIENDS"}</span>
        <h2 id="modal-title">${isCreate ? "새로운 방 만들기" : "초대 코드로 참가하기"}</h2>
        <p class="modal-description">${isCreate ? "함께 플레이할 게임과 인원수를 정해 줘." : "친구가 공유한 초대 코드를 입력해 줘."}</p>
        <label class="field-label" for="room-nickname">내 닉네임</label>
        <input id="room-nickname" class="field-control" maxlength="12" placeholder="닉네임 (최대 12자)" value="${escapeHtml(nickname)}" />
        ${isCreate ? `
          <label class="field-label" for="game-select">플레이할 게임</label>
          <select id="game-select" class="field-control">${games.map(game => `<option value="${game.id}" ${game.id === selectedGame.id ? "selected" : ""}>${game.name}</option>`).join("")}</select>
          <label class="field-label" for="room-capacity">최대 인원</label>
          <select id="room-capacity" class="field-control"><option>4명</option><option>6명</option><option selected>8명</option></select>
        ` : `
          <label class="field-label" for="invite-code">초대 코드</label>
          <input id="invite-code" class="field-control code-input" maxlength="8" placeholder="예: ABC123" autocomplete="off"/>
        `}
        <p class="form-error" id="room-error"></p>
        <button class="primary-button modal-submit" id="modal-submit">${isCreate ? "방 만들기" : "참가하기"} ${icon("arrow")}</button>
      </section>
    </div>`;
  document.querySelector("#modal-close").addEventListener("click", closeModal);
  document.querySelector("#modal-backdrop").addEventListener("click", event => { if (event.target.id === "modal-backdrop") closeModal(); });
  document.querySelector("#modal-submit").addEventListener("click", async () => {
    const errorBox = document.querySelector("#room-error");
    const nextNickname = document.querySelector("#room-nickname").value.trim();
    if (!nextNickname || nextNickname.length > 12) { errorBox.textContent = "닉네임은 1~12자로 입력해 줘."; return; }
    nickname = nextNickname; localStorage.setItem("budae-nickname", nickname);
    if (!supabase) { errorBox.textContent = "Supabase 연결 정보가 없어. .env 설정이 필요해."; return; }
    const button = document.querySelector("#modal-submit"); button.disabled = true;
    try {
      if (isCreate) {
        selectedGame = games.find(game => game.id === document.querySelector("#game-select").value);
        const maxPlayers = Number.parseInt(document.querySelector("#room-capacity").value, 10);
        await window.BJRoom.create({ nickname, gameType: selectedGame.id, maxPlayers });
      } else {
        const code = document.querySelector("#invite-code").value.trim().toUpperCase();
        await window.BJRoom.join({ nickname, code });
      }
    } catch (error) { errorBox.textContent = error.message || "요청을 처리하지 못했어."; button.disabled = false; }
  });
}

function closeModal() { document.querySelector("#modal-root").innerHTML = ""; }

function editNickname() {
  const next = window.prompt("친구들에게 보여 줄 닉네임을 입력해 줘.", nickname);
  if (next === null) return;
  const clean = next.trim().slice(0, 12);
  if (!clean) { showToast("닉네임을 한 글자 이상 입력해 줘."); return; }
  nickname = clean;
  localStorage.setItem("budae-nickname", nickname);
  render();
  showToast("닉네임을 저장했어.");
}

function showRankings() {
  const root = document.querySelector("#modal-root");
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop"><section class="modal ranking-modal" role="dialog" aria-modal="true" aria-labelledby="ranking-title">
      <button class="modal-close" id="modal-close" aria-label="닫기">${icon("close")}</button>
      <span class="modal-kicker">GAME RANKINGS</span><h2 id="ranking-title">게임별 랭킹</h2>
      <p class="modal-description">전체 통합 랭킹 없이, 각 게임의 기록을 따로 보여줄 예정이야.</p>
      <div class="ranking-list">${games.map(game => `<div class="ranking-row"><span>${game.name}</span><b>기록 준비 중</b></div>`).join("")}</div>
      <div class="inline-notice">랭킹은 게임 기록을 저장하는 서버 기능을 연결한 뒤 공개할게.</div>
    </section></div>`;
  document.querySelector("#modal-close").addEventListener("click", closeModal);
  document.querySelector("#modal-backdrop").addEventListener("click", event => { if (event.target.id === "modal-backdrop") closeModal(); });
}

let toastTimer;
function showToast(message) {
  const toast = document.querySelector("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3200);
}
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

render();