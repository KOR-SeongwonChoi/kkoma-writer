/* global PROJECTS, SKILLS, PLACES, OUTFITS, SNACKS, RANKS, LINES, MESSAGES, APP_LINES, appInfo, drawScene, Sound */
'use strict';

const api = window.desk || {
  // 브라우저에서 미리보기할 때 쓰는 가짜 API
  load: async () => ({ save: null, settings: { inputMode: 'auto', alwaysOnTop: true, expanded: true }, imeAvailable: false }),
  save: () => {},
  onTyped: () => {},
  onHookFailed: () => {},
  setExpanded: () => {},
  setOnTop: () => {},
  setInputMode: () => {},
  imeStatus: async () => ({ detected: null, available: false, mode: 'auto' }),
  minimize: () => {},
  quit: () => {},
  ack: () => {},
  onFlush: () => {},
  cloudStatus: async () => ({ state: 'off', configured: false }),
  cloudSignIn: async () => ({ ok: false }),
  cloudSignUp: async () => ({ ok: false }),
  cloudSignOut: async () => {},
  setGuest: () => {},
  cloudChoice: () => {},
  cloudSyncNow: () => {},
  onCloudStatus: () => {},
  onCloudLoad: () => {},
  onCloudPrompt: () => {},
  onUpdateReady: () => {},
  installUpdate: () => {},
};

const $ = (id) => document.getElementById(id);
const MIN = 60 * 1000;
const WALK_MS = 3 * MIN;
const WALK_COOLDOWN = 30 * MIN;
const SLEEP_AFTER = 2 * MIN;
const QUIET_AFTER_TYPING = 2000; // 타자 치는 중에는 말 걸지 않기 (마지막 입력 후 2초)
const POMO_AWAY = 10 * MIN; // 집중 중 10분 입력 없으면 일시정지
const TIRED_AFTER = 50 * MIN; // 쉬지 않고 50분 일하면 쉬자고 함
const BREAK_GAP = 5 * MIN; // 5분 넘게 안 치면 쉰 걸로 본다

const POMO_MODES = {
  '20': { focus: 20, short: 5, long: 15, longEvery: 4, label: '20분 / 5분' },
  '50': { focus: 50, short: 10, long: 20, longEvery: 2, label: '50분 / 10분' },
};
const CHATTY = {
  quiet: { label: '조용히', idle: null, appCooldown: null },
  normal: { label: '보통', idle: [4 * MIN, 8 * MIN], appCooldown: 15 * MIN, appGlobal: 4 * MIN },
  chatty: { label: '자주', idle: [1.5 * MIN, 3 * MIN], appCooldown: 5 * MIN, appGlobal: 1.5 * MIN },
};

let S = null; // 저장되는 게임 상태
let settings = {};
let dirty = false;
let tab = 'projects';
let lastActivity = Date.now(); // 마지막 키 입력
let celebrateUntil = 0;
let stretchUntil = 0;
let bubbleUntil = 0;
let nextIdleLineAt = Date.now() + 3 * MIN;
let wasSleeping = false;
let animT = 0;
let confirmKey = null;
let typedLog = []; // [시각, 글자] 최근 10초
let workStart = Date.now();
let lastTiredAt = 0;
let lastFastLineAt = 0;
let sayQueue = null;
let appState = { kind: null, since: 0, chars: 0, reacted: true };
let appReactAt = {};
let lastAppReactAny = 0;
let breakTypingSaid = false;
let version = '';
let cloud = { state: 'off', configured: false };
let heldTyped = []; // 클라우드와 맞추는 동안 친 글자는 모아 뒀다가 넣는다
let closing = false;

// 다른 기기가 쓰는 중이거나 사용자가 고르는 중: 진행도 저장도 멈춘다
const frozen = () => cloud.state === 'blocked' || cloud.state === 'prompt';
// 맞추는 중에는 잠깐 미룬다
const onHold = () => frozen() || cloud.state === 'connecting' || closing;
// 진행을 바꾸는 행동을 막을 때. 막았으면 true
function refuse() {
  if (!onHold()) return false;
  showBubble(frozen() ? '지금은 다른 기기에서 쓰는 중이야.' : '잠깐만, 진행을 맞추는 중이야.', 2500);
  return true;
}

function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function esc(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function defaultState() {
  return {
    version: 2,
    money: 0,
    fame: 0,
    motivation: 80,
    skills: { speed: 0, quality: 0, scope: 0 },
    project: { id: 'diary', progress: 0 },
    place: 'room',
    outfit: 'hoodie',
    ownedPlaces: ['room'],
    ownedOutfits: ['hoodie'],
    flags: { debut: false },
    inbox: [],
    seenMessages: [],
    stats: {
      totalChars: 0, completed: 0, earned: 0, contests: 0, wins: 0, startedAt: Date.now(),
      daily: {}, appDaily: {}, appTotal: {}, stampsTotal: 0, stampDaily: {}, focusMin: 0,
    },
    walk: { until: 0, cooldownUntil: 0 },
    pomo: { state: 'idle', mode: '20', startedAt: 0, endsAt: 0, pausedAt: 0, count: 0, breakLong: false },
    sound: true,
    chatty: 'normal',
    bgm: 'cafe',
    bgmMuted: true, // 처음에는 소리 없이 시작
    kkomaTyping: false,
    volume: 50,
    greetedDay: '',
    nightWarnedAt: 0,
    rankIndex: 0,
  };
}

function mergeState(saved) {
  const d = defaultState();
  if (!saved) return d;
  // v1.1 -> v1.2: 분위기 소리 -> BGM, 자유 모드와 25분 모드 정리
  if (saved.bgm === undefined) {
    saved.bgm = saved.ambient === 'rain' ? 'rain' : 'cafe';
    saved.bgmMuted = !saved.ambient || saved.ambient === 'off';
    delete saved.ambient;
  }
  if (saved.pomo && !POMO_MODES[saved.pomo.mode]) saved.pomo.mode = '20';
  return {
    ...d,
    ...saved,
    skills: { ...d.skills, ...(saved.skills || {}) },
    flags: { ...d.flags, ...(saved.flags || {}) },
    stats: { ...d.stats, ...(saved.stats || {}) },
    walk: { ...d.walk, ...(saved.walk || {}) },
    pomo: { ...d.pomo, ...(saved.pomo || {}) },
  };
}

// ---------- 숫자 표시 ----------
function fmtNum(n) {
  return Math.floor(n).toLocaleString('ko-KR');
}
function fmtWon(n) {
  n = Math.floor(n);
  if (n < 10000) return `${n.toLocaleString('ko-KR')}원`;
  if (n < 100000000) {
    const man = n / 10000;
    return `${man >= 100 ? Math.floor(man).toLocaleString('ko-KR') : +man.toFixed(1)}만 원`;
  }
  const eok = n / 100000000;
  return `${+eok.toFixed(eok >= 10 ? 0 : 1)}억 원`;
}
function fmtClock(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- 계산 ----------
const place = () => PLACES.find((p) => p.id === S.place) || PLACES[0];
const projectDef = (id) => PROJECTS.find((p) => p.id === id);
const speedMult = () => (1 + 0.35 * S.skills.speed) * (place().speed || 1);
const payMult = () => (1 + 0.25 * S.skills.quality) * (place().pay || 1);
const drainMult = () => place().drain || 1;
const focusing = () => S.pomo.state === 'focus' && !S.pomo.pausedAt;
const focusBonus = () => (focusing() ? (S.place === 'rooftop' ? 1.3 : 1.2) : 1);
function motFactor() {
  if (S.motivation >= 50) return 1;
  if (S.motivation >= 20) return 0.8;
  return 0.5;
}
function contestChance(def) {
  return Math.min(0.85, def.contest.chance + 0.05 * S.skills.quality);
}
function rankIndexFor(fame) {
  let idx = 0;
  RANKS.forEach((r, i) => {
    if (fame >= r.fame) idx = i;
  });
  return idx;
}
function typingRate(now) {
  // 최근 5초 동안 1초에 몇 자
  let sum = 0;
  for (const [t, c] of typedLog) if (now - t < 5000) sum += c;
  return sum / 5;
}

// ---------- 소리 ----------
const SFX = {
  done: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.25]],
  buy: [[880, 0.06], [1175, 0.12]],
  lose: [[392, 0.15], [330, 0.25]],
  mail: [[988, 0.08], [1319, 0.12]],
  pomo: [[784, 0.12], [988, 0.12], [1175, 0.3]],
  breakEnd: [[659, 0.12], [784, 0.25]],
};
function beep(name) {
  if (S.sound) Sound.sfx(SFX[name]);
}
function notify(title, body) {
  try {
    new Notification(title, { body, silent: true });
  } catch {}
}
function applySoundSettings() {
  Sound.setBgmVolume(S.volume / 100);
  Sound.setBgmMuted(S.bgmMuted);
  Sound.setAmbient(S.bgm);
  Sound.setKkomaTyping(S.kkomaTyping, () => {
    const now = Date.now();
    const anim = currentAnim(now);
    return !isAsleep(anim) && !['away', 'window', 'phone'].includes(anim) && S.pomo.state !== 'break' && (focusing() || now - lastActivity < 3 * MIN);
  });
}

// ---------- 말풍선, 팝업 ----------
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function showBubble(text, ms) {
  const b = $('bubble');
  b.textContent = text;
  b.classList.remove('hidden');
  bubbleUntil = Date.now() + ms;
}
// 타자 치는 중이면 멈출 때까지 기다렸다가 말한다. force 면 바로.
function say(text, ms = 4500, force = false) {
  if (force || Date.now() - lastActivity > QUIET_AFTER_TYPING) showBubble(text, ms);
  else sayQueue = { text, ms, at: Date.now() };
}

let popupQueue = [];
// buttons: [{ label, light, onClick }], key 가 있는 팝업(클라우드)은 맨 앞에 선다
function showPopup(html, { buttons = [{ label: '확인' }], key = null } = {}) {
  const item = { html, buttons, key };
  if (key) {
    popupQueue = popupQueue.filter((p) => !p.key);
    popupQueue.unshift(item);
    renderPopup();
  } else {
    popupQueue.push(item);
    if (popupQueue.length === 1) renderPopup();
  }
}
function closeKeyedPopups() {
  if (!popupQueue.some((p) => p.key)) return;
  popupQueue = popupQueue.filter((p) => !p.key);
  renderPopup();
}
function renderPopup() {
  const box = $('popup');
  const item = popupQueue[0];
  if (!item) {
    box.classList.add('hidden');
    return;
  }
  box.innerHTML = item.html + '<div class="buttons"></div>';
  box.classList.remove('hidden');
  for (const b of item.buttons) {
    const btn = el(`<button class="close ${b.light ? 'light' : ''}">${b.label}</button>`);
    btn.onclick = () => {
      popupQueue = popupQueue.filter((p) => p !== item);
      renderPopup();
      if (b.onClick) b.onClick();
    };
    box.querySelector('.buttons').appendChild(btn);
  }
}

// ---------- 저장 ----------
function markDirty() {
  if (!frozen()) dirty = true;
}
function writeOut() {
  S.savedAt = Date.now();
  api.save(S);
  dirty = false;
}
function saveNow() {
  if (frozen()) return;
  if (onHold()) dirty = true; // 맞추기가 끝나면 저장한다
  else writeOut();
}
setInterval(() => {
  if (dirty && !onHold()) writeOut();
}, 5000);

function pruneOldDays() {
  const keys = Object.keys(S.stats.appDaily);
  if (keys.length <= 30) return;
  keys.sort().slice(0, keys.length - 30).forEach((k) => delete S.stats.appDaily[k]);
}

// ---------- 타이핑 처리 ----------
function onTyped(ev) {
  if (frozen() || closing) return;
  if (cloud.state === 'connecting') {
    heldTyped.push(ev);
    return;
  }
  const { units, keys, apps, app } = ev;
  const now = Date.now();
  const chars = (units || 0) / 3;
  if (keys > 0) {
    // 오래 쉬었다가 다시 시작하면 새 작업 구간
    if (now - lastActivity > BREAK_GAP) workStart = now;
    lastActivity = now;
    onWorkActivity(now);
  }
  if (wasSleeping && keys > 0) {
    wasSleeping = false;
    say(pick(LINES.wake), 2500);
  }
  if (app) trackApp(app, chars, now);
  if (!chars) return;

  if (chars > 0) typedLog.push([now, chars]);
  S.stats.totalChars = Math.max(0, S.stats.totalChars + chars);
  const tk = todayKey();
  S.stats.daily[tk] = Math.max(0, (S.stats.daily[tk] || 0) + chars);
  if (apps) {
    const day = (S.stats.appDaily[tk] = S.stats.appDaily[tk] || {});
    for (const [exe, u] of Object.entries(apps)) {
      const c = u / 3;
      day[exe] = Math.max(0, (day[exe] || 0) + c);
      S.stats.appTotal[exe] = Math.max(0, (S.stats.appTotal[exe] || 0) + c);
    }
    pruneOldDays();
  }
  markDirty();

  if (S.pomo.state === 'break' && chars > 0 && !breakTypingSaid) {
    breakTypingSaid = true;
    say(pick(LINES.breakTyping), 3500);
  }
  if (S.walk.until > now) return; // 산책 중에는 원고가 안 나간다
  if (!S.project) return;

  const def = projectDef(S.project.id);
  if (!def) return;
  S.project.progress = Math.max(0, S.project.progress + chars * speedMult() * motFactor() * focusBonus());
  if (chars > 0) S.motivation = Math.max(0, S.motivation - chars * 0.02 * drainMult());

  if (S.project.progress >= def.len) completeProject(def);
  renderStatus();
}

// 키를 누를 때마다: 포모도로 재개, 시간 인사
function onWorkActivity(now) {
  const p = S.pomo;
  if (p.state === 'focus' && p.pausedAt) {
    const paused = now - p.pausedAt;
    p.endsAt += paused;
    p.pausedAt = 0;
    say('다시 왔구나. 타이머 이어서 갈게.', 3000);
    markDirty();
  }
  const d = new Date(now);
  const h = d.getHours();
  const tk = todayKey(d);
  if (h >= 5 && h < 11 && S.greetedDay !== tk) {
    S.greetedDay = tk;
    if (S.chatty !== 'quiet') say(pick(LINES.morning), 4000);
  } else if (S.greetedDay !== tk && h >= 11) {
    S.greetedDay = tk; // 오전이 지나 처음 켰으면 아침 인사는 건너뜀
  }
  if (h >= 1 && h < 5 && now - S.nightWarnedAt > 60 * MIN) {
    S.nightWarnedAt = now;
    say(pick(LINES.night).replace('{h}', h), 5000);
  }
}

// 프로그램이 바뀌면, 그 프로그램에서 조금 친 뒤 멈췄을 때 한마디
function trackApp(exe, chars, now) {
  const kind = appInfo(exe).kind;
  if (kind !== appState.kind) appState = { kind, since: now, chars: 0, reacted: false };
  appState.chars += Math.max(0, chars);
}
function maybeReactToApp(now) {
  const cfg = CHATTY[S.chatty] || CHATTY.normal;
  if (!cfg.appCooldown || appState.reacted || appState.chars < 10) return;
  const lines = APP_LINES[appState.kind];
  if (!lines) {
    appState.reacted = true;
    return;
  }
  if (now - (appReactAt[appState.kind] || 0) < cfg.appCooldown || now - lastAppReactAny < cfg.appGlobal) return;
  appState.reacted = true;
  appReactAt[appState.kind] = now;
  lastAppReactAny = now;
  showBubble(pick(lines), 4000);
}

function completeProject(def) {
  S.stats.completed++;
  S.motivation = Math.min(100, S.motivation + 15);
  celebrateUntil = Date.now() + 4000;
  let html;
  if (def.contest) {
    S.stats.contests++;
    const chance = contestChance(def);
    const win = Math.random() < chance;
    if (win) {
      S.stats.wins++;
      S.money += def.contest.prize;
      S.stats.earned += def.contest.prize;
      S.fame += def.contest.fame;
      if (def.contest.debut) S.flags.debut = true;
      html = `<h3>당선!</h3><div class="from">${def.title}</div><div class="body">축하합니다! 당선 통보 전화가 왔어요.<br><br><span class="big">상금 ${fmtWon(def.contest.prize)}</span><br>명성 +${fmtNum(def.contest.fame)}${def.contest.debut ? '<br>이제 등단 작가입니다!' : ''}</div>`;
      beep('done');
      say('내가... 당선이라고?!', 5000, true);
    } else {
      S.fame += def.contest.loseFame;
      html = `<h3>아쉽게 낙선</h3><div class="from">${def.title}</div><div class="body">심사평에 이름이 짧게 언급됐어요. 다음엔 될 거예요.<br><br>명성 +${fmtNum(def.contest.loseFame)}<br>(당선 확률은 ${Math.round(chance * 100)}%였어요. 문장력을 올리면 높아져요.)</div>`;
      beep('lose');
      celebrateUntil = 0;
      say('괜찮아... 다음에 또 내면 돼.', 5000, true);
    }
  } else {
    const roll = 0.85 + Math.random() * 0.5;
    const pay = Math.round((def.pay * payMult() * roll) / 100) * 100;
    S.money += pay;
    S.stats.earned += pay;
    S.fame += def.fame;
    const verdict = roll > 1.25 ? '반응 대박!' : roll > 1.05 ? '반응 좋음' : roll > 0.95 ? '무난한 반응' : '반응 아쉬움';
    html = `<h3>원고 완성!</h3><div class="from">${def.title}</div><div class="body">${verdict}<br><br><span class="big">+${fmtWon(pay)}</span><br>명성 +${fmtNum(def.fame)}</div>`;
    beep('done');
    say(pick(['다 썼다!!', '탈고다!', '마침표 꾹.']), 4000, true);
  }
  showPopup(html);
  S.project = { id: def.id, progress: 0 }; // 같은 원고를 이어서 다시 쓴다
  checkProgression();
  markDirty();
  saveNow();
  renderAll();
}

function checkProgression() {
  const idx = rankIndexFor(S.fame);
  if (idx > S.rankIndex) {
    S.rankIndex = idx;
    showPopup(`<h3>새 칭호</h3><div class="body"><span class="big">${RANKS[idx].name}</span><br><br>명성 ${fmtNum(S.fame)}을 넘겼어요.</div>`);
  }
  // 시작 화면에서는 받지 않는다 (클라우드와 맞추기 전에 저장을 바꾸지 않게). 게임에 들어가면 바로 확인한다
  if (startPhase !== 'game' || onHold()) return;
  // 새 메시지는 한 번에 하나만 받는다. 조건을 여럿 넘겼으면 1분마다 하나씩 온다
  for (const m of MESSAGES) {
    if (!S.seenMessages.includes(m.id) && m.when(S)) {
      S.seenMessages.push(m.id);
      S.inbox.unshift({ id: m.id, from: m.from, text: m.text, at: Date.now(), read: false });
      beep('mail');
      markDirty();
      if (m.id === 'start') {
        showPopup(`<h3>메시지가 왔어요</h3><div class="from">보낸 사람: ${m.from}</div><div class="body">${m.text}</div>`);
        S.inbox[0].read = true;
      }
      renderStatus();
      if (settings.expanded && tab === 'records') renderTab();
      break;
    }
  }
}
// 시간과 날, 장소와 옷 구매처럼 따로 확인하지 않는 조건을 1분마다 본다
let lastMessageCheck = 0;
function checkMessagesNow(now) {
  if (now - lastMessageCheck < 60 * 1000 || onHold() || startPhase !== 'game') return;
  lastMessageCheck = now;
  checkProgression();
}

// ---------- 포모도로 ----------
function pomoStart() {
  const now = Date.now();
  const p = S.pomo;
  p.state = 'focus';
  p.startedAt = now;
  p.pausedAt = 0;
  p.endsAt = now + POMO_MODES[p.mode].focus * MIN;
  lastActivity = Math.max(lastActivity, now - 1000); // 시작하자마자 졸지 않게
  say(pick(LINES.pomoStart), 3000, true);
  markDirty();
  renderAll();
}

function giveStamps(n) {
  if (n <= 0) return;
  const tk = todayKey();
  S.stats.stampsTotal += n;
  S.stats.stampDaily[tk] = (S.stats.stampDaily[tk] || 0) + n;
}

function startBreak(minutes, long) {
  const now = Date.now();
  const p = S.pomo;
  p.state = 'break';
  p.startedAt = now;
  p.endsAt = now + minutes * MIN;
  p.breakLong = long;
  p.pausedAt = 0;
  breakTypingSaid = false;
  stretchUntil = now + 6000;
}

function pomoFinishFocus() {
  // 타이머가 다 됨 (25/5, 50/10)
  const p = S.pomo;
  const m = POMO_MODES[p.mode];
  p.count++;
  giveStamps(1);
  S.stats.focusMin += m.focus;
  const long = p.count % m.longEvery === 0;
  startBreak(long ? m.long : m.short, long);
  beep('pomo');
  notify('꼬마 작가', `집중 ${m.focus}분 끝! ${long ? m.long : m.short}분 쉬어요.`);
  showBubble(`${pick(LINES.pomoEnd)} ${long ? m.long : m.short}분 쉬자.`, 6000);
  markDirty();
  saveNow();
  renderAll();
}

function pomoButton() {
  if (refuse()) return;
  const p = S.pomo;
  if (p.state === 'idle') pomoStart();
  else if (p.state === 'focus') {
    if (confirmKey === 'pomo-stop') {
      confirmKey = null;
      p.state = 'idle';
      p.pausedAt = 0;
      say('괜찮아, 다음 세트에서 보자.', 3000, true);
      markDirty();
      renderAll();
    } else {
      confirmKey = 'pomo-stop';
      renderPomo();
      setTimeout(() => {
        if (confirmKey === 'pomo-stop') {
          confirmKey = null;
          renderPomo();
        }
      }, 3000);
    }
  } else if (p.state === 'break') {
    p.state = 'idle';
    markDirty();
    pomoStart();
  }
}

function pomoTick(now) {
  const p = S.pomo;
  if (p.state === 'focus') {
    if (!p.pausedAt && now - lastActivity > POMO_AWAY) {
      p.pausedAt = lastActivity + POMO_AWAY;
      showBubble(pick(LINES.away), 5000);
      markDirty();
    }
    if (!p.pausedAt && now >= p.endsAt) pomoFinishFocus();
  } else if (p.state === 'break') {
    if (S.motivation < 100) S.motivation = Math.min(100, S.motivation + (p.breakLong ? 10 : 6) * (166 / MIN));
    if (now >= p.endsAt) {
      p.state = 'idle';
      beep('breakEnd');
      notify('꼬마 작가', '쉬는 시간 끝. 다시 해 볼까요?');
      showBubble(pick(LINES.breakEnd), 6000);
      markDirty();
      renderAll();
    }
  }
}

function renderPomo() {
  const p = S.pomo;
  const now = Date.now();
  const btn = $('pomo-btn');
  const label = $('pomo-label');
  const time = $('pomo-time');
  const stamps = S.stats.stampDaily[todayKey()] || 0;
  $('pomo').className = 'pomo ' + p.state + (p.pausedAt ? ' paused' : '');
  if (p.state === 'idle') {
    btn.textContent = '집중 시작';
    label.textContent = POMO_MODES[p.mode].label;
    time.textContent = `오늘 도장 ${stamps}`;
  } else if (p.state === 'focus') {
    btn.textContent = confirmKey === 'pomo-stop' ? '정말 그만?' : '그만';
    label.textContent = p.pausedAt ? '집중 (일시정지)' : `집중 중${focusing() ? ` 진행 x${focusBonus()}` : ''}`;
    const ref = p.pausedAt || now;
    time.textContent = fmtClock(p.endsAt - ref);
  } else {
    btn.textContent = '바로 시작';
    label.textContent = p.breakLong ? '긴 휴식' : '휴식';
    time.textContent = fmtClock(p.endsAt - now);
  }
}

// ---------- 행동 ----------
function startProject(id) {
  if (refuse()) return;
  const def = projectDef(id);
  if (!def || def.tier > S.skills.scope) return;
  const cur = S.project && projectDef(S.project.id);
  if (cur && S.project.id !== id && S.project.progress / cur.len > 0.05 && confirmKey !== 'proj:' + id) {
    confirmKey = 'proj:' + id;
    renderTab();
    return;
  }
  confirmKey = null;
  S.project = { id, progress: S.project && S.project.id === id ? S.project.progress : 0 };
  showBubble(`좋아, ${def.title}!`, 3000);
  markDirty();
  renderAll();
}

function buySkill(key) {
  if (refuse()) return;
  const sk = SKILLS[key];
  const lv = S.skills[key];
  if (lv >= sk.max) return;
  const cost = sk.cost(lv);
  if (S.money < cost) return;
  if (sk.fameReq && S.fame < sk.fameReq(lv)) return;
  S.money -= cost;
  S.skills[key]++;
  beep('buy');
  showBubble(key === 'scope' ? '더 큰 이야기도 쓸 수 있을 것 같아!' : '실력이 늘었다!', 3000);
  checkProgression();
  markDirty();
  renderAll();
}

function buySnack(id) {
  if (refuse()) return;
  const sn = SNACKS.find((s) => s.id === id);
  if (!sn || S.money < sn.price || S.motivation >= 100) return;
  S.money -= sn.price;
  S.motivation = Math.min(100, S.motivation + sn.mot);
  beep('buy');
  showBubble(`${sn.name} 최고! 힘이 난다.`, 3000);
  markDirty();
  renderAll();
}

function goWalk() {
  if (refuse()) return;
  const now = Date.now();
  if (S.walk.until > now || S.walk.cooldownUntil > now) return;
  S.walk.until = now + WALK_MS;
  S.walk.cooldownUntil = now + WALK_COOLDOWN;
  $('bubble').classList.add('hidden');
  markDirty();
  renderAll();
}

function itemUnlocked(item, owned) {
  if (owned.includes(item.id)) return true;
  return !!item.stamps && S.stats.stampsTotal >= item.stamps;
}

function buyOrEquip(kind, id) {
  if (refuse()) return;
  const list = kind === 'place' ? PLACES : OUTFITS;
  const owned = kind === 'place' ? S.ownedPlaces : S.ownedOutfits;
  const item = list.find((x) => x.id === id);
  if (!item) return;
  if (!owned.includes(id)) {
    if (item.stamps) {
      if (S.stats.stampsTotal < item.stamps) return;
    } else {
      if (S.money < item.price) return;
      S.money -= item.price;
    }
    owned.push(id);
    beep('buy');
  }
  if (kind === 'place') {
    S.place = id;
    showBubble(`${item.name}에서 해 볼까.`, 3000);
  } else {
    S.outfit = id;
    showBubble('어때, 잘 어울려?', 3000);
  }
  markDirty();
  renderAll();
}

// ---------- 화면: 상태 ----------
function renderStatus() {
  const def = S.project && projectDef(S.project.id);
  const now = Date.now();
  if (def) {
    $('proj-title').textContent = def.title;
    $('proj-count').textContent = `${fmtNum(Math.min(S.project.progress, def.len))} / ${fmtNum(def.len)}자`;
  } else {
    $('proj-title').textContent = '원고 없음';
    $('proj-count').textContent = '';
  }
  if (S.walk.until > now) $('proj-count').textContent = `산책 중 ${fmtClock(S.walk.until - now)}`;
  const ms = $('manuscript');
  if (ms.children.length !== 20) ms.innerHTML = '<span></span>'.repeat(20);
  const ratio = def ? Math.min(1, S.project.progress / def.len) : 0;
  const filled = ratio * 20;
  [...ms.children].forEach((c, i) => {
    c.className = i < Math.floor(filled) ? 'on' : i < filled ? 'part' : '';
    if (c.className === 'part') c.style.setProperty('--w', `${Math.max(1, Math.round((filled - i) * 10))}px`);
  });
  const m = S.motivation;
  const fill = $('mot-fill');
  fill.style.width = `${m}%`;
  fill.className = m >= 50 ? '' : m >= 20 ? 'mid' : 'low';
  $('mot-text').textContent = Math.round(m);
  $('money').textContent = fmtWon(S.money);
  $('fame').textContent = `명성 ${fmtNum(S.fame)}`;
  $('rank').textContent = RANKS[rankIndexFor(S.fame)].name;
  const unread = S.inbox.filter((x) => !x.read).length;
  $('mail-count').textContent = unread;
  $('mail-count').classList.toggle('hidden', unread === 0);
  renderPomo();
}

// ---------- 화면: 탭 ----------
function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstChild;
}

function renderTab() {
  const body = $('tab-body');
  const scroll = body.scrollTop;
  body.innerHTML = '';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  ({ projects: tabProjects, skills: tabSkills, shop: tabShop, records: tabRecords })[tab](body);
  body.scrollTop = scroll;
}

function tabProjects(body) {
  const tierNames = ['습작', '연재와 응모', '공모전과 칼럼', '청탁과 유료 연재', '장편과 문학상', '대본과 대하소설'];
  for (let tier = 0; tier <= 5; tier++) {
    const locked = tier > S.skills.scope;
    body.appendChild(el(`<div class="section-title">${tierNames[tier]}${locked ? `<small>기획력 ${tier}단계 필요</small>` : ''}</div>`));
    if (locked && tier > S.skills.scope + 1) {
      body.appendChild(el(`<div class="card locked"><div class="info"><div class="desc">아직 상상도 안 되는 세계다.</div></div></div>`));
      continue;
    }
    for (const p of PROJECTS.filter((x) => x.tier === tier)) {
      const cur = S.project && S.project.id === p.id;
      const reward = p.contest
        ? `공모전: 당선 ${Math.round(contestChance(p) * 100)}%, 상금 ${fmtWon(p.contest.prize)}`
        : `약 ${fmtWon(p.pay * payMult())}, 명성 +${fmtNum(p.fame)}`;
      const asking = confirmKey === 'proj:' + p.id;
      const card = el(`<div class="card ${cur ? 'current' : ''} ${locked ? 'locked' : ''}">
        <div class="info"><div class="name">${p.title}</div>
        <div class="meta">${fmtNum(p.len)}자 | ${reward}</div>
        <div class="desc">${asking ? '지금 원고 진행이 사라져요. 그래도 바꿀까요?' : p.desc}</div></div>
        <button class="btn ${asking ? 'warn' : ''}" ${locked || cur ? 'disabled' : ''}>${cur ? '쓰는 중' : asking ? '바꾸기' : '쓰기'}</button></div>`);
      card.querySelector('button').onclick = () => startProject(p.id);
      body.appendChild(card);
    }
  }
}

function tabSkills(body) {
  body.appendChild(el(`<div class="section-title">작가 실력<small>원고료로 배워요</small></div>`));
  for (const key of ['speed', 'quality', 'scope']) {
    const sk = SKILLS[key];
    const lv = S.skills[key];
    const maxed = lv >= sk.max;
    const cost = maxed ? 0 : sk.cost(lv);
    const fameReq = sk.fameReq && !maxed ? sk.fameReq(lv) : 0;
    const ok = !maxed && S.money >= cost && S.fame >= fameReq;
    const next = maxed ? '최고 단계' : `다음: ${sk.desc(lv + 1)}`;
    const req = maxed ? '' : `${fmtWon(cost)}${fameReq ? `, 명성 ${fmtNum(fameReq)} 필요` : ''}`;
    const card = el(`<div class="card"><div class="info">
      <div class="name">${sk.name} <small>Lv.${lv}</small></div>
      <div class="meta">${sk.desc(lv)}</div>
      <div class="desc">${next}<br>${req}</div></div>
      <button class="btn" ${ok ? '' : 'disabled'}>${maxed ? '완료' : '배우기'}</button></div>`);
    card.querySelector('button').onclick = () => buySkill(key);
    body.appendChild(card);
  }
  body.appendChild(el(`<div class="opt"><div class="note">원고 진행 = 친 글자 수 x 타자 속도 x 의욕 보정 x 집중 보너스<br>의욕이 50 아래면 0.8배, 20 아래면 0.5배로 느려져요. 포모도로 집중 중에는 1.2배예요.<br>한글 1글자 = 1자, 숫자와 기호 1개 = 1자, 영문 3글자 = 1자. 같은 글자를 연달아 치면 2개까지만 세요 (숫자는 4개).</div></div>`));
}

function tabShop(body) {
  const now = Date.now();
  body.appendChild(el(`<div class="section-title">간식<small>의욕 회복</small></div>`));
  for (const sn of SNACKS) {
    const ok = S.money >= sn.price && S.motivation < 100;
    const card = el(`<div class="card"><div class="info"><div class="name">${sn.name}</div><div class="meta">의욕 +${sn.mot}</div></div><button class="btn" ${ok ? '' : 'disabled'}>${fmtWon(sn.price)}</button></div>`);
    card.querySelector('button').onclick = () => buySnack(sn.id);
    body.appendChild(card);
  }
  const walking = S.walk.until > now;
  const cooling = !walking && S.walk.cooldownUntil > now;
  const walkCard = el(`<div class="card"><div class="info"><div class="name">동네 산책</div>
    <div class="meta">3분 동안 자리를 비우고, 의욕을 다 채워서 돌아와요</div>
    <div class="desc">${walking ? '지금 산책 중이에요.' : cooling ? `${Math.ceil((S.walk.cooldownUntil - now) / 60000)}분 뒤에 다시 갈 수 있어요.` : '산책하는 동안 친 글자는 원고에 들어가지 않아요.'}</div></div>
    <button class="btn" ${walking || cooling ? 'disabled' : ''}>무료</button></div>`);
  walkCard.querySelector('button').onclick = goWalk;
  body.appendChild(walkCard);

  const itemCard = (kind, it) => {
    const owned = kind === 'place' ? S.ownedPlaces : S.ownedOutfits;
    const on = (kind === 'place' ? S.place : S.outfit) === it.id;
    const have = owned.includes(it.id);
    const unlocked = itemUnlocked(it, owned);
    let label, enabled;
    if (on) {
      label = kind === 'place' ? '사용 중' : '입는 중';
      enabled = false;
    } else if (have || (it.stamps && unlocked)) {
      label = kind === 'place' ? '이동' : '입기';
      enabled = true;
    } else if (it.stamps) {
      label = `도장 ${S.stats.stampsTotal}/${it.stamps}`;
      enabled = false;
    } else {
      label = fmtWon(it.price);
      enabled = S.money >= it.price;
    }
    const desc = [it.effect, it.stamps ? `포모도로 도장 ${it.stamps}개를 모으면 열려요.` : ''].filter(Boolean).join(' ');
    const card = el(`<div class="card ${on ? 'current' : ''}"><div class="info"><div class="name">${it.name}</div>${desc ? `<div class="desc">${desc}</div>` : ''}</div><button class="btn" ${enabled ? '' : 'disabled'}>${label}</button></div>`);
    card.querySelector('button').onclick = () => buyOrEquip(kind, it.id);
    return card;
  };
  body.appendChild(el(`<div class="section-title">작업 장소</div>`));
  PLACES.forEach((p) => body.appendChild(itemCard('place', p)));
  body.appendChild(el(`<div class="section-title">옷<small>꾸미기용</small></div>`));
  OUTFITS.forEach((o) => body.appendChild(itemCard('outfit', o)));
}

function appBars(map, limit) {
  const rows = Object.entries(map || {})
    .map(([exe, c]) => [appInfo(exe), c])
    .filter(([info, c]) => c >= 1 && info.kind !== 'self');
  // 같은 표시 이름끼리 합치기
  const merged = {};
  rows.forEach(([info, c]) => (merged[info.name] = (merged[info.name] || 0) + c));
  const list = Object.entries(merged).sort((a, b) => b[1] - a[1]).slice(0, limit);
  if (!list.length) return '<div class="note">아직 기록이 없어요.</div>';
  const max = list[0][1];
  return list
    .map(([name, c]) => `<div class="app-row"><span class="app-name">${esc(name)}</span><span class="app-bar"><span style="width:${Math.max(2, Math.round((c / max) * 100))}%"></span></span><span class="app-num">${fmtNum(c)}자</span></div>`)
    .join('');
}

function tabRecords(body) {
  const tk = todayKey();
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ key: todayKey(d), label: i === 0 ? '오늘' : `${d.getMonth() + 1}/${d.getDate()}` });
  }
  const vals = days.map((d) => S.stats.daily[d.key] || 0);
  const max = Math.max(1, ...vals);
  const started = new Date(S.stats.startedAt);
  const focusH = Math.floor(S.stats.focusMin / 60);
  body.appendChild(el(`<div class="stats">
    <div class="stat"><div class="k">오늘 쓴 글자</div><div class="v">${fmtNum(S.stats.daily[tk] || 0)}자</div></div>
    <div class="stat"><div class="k">지금까지 쓴 글자</div><div class="v">${fmtNum(S.stats.totalChars)}자</div></div>
    <div class="stat"><div class="k">오늘 도장 / 전체</div><div class="v">${S.stats.stampDaily[tk] || 0} / ${S.stats.stampsTotal}개</div></div>
    <div class="stat"><div class="k">포모도로 집중 시간</div><div class="v">${focusH ? `${focusH}시간 ` : ''}${S.stats.focusMin % 60}분</div></div>
    <div class="stat"><div class="k">완성한 원고</div><div class="v">${fmtNum(S.stats.completed)}편</div></div>
    <div class="stat"><div class="k">공모전 당선</div><div class="v">${S.stats.wins} / ${S.stats.contests}회</div></div>
    <div class="stat"><div class="k">번 돈</div><div class="v">${fmtWon(S.stats.earned)}</div></div>
    <div class="stat"><div class="k">함께한 지</div><div class="v">${Math.floor((Date.now() - S.stats.startedAt) / 86400000) + 1}일째</div></div>
  </div>`));
  const chart = el(`<div class="chart"><div class="section-title" style="margin:0 0 4px">최근 7일<small>${started.getFullYear()}.${started.getMonth() + 1}.${started.getDate()}부터</small></div><div class="bars"></div><div class="labels"></div></div>`);
  days.forEach((d, i) => {
    const h = Math.round((vals[i] / max) * 48);
    chart.querySelector('.bars').appendChild(el(`<div class="b ${d.key === tk ? 'today' : ''}"><span class="num">${vals[i] >= 1 ? fmtNum(vals[i]) : ''}</span><div class="fill" style="height:${h}px"></div></div>`));
    chart.querySelector('.labels').appendChild(el(`<span>${d.label}</span>`));
  });
  body.appendChild(chart);
  body.appendChild(el(`<div class="chart"><div class="section-title" style="margin:0 0 6px">오늘 프로그램별<small>내용은 기록하지 않아요</small></div>${appBars(S.stats.appDaily[tk], 6)}</div>`));
  body.appendChild(el(`<div class="chart"><div class="section-title" style="margin:0 0 6px">지금까지 프로그램별</div>${appBars(S.stats.appTotal, 6)}</div>`));
  body.appendChild(el(`<div class="section-title">받은 메시지</div>`));
  if (!S.inbox.length) body.appendChild(el(`<div class="mail"><div class="text">아직 메시지가 없어요.</div></div>`));
  for (const m of S.inbox) {
    const d = new Date(m.at);
    body.appendChild(el(`<div class="mail ${m.read ? '' : 'unread'}"><div class="from">${m.from}<small>${d.getMonth() + 1}/${d.getDate()}</small></div><div class="text">${m.text}</div></div>`));
  }
  let changed = false;
  S.inbox.forEach((m) => {
    if (!m.read) {
      m.read = true;
      changed = true;
    }
  });
  if (changed) {
    markDirty();
    setTimeout(renderStatus, 1500);
  }
}

function segment(options, current, onPick) {
  const seg = el(`<div class="seg"></div>`);
  for (const [value, label] of options) {
    const b = el(`<button>${label}</button>`);
    b.classList.toggle('on', value === current);
    b.onclick = () => onPick(value);
    seg.appendChild(b);
  }
  return seg;
}

let imePoll = null;
let settingsOpen = false;
function openSettings(open) {
  settingsOpen = open;
  confirmKey = null;
  $('settings-sheet').classList.toggle('hidden', !open);
  $('btn-gear').classList.toggle('on', open);
  if (open) {
    $('settings-body').scrollTop = 0;
    renderSettings();
  } else {
    clearInterval(imePoll);
  }
}
const ICON_SOUND = '<svg viewBox="0 0 16 16" width="19" height="19" shape-rendering="crispEdges"><path d="M2 6h3l4-3v10l-4-3H2z" fill="#2b1d16"/><path d="M11 5.5c1 .8 1 4.2 0 5M12.8 3.8c2 1.8 2 6.6 0 8.4" stroke="#2b1d16" stroke-width="1.3" fill="none"/></svg>';
const ICON_MUTED = '<svg viewBox="0 0 16 16" width="19" height="19" shape-rendering="crispEdges"><path d="M2 6h3l4-3v10l-4-3H2z" fill="#2b1d16"/><path d="M1.5 14.5L14.5 1.5" stroke="#d9603b" stroke-width="2"/></svg>';
function renderSettings() {
  const body = $('settings-body');
  const scroll = body.scrollTop;
  body.innerHTML = '';
  cloudBox = el('<div class="opt"></div>');
  body.appendChild(cloudBox);
  paintCloudBox(true);
  // 포모도로
  const pomo = el(`<div class="opt"><div class="name"><b>포모도로</b></div><div class="note">창 아래 집중 시작 버튼으로 켜요. 집중 중에는 원고 진행이 1.2배이고, 한 세트를 마치면 도장을 받아요. 4세트(50분은 2세트)마다 길게 쉬어요.</div></div>`);
  pomo.insertBefore(
    segment(Object.entries(POMO_MODES).map(([k, v]) => [k, v.label]), S.pomo.mode, (v) => {
      if (S.pomo.state !== 'idle') {
        showBubble('지금 세트가 끝나면 바꿀 수 있어.', 3000);
        return;
      }
      S.pomo.mode = v;
      S.pomo.count = 0;
      markDirty();
      renderStatus();
      renderSettings();
    }),
    pomo.querySelector('.note')
  );
  body.appendChild(pomo);

  // 말풍선
  const talk = el(`<div class="opt"><div class="name"><b>꼬마 작가 말풍선</b></div><div class="note">타자 치는 동안에는 말을 걸지 않아요. 조용히로 두면 포모도로, 원고 완성, 늦은 밤 안내만 말해요.</div></div>`);
  talk.insertBefore(
    segment(Object.entries(CHATTY).map(([k, v]) => [k, v.label]), S.chatty, (v) => {
      S.chatty = v;
      nextIdleLineAt = Date.now() + 60000;
      markDirty();
      renderSettings();
    }),
    talk.querySelector('.note')
  );
  body.appendChild(talk);

  // BGM
  const snd = el(`<div class="opt"><div class="name"><b>BGM</b></div>
    <div class="vol"><button class="mute" id="btn-mute" title="소리 켜기/끄기"></button><input type="range" id="vol" min="0" max="100"> <span id="vol-num"></span></div>
    <label><input type="checkbox" id="chk-kkoma"> 꼬마 작가 타자 소리 (옆에서 가끔 쳐요)</label>
    <label><input type="checkbox" id="chk-sound"> 효과음 (완성, 알림)</label></div>`);
  snd.insertBefore(
    segment([['cafe', '카페'], ['rain', '빗소리']], S.bgm, (v) => {
      S.bgm = v;
      applySoundSettings();
      markDirty();
      renderSettings();
    }),
    snd.querySelector('.vol')
  );
  const muteBtn = snd.querySelector('#btn-mute');
  const paintMute = () => {
    muteBtn.innerHTML = S.bgmMuted ? ICON_MUTED : ICON_SOUND;
    muteBtn.classList.toggle('muted', S.bgmMuted);
    snd.querySelector('.vol').classList.toggle('muted', S.bgmMuted);
  };
  paintMute();
  muteBtn.onclick = () => {
    S.bgmMuted = !S.bgmMuted;
    Sound.setBgmMuted(S.bgmMuted);
    paintMute();
    markDirty();
  };
  snd.querySelector('#chk-kkoma').checked = S.kkomaTyping;
  snd.querySelector('#chk-kkoma').onchange = (e) => {
    S.kkomaTyping = e.target.checked;
    applySoundSettings();
    markDirty();
  };
  snd.querySelector('#chk-sound').checked = S.sound;
  snd.querySelector('#chk-sound').onchange = (e) => {
    S.sound = e.target.checked;
    markDirty();
  };
  const vol = snd.querySelector('#vol');
  vol.value = S.volume;
  snd.querySelector('#vol-num').textContent = S.volume;
  vol.oninput = (e) => {
    S.volume = +e.target.value;
    snd.querySelector('#vol-num').textContent = S.volume;
    Sound.setBgmVolume(S.volume / 100);
    markDirty();
  };
  body.appendChild(snd);

  // 입력 감지
  const mode = settings.inputMode || 'auto';
  const opt = el(`<div class="opt"><div class="name"><b>입력 언어 감지</b></div>
    <div class="note" id="ime-now">지금 상태 확인 중...</div>
    <div class="note">한글은 완성된 글자 수(안녕 = 2자), 영문은 3글자에 1자, 숫자와 기호는 1개에 1자로 세요. 자동 감지가 어떤 프로그램에서 안 맞으면 직접 골라 주세요.</div></div>`);
  opt.insertBefore(
    segment([['auto', '자동'], ['ko', '항상 한글'], ['en', '항상 영문']], mode, (v) => {
      settings.inputMode = v;
      api.setInputMode(v);
      renderSettings();
    }),
    opt.querySelector('#ime-now')
  );
  body.appendChild(opt);

  const opt2 = el(`<div class="opt"><label><input type="checkbox" id="chk-top"> 항상 다른 창 위에 띄우기</label></div>`);
  opt2.querySelector('#chk-top').checked = settings.alwaysOnTop !== false;
  opt2.querySelector('#chk-top').onchange = (e) => {
    settings.alwaysOnTop = e.target.checked;
    api.setOnTop(e.target.checked);
  };
  body.appendChild(opt2);

  const asking = confirmKey === 'reset';
  const opt3 = el(`<div class="opt"><div class="note">입력한 내용은 저장하거나 보내지 않아요. 몇 글자를 쳤는지와 어느 프로그램이었는지만 저장해요. 클라우드 동기화에 로그인하면 이 숫자들과 기기 이름이 내 클라우드에도 저장돼요.</div>
    <button class="btn ${asking ? 'warn' : 'light'}">${asking ? '정말 처음부터 다시 할까요? 한 번 더 누르면 초기화' : '처음부터 다시 하기'}</button></div>`);
  opt3.querySelector('button').onclick = () => {
    if (confirmKey !== 'reset') {
      confirmKey = 'reset';
      renderSettings();
      return;
    }
    confirmKey = null;
    if (refuse()) return;
    S = defaultState();
    checkProgression();
    applySoundSettings();
    saveNow();
    renderAll();
    renderSettings();
  };
  body.appendChild(opt3);
  body.appendChild(el(`<div class="opt"><div class="note">꼬마 작가 ${version ? `v${version}` : ''} | 글꼴: 갈무리 (SIL OFL)</div></div>`));
  body.scrollTop = scroll;

  const update = async () => {
    const st = await api.imeStatus();
    const now = document.getElementById('ime-now');
    if (!now) return;
    if (st.mode !== 'auto') {
      now.innerHTML = `직접 지정: <span class="dot ${st.mode}"></span>${st.mode === 'ko' ? '한글' : '영문'}로 셉니다.`;
    } else if (!st.available) {
      now.textContent = '이 컴퓨터에서는 자동 감지를 쓸 수 없어 한글로 셉니다.';
    } else if (st.detected === null) {
      now.textContent = '아무 창에서나 글자를 쳐 보면 감지 결과가 나와요.';
    } else {
      now.innerHTML = `마지막으로 감지한 입력: <span class="dot ${st.detected ? 'ko' : 'en'}"></span>${st.detected ? '한글' : '영문'}`;
    }
  };
  update();
  clearInterval(imePoll);
  imePoll = setInterval(() => {
    if (settingsOpen) update();
    else clearInterval(imePoll);
  }, 1000);
}

// ---------- 클라우드 ----------
let cloudBox = null;
let cloudBoxKind = '';
let cloudDraft = '';
let cloudMsg = '';
let cloudBusy = false;

const CLOUD_TEXT = {
  off: ['', ''],
  signedout: ['', ''],
  connecting: ['busy', '맞추는 중'],
  synced: ['ok', '동기화됨'],
  offline: ['bad', '연결 안 됨'],
  blocked: ['bad', '다른 기기에서 쓰는 중'],
  prompt: ['bad', '선택을 기다리는 중'],
};
function cloudStateText() {
  const text = (CLOUD_TEXT[cloud.state] || ['', ''])[1];
  if (cloud.state === 'synced' && cloud.lastSyncAt) {
    const d = new Date(cloud.lastSyncAt);
    return `${text} (${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')})`;
  }
  if (cloud.state === 'blocked' && cloud.other) return `${cloud.other}에서 쓰는 중`;
  return text;
}
function renderCloud() {
  const cls = (CLOUD_TEXT[cloud.state] || [''])[0];
  const dot = $('cloud-dot');
  dot.className = 'cloud-dot ' + (cls || 'hidden');
  dot.title = `클라우드: ${cloudStateText()}${cloud.message ? `\n${cloud.message}` : ''}`;
  const strip = $('cloud-strip');
  strip.classList.toggle('hidden', cloud.state !== 'blocked');
  strip.querySelector('span').textContent = `${cloud.other || '다른 기기'}에서 쓰는 중`;
  paintCloudBox(false);
}
function paintCloudBox(force) {
  if (!cloudBox || !settingsOpen) return;
  const kind = !cloud.configured ? 'off' : cloud.email ? 'in' : 'out';
  // 로그인 칸에 적던 내용이 지워지지 않게, 모양이 바뀔 때만 새로 그린다
  if (force || kind !== cloudBoxKind) {
    cloudBoxKind = kind;
    cloudBox.innerHTML = '<div class="name"><b>클라우드 동기화</b></div>';
    if (kind === 'off') cloudBox.appendChild(el('<div class="note">아직 클라우드 설정이 없어요. 진행은 이 컴퓨터에만 저장돼요.</div>'));
    if (kind === 'out') paintSignIn();
    if (kind === 'in') paintAccount();
  }
  if (kind === 'out') {
    const note = cloudBox.querySelector('.error');
    note.textContent = cloudMsg || cloud.message || '';
    note.classList.toggle('hidden', !note.textContent);
    cloudBox.querySelectorAll('button').forEach((b) => (b.disabled = cloudBusy));
  }
  if (kind === 'in') {
    cloudBox.querySelector('.st').textContent = cloudStateText();
    const note = cloudBox.querySelector('.error');
    note.textContent = cloud.message || '';
    note.classList.toggle('hidden', !cloud.message);
  }
}
function paintSignIn() {
  const form = el(`<form class="form"><input type="email" placeholder="이메일" autocomplete="off"><input type="password" placeholder="비밀번호" autocomplete="off">
    <div class="btn-row"><button type="submit" class="btn">로그인</button><button type="button" class="btn light">처음이면 가입</button></div></form>`);
  const [mail, pw] = form.querySelectorAll('input');
  mail.value = cloudDraft;
  mail.oninput = () => (cloudDraft = mail.value);
  const go = async (call) => {
    if (cloudBusy) return;
    if (!mail.value.trim() || !pw.value) {
      cloudMsg = '이메일과 비밀번호를 적어 주세요.';
      paintCloudBox(false);
      return;
    }
    cloudBusy = true;
    cloudMsg = '';
    paintCloudBox(false);
    const r = await call({ email: mail.value.trim(), password: pw.value }).catch(() => ({ ok: false, message: '문제가 생겼어요. 다시 해 주세요.' }));
    cloudBusy = false;
    cloudMsg = r.ok ? '' : r.message;
    paintCloudBox(false);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    go(api.cloudSignIn);
  };
  form.querySelector('.light').onclick = () => go(api.cloudSignUp);
  cloudBox.appendChild(form);
  cloudBox.appendChild(el('<div class="note error hidden"></div>'));
  cloudBox.appendChild(el('<div class="note">로그인하면 다른 컴퓨터에서도 이어서 할 수 있어요. 한 번에 한 기기에서만 진행돼요.</div>'));
}
function paintAccount() {
  cloudBox.appendChild(el(`<div class="kv"><span>계정</span><span>${esc(cloud.email)}</span></div>`));
  cloudBox.appendChild(el(`<div class="kv"><span>이 기기</span><span>${esc(cloud.deviceName)}</span></div>`));
  cloudBox.appendChild(el('<div class="kv"><span>상태</span><span class="st"></span></div>'));
  cloudBox.appendChild(el('<div class="note error hidden"></div>'));
  const row = el('<div class="btn-row"><button class="btn">지금 동기화</button><button class="btn light">로그아웃</button></div>');
  const [sync, out] = row.querySelectorAll('button');
  sync.onclick = () => api.cloudSyncNow();
  out.onclick = async () => {
    out.disabled = true;
    setGuest(false);
    await api.cloudSignOut().catch(() => {});
    // 로그아웃하면 바로 시작 화면으로 돌아간다
    openSettings(false);
    startMsg = '';
    showStart();
  };
  cloudBox.appendChild(row);
}

function applyCloudStatus(st) {
  if ((st.seq || 0) < (cloud.seq || 0)) return; // 늦게 도착한 예전 상태
  cloud = st;
  if (frozen()) dirty = false;
  if (cloud.state !== 'prompt') closeKeyedPopups();
  if (!onHold() && heldTyped.length) {
    const list = heldTyped;
    heldTyped = [];
    list.forEach(onTyped);
  } else if (frozen()) {
    heldTyped = [];
  }
  renderCloud();
  startCheck();
}

// ---------- 로딩 화면, 시작 화면 ----------
// loading -> start(로그인 전) 또는 gate(다른 기기 물음) -> game
// 다른 기기 문제가 풀리기 전에는 게임 화면을 보여 주지 않는다
let startPhase = 'loading';
let startShownAt = Date.now();
let startMsg = '';
let startBusy = false;
let routeTimer = null;
const LOADING_MIN = 1200;
const LOADING_MAX = 10000;

function setGuest(v) {
  settings.guest = v;
  api.setGuest(v);
}
function showPanel(name) {
  const box = $('start-screen');
  box.classList.remove('hidden');
  for (const p of ['loading', 'start', 'gate']) box.querySelector('.' + p).classList.toggle('hidden', p !== name);
}
// 클라우드 상태에 맞춰 어느 화면을 보여 줄지 정한다
function startCheck(timedOut = false) {
  if (startPhase === 'game') return;
  const st = cloud.state;
  if (st === 'prompt' && cloud.prompt) return showGate(cloud.prompt);
  if (st === 'blocked') return showGate({ kind: 'blocked', device: cloud.other || '다른 기기' });
  if (st === 'connecting' && !timedOut) {
    if (startPhase !== 'loading') {
      startPhase = 'loading';
      showPanel('loading');
      $('loading-sub').textContent = '진행을 맞추는 중...';
      loadingFrame();
    }
    return;
  }
  // 로딩 화면은 잠깐은 보여 준다
  const wait = startPhase === 'loading' ? Math.max(0, LOADING_MIN - (Date.now() - startShownAt)) : 0;
  clearTimeout(routeTimer);
  routeTimer = setTimeout(() => {
    if (startPhase === 'game' || (cloud.state === 'connecting' && !timedOut)) return;
    if (cloud.state === 'prompt' || cloud.state === 'blocked') return startCheck();
    if (cloud.state === 'signedout' && !settings.guest) return showStart();
    enterGame();
  }, wait);
}
function enterGame() {
  startPhase = 'game';
  $('start-screen').classList.add('hidden');
  if (pendingUpdate) showUpdate(pendingUpdate);
}

// ---------- 자동 업데이트 ----------
let pendingUpdate = null;
function showUpdate(version) {
  pendingUpdate = null;
  showPopup(`<h3>새 버전이 준비됐어요</h3><div class="body">꼬마 작가 v${esc(version)}을 받아 뒀어요.<br><br>지금 다시 시작하면 설치 창이 뜨고, 1분쯤 뒤 새 버전으로 다시 켜져요. 나중에를 고르면 앱을 끌 때 설치돼요.</div>`, {
    buttons: [
      { label: '나중에', light: true },
      { label: '지금 다시 시작', onClick: () => api.installUpdate() },
    ],
  });
}
function onUpdateReady({ version }) {
  // 시작 화면에서는 게임에 들어간 뒤에 알린다
  if (startPhase === 'game') showUpdate(version);
  else pendingUpdate = version;
}
function showGate(p) {
  startPhase = 'gate';
  showPanel('gate');
  const box = $('start-screen').querySelector('.gate');
  const choose = (kind) => () => {
    box.querySelectorAll('button').forEach((b) => (b.disabled = true));
    api.cloudChoice(kind);
  };
  const who = esc(p.device || '');
  let html;
  let buttons;
  if (p.kind === 'conflict') {
    html = `<h3>어느 진행으로 이어 할까요?</h3><div class="gate-body">이 기기와 클라우드에 서로 다른 진행이 있어요. 고르지 않은 쪽 진행은 사라져요.</div><div class="cols">${saveCol('이 기기', p.local)}${saveCol('클라우드', p.remote)}</div>`;
    buttons = [['이 기기', 'local'], ['클라우드', 'remote']];
  } else if (p.kind === 'blocked') {
    html = `<h3>${who}에서 쓰는 중이에요</h3><div class="gate-body">그쪽을 끄면 자동으로 이어서 시작해요. 여기서 바로 하려면 이어 하기를 눌러 주세요. 그쪽은 멈춰요.</div>`;
    buttons = [['여기서 이어 하기', 'take']];
  } else {
    html = `<h3>다른 기기에서 쓰는 중이에요</h3><div class="gate-body">${who}에서 쓰고 있어요. 여기서 이어 하면 그쪽은 멈춰요.</div>`;
    buttons = [['나중에', 'later', true], ['여기서 이어 하기', 'take']];
  }
  box.innerHTML = `<div class="start-title">꼬마 작가</div>${html}<div class="gate-buttons"></div>`;
  for (const [label, kind, light] of buttons) {
    const btn = el(`<button class="btn ${light ? 'light' : ''}">${label}</button>`);
    btn.onclick = choose(kind);
    box.querySelector('.gate-buttons').appendChild(btn);
  }
}
function showStart() {
  startPhase = 'start';
  showPanel('start');
  const panel = $('start-screen').querySelector('.start');
  const form = panel.querySelector('form');
  const [mail, pw] = form.querySelectorAll('input');
  const msg = panel.querySelector('.start-msg');
  const paint = () => {
    msg.textContent = startMsg;
    msg.classList.toggle('hidden', !startMsg);
    panel.querySelectorAll('button').forEach((b) => (b.disabled = startBusy));
  };
  const go = async (call) => {
    if (startBusy) return;
    if (!mail.value.trim() || !pw.value) {
      startMsg = '이메일과 비밀번호를 적어 주세요.';
      return paint();
    }
    startBusy = true;
    startMsg = '';
    paint();
    const r = await call({ email: mail.value.trim(), password: pw.value }).catch(() => ({ ok: false, message: '문제가 생겼어요. 다시 해 주세요.' }));
    startBusy = false;
    startMsg = r.ok ? '' : r.message;
    paint();
    if (r.ok) {
      cloudDraft = mail.value.trim();
      pw.value = '';
      setGuest(false);
      startCheck(); // 다른 기기 물음이 있으면 여기서 먼저 푼다
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    go(api.cloudSignIn);
  };
  panel.querySelector('.signup').onclick = () => go(api.cloudSignUp);
  panel.querySelector('.guest').onclick = () => {
    setGuest(true);
    enterGame();
    showBubble('로그인은 설정에서 언제든 할 수 있어.', 4000);
  };
  paint();
  mail.focus();
}
// 로딩 화면의 꼬마 작가와 원고지 칸
let loadingTimer = null;
function loadingFrame() {
  clearTimeout(loadingTimer);
  if (startPhase !== 'loading') return;
  const c = $('loading-scene');
  drawScene(c.getContext('2d'), { place: S ? S.place : 'room', outfit: S ? S.outfit : 'hoodie', anim: 'write', t: animT++, hour: new Date().getHours() });
  const cells = $('loading-bar').children;
  const n = Math.min(cells.length, Math.floor(((Date.now() - startShownAt) / LOADING_MIN) * cells.length));
  [...cells].forEach((s, i) => s.classList.toggle('on', i < n));
  loadingTimer = setTimeout(loadingFrame, 120);
}
function startLoading() {
  startShownAt = Date.now();
  $('loading-bar').innerHTML = '<span></span>'.repeat(10);
  loadingFrame();
  // 서버가 오래 답이 없으면 기다리지 않는다
  setTimeout(() => {
    if (startPhase === 'loading') startCheck(true);
  }, LOADING_MAX);
}
function saveCol(title, d) {
  const t = d.savedAt ? new Date(d.savedAt) : null;
  const when = t ? `${t.getMonth() + 1}/${t.getDate()} ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}` : '모름';
  return `<div class="col"><b>${title}</b>${fmtNum(d.totalChars)}자<br>명성 ${fmtNum(d.fame)}, ${fmtWon(d.money)}<br>${when}</div>`;
}
function askCloud(p) {
  if (startPhase !== 'game') return; // 시작 화면에서 묻는다
  openSettings(false);
  const choose = (kind) => () => api.cloudChoice(kind);
  if (p.kind === 'conflict') {
    showPopup(`<h3>어느 진행으로 이어 할까요?</h3><div class="body">고르지 않은 쪽 진행은 사라져요.<div class="cols">${saveCol('이 기기', p.local)}${saveCol('클라우드', p.remote)}</div></div>`, {
      key: 'cloud',
      buttons: [{ label: '이 기기', onClick: choose('local') }, { label: '클라우드', onClick: choose('remote') }],
    });
    return;
  }
  const who = esc(p.device);
  const html = p.kind === 'lost'
    ? `<h3>다른 기기로 넘어갔어요</h3><div class="body">${who}에서 이어 하고 있어요.<br><br>여기서 이어 하면 그쪽은 멈춰요.</div>`
    : `<h3>다른 기기에서 쓰는 중이에요</h3><div class="body">${who}에서 쓰고 있어요.<br><br>여기서 이어 하면 그쪽은 멈춰요. 나중에를 고르면 그동안 친 글자는 세지 않아요.</div>`;
  showPopup(html, {
    key: 'cloud',
    buttons: [{ label: '나중에', light: true, onClick: choose('later') }, { label: '여기서 이어 하기', onClick: choose('take') }],
  });
}
// 받아 온 진행으로 바꾼다
function loadFromCloud(data) {
  S = mergeState(data);
  dirty = false;
  confirmKey = null;
  sayQueue = null;
  settlePomo();
  lastWalkState = S.walk.until > Date.now();
  applySoundSettings();
  renderAll();
  if (settingsOpen) renderSettings();
  showBubble('다른 데서 쓰던 걸 이어서 할게.', 4000);
}
function initCloud() {
  api.onCloudStatus(applyCloudStatus);
  api.onCloudPrompt(askCloud);
  api.onCloudLoad(({ id, data }) => {
    loadFromCloud(data);
    api.ack(id);
  });
  api.onFlush(({ id, closing: end }) => {
    if (!frozen() && dirty) writeOut();
    if (end) closing = true;
    api.ack(id);
  });
  $('cloud-strip').querySelector('button').onclick = () => api.cloudChoice('take');
  return api.cloudStatus().then(applyCloudStatus);
}

function renderAll() {
  renderStatus();
  if (settings.expanded) renderTab();
}

// ---------- 장면 루프 ----------
function currentAnim(now) {
  if (S.walk.until > now) return 'away';
  if (celebrateUntil > now) return 'celebrate';
  if (stretchUntil > now) return 'stretch';
  if (S.pomo.state === 'break' && now - lastActivity > 1500) return 'tea';
  // 오래 안 치면 잔다. 자취방이면 침대로 간다
  if (S.pomo.state !== 'focus' && now - lastActivity > SLEEP_AFTER) return S.place === 'room' ? 'bed' : 'sleep';
  if (S.pomo.state === 'focus' && S.pomo.pausedAt) return 'sleep';
  if (S.motivation < 20) return 'phone';
  if (now - lastActivity < 1200) return typingRate(now) >= 3 ? 'fast' : 'write';
  // 잠깐 멈추면 생각하고, 더 쉬면 휴대폰을 보거나 창밖을 본다 (집중 중에는 자리를 지킨다)
  if (S.pomo.state === 'focus' || now - lastActivity < IDLE_WANDER) return 'think';
  return idleActivity(now);
}
const IDLE_WANDER = 15 * 1000; // 이만큼 안 치면 딴짓을 시작한다
const IDLE_SLOT = 25 * 1000; // 딴짓을 바꾸는 간격
const IDLE_CHOICES = ['window', 'phone', 'think', 'window', 'phone'];
function idleHash(a, b) {
  let x = (Math.imul(a | 0, 2654435761) ^ Math.imul(b + 1, 40503)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
  return (x ^ (x >>> 13)) >>> 0;
}
function idleActivity(now) {
  // 쉬기 시작한 시각과 몇 번째 간격인지로 고른다 (화면을 다시 그려도 같은 동작이 이어지게)
  const seed = Math.floor(lastActivity / 1000);
  const slot = Math.floor((now - lastActivity - IDLE_WANDER) / IDLE_SLOT);
  let prev = null;
  let pick = 'think';
  for (let i = 0; i <= slot; i++) {
    let j = idleHash(seed, i) % IDLE_CHOICES.length;
    // 같은 동작이 연달아 나오면 다른 것으로
    while (IDLE_CHOICES[j] === prev) j = (j + 1) % IDLE_CHOICES.length;
    pick = prev = IDLE_CHOICES[j];
  }
  return pick;
}
const isAsleep = (anim) => anim === 'sleep' || anim === 'bed';

let lastTick = Date.now();
let lastWalkState = false;
let lastRate = 0;
function tick() {
  const now = Date.now();
  const dt = now - lastTick;
  lastTick = now;
  animT++;
  typedLog = typedLog.filter(([t]) => now - t < 10000);
  const anim = currentAnim(now);
  const quietNow = now - lastActivity > QUIET_AFTER_TYPING;

  const held = onHold();
  // 졸면 의욕이 천천히 회복된다 (1분에 4)
  if (isAsleep(anim)) {
    wasSleeping = true;
    if (!held && S.motivation < 100) {
      S.motivation = Math.min(100, S.motivation + (dt / 60000) * 4);
      markDirty();
    }
  }
  if (!held) pomoTick(now);
  checkMessagesNow(now);

  // 산책 끝
  const walking = held ? lastWalkState : S.walk.until > now;
  if (lastWalkState && !walking) {
    S.motivation = 100;
    lastActivity = now;
    showBubble(pick(LINES.back), 4000);
    markDirty();
    renderAll();
  }
  lastWalkState = walking;

  // 쉬지 않고 오래 일하면 기지개 켜고 쉬자고 한다 (포모도로를 쓰는 중이면 생략)
  if (S.pomo.state === 'idle' && now - lastActivity < BREAK_GAP && now - workStart > TIRED_AFTER && now - lastTiredAt > 25 * MIN && quietNow) {
    lastTiredAt = now;
    stretchUntil = now + 5000;
    showBubble(pick(LINES.tired), 5000);
  }

  // 빠르게 치다가 멈추면 가끔 한마디
  const rate = typingRate(now);
  if (lastRate >= 4 && quietNow && now - lastFastLineAt > 20 * MIN && S.chatty !== 'quiet' && bubbleUntil < now) {
    lastFastLineAt = now;
    showBubble(pick(LINES.fast), 3000);
  }
  if (!quietNow) lastRate = Math.max(lastRate, rate);
  else if (now - lastActivity > 5000) lastRate = 0;

  const ctx = $('scene').getContext('2d');
  drawScene(ctx, { place: S.place, outfit: S.outfit, anim, t: animT, hour: new Date().getHours() });

  // 말풍선 (꼬마 작가가 자리를 떠나 있으면 그 머리 위로 옮긴다)
  const b = $('bubble');
  const spot = anim === 'bed' ? ['4px', '28px'] : anim === 'window' ? ['58px', '20px'] : ['', ''];
  if (b.style.left !== spot[0]) [b.style.left, b.style.top] = spot;
  if (anim === 'away') {
    b.textContent = '산책 다녀올게!';
    b.classList.remove('hidden');
    bubbleUntil = now + 1000;
  } else if (bubbleUntil < now) {
    b.classList.add('hidden');
    if (sayQueue && quietNow) {
      if (now - sayQueue.at < 60000) showBubble(sayQueue.text, sayQueue.ms);
      sayQueue = null;
    } else if (quietNow && $('popup').classList.contains('hidden')) {
      maybeReactToApp(now);
      const cfg = CHATTY[S.chatty] || CHATTY.normal;
      if (bubbleUntil < now && cfg.idle && now > nextIdleLineAt && !isAsleep(anim)) {
        const pool = !S.project ? LINES.noProject : S.motivation < 20 ? LINES.low : now - lastActivity < 30000 ? LINES.writing : LINES.idle;
        showBubble(pick(pool), 4000);
        nextIdleLineAt = now + cfg.idle[0] + Math.random() * (cfg.idle[1] - cfg.idle[0]);
      } else if (isAsleep(anim) && bubbleUntil < now) {
        b.textContent = 'z'.repeat(1 + (Math.floor(animT / 6) % 3));
        b.classList.remove('hidden');
      }
    }
  }
  if (animT % 6 === 0) renderStatus();
}

// ---------- 시작 ----------
// 꺼져 있는 동안 끝난 포모도로는 정리
function settlePomo() {
  const now = Date.now();
  if (S.pomo.state === 'break' && now >= S.pomo.endsAt) S.pomo.state = 'idle';
  if (S.pomo.state === 'focus') {
    if (now >= S.pomo.endsAt) S.pomo.state = 'idle';
    else if (!S.pomo.pausedAt) S.pomo.pausedAt = now; // 다시 치면 이어서
  }
}

async function init() {
  const res = await api.load();
  settings = res.settings || {};
  S = mergeState(res.save);
  version = res.version || '';
  S.rankIndex = Math.max(S.rankIndex || 0, 0);
  lastWalkState = S.walk.until > Date.now();
  settlePomo();

  $('panel').classList.toggle('hidden', !settings.expanded);
  $('btn-expand').textContent = settings.expanded ? '▲' : '▼';
  $('btn-expand').onclick = () => {
    settings.expanded = !settings.expanded;
    api.setExpanded(settings.expanded);
    $('panel').classList.toggle('hidden', !settings.expanded);
    $('btn-expand').textContent = settings.expanded ? '▲' : '▼';
    confirmKey = null;
    if (settings.expanded) renderTab();
  };
  $('btn-mail').onclick = () => {
    tab = 'records';
    if (!settings.expanded) $('btn-expand').onclick();
    else renderTab();
  };
  $('btn-min').onclick = () => api.minimize();
  $('btn-close').onclick = () => {
    api.quit(); // 남은 진행은 종료 절차에서 저장한다 (onFlush)
  };
  $('pomo-btn').onclick = pomoButton;
  $('btn-gear').onclick = (e) => {
    e.stopPropagation();
    openSettings(!settingsOpen);
  };
  $('btn-settings-close').onclick = () => openSettings(false);
  document.querySelectorAll('#tabs button').forEach((b) => {
    b.onclick = () => {
      tab = b.dataset.tab;
      confirmKey = null;
      $('tab-body').scrollTop = 0;
      renderTab();
    };
  });
  $('stage').addEventListener('click', (e) => {
    if (e.target.closest('.popup') || e.target.closest('#btn-gear')) return;
    const anim = currentAnim(Date.now());
    if (isAsleep(anim)) {
      lastActivity = Date.now();
      wasSleeping = false;
      showBubble(pick(LINES.wake), 2500);
    } else if (anim !== 'away') {
      const def = S.project && projectDef(S.project.id);
      showBubble(def ? `나는 ${def.title} ${Math.floor((S.project.progress / def.len) * 100)}% 썼어!` : pick(LINES.noProject), 3000);
    }
  });

  api.onTyped(onTyped);
  api.onHookFailed(() => $('hook-warning').classList.remove('hidden'));
  api.onUpdateReady(onUpdateReady);

  checkProgression();
  applySoundSettings();
  renderAll();
  if (!res.save) saveNow();
  startLoading();
  await initCloud();
  if (!cloud.configured) enterGame(); // 클라우드 설정이 없으면 시작 화면 없이 바로
  setInterval(tick, 166);
  tick();
}

init();
