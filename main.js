const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { KEY_TO_JAMO } = require('./src/hangul');
const { TypingCounter } = require('./src/counting');
const ime = require('./src/ime');
const { Cloud } = require('./src/cloud');
const { SUPABASE_URL, SUPABASE_KEY } = require('./src/cloud-config');

const COMPACT = { width: 360, height: 326 };
const EXPANDED = { width: 360, height: 664 };

let win = null;
let settings = { inputMode: 'auto', alwaysOnTop: true, expanded: false, x: null, y: null };

const userDir = () => app.getPath('userData');
const savePath = () => path.join(userDir(), 'save.json');
const settingsPath = () => path.join(userDir(), 'settings.json');

function readSave() {
  const main = readJson(savePath());
  if (main) return main;
  // 저장 파일이 깨졌으면 백업에서 불러온다
  return readJson(savePath() + '.bak');
}
let lastBackupAt = 0;
function writeSave(data) {
  // 10분마다 직전 저장본을 save.json.bak 으로 남긴다
  const now = Date.now();
  if (now - lastBackupAt > 10 * 60 * 1000 && fs.existsSync(savePath())) {
    try {
      if (readJson(savePath())) fs.copyFileSync(savePath(), savePath() + '.bak');
      lastBackupAt = now;
    } catch {}
  }
  writeJsonAtomic(savePath(), data);
}

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}
function writeJsonAtomic(p, obj) {
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = p + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, p);
  } catch (e) {
    console.error('저장 실패', e);
  }
}

// ---------- 키 입력 세기 ----------
const counter = new TypingCounter();
let pendingUnits = 0;
let pendingKeys = 0;
let pendingApps = {}; // 프로그램별 단위
let imeAvailable = false;
let lastIme = { value: true, at: 0 }; // 기본은 한글로 가정
let lastDetected = null;
let lastApp = { name: null, at: 0 };

const KEYCODE_TO_LETTER = {};
const DIGIT_OF = {};
const SYMBOL_CODES = new Set();
let MODIFIER_CODES = new Set();
let BACKSPACE = 14;

function currentHangulMode() {
  if (settings.inputMode === 'ko') return true;
  if (settings.inputMode === 'en') return false;
  if (!imeAvailable) return true;
  const now = Date.now();
  if (now - lastIme.at > 120) {
    const v = ime.isHangulMode();
    lastIme = { value: v === null ? lastIme.value : v, at: now };
    lastDetected = v;
  }
  return lastIme.value;
}

function currentApp() {
  const now = Date.now();
  if (now - lastApp.at > 800) {
    lastApp = { name: ime.foregroundApp() || lastApp.name, at: now };
  }
  return lastApp.name || 'unknown';
}

function addUnits(u) {
  if (!u) return;
  pendingUnits += u;
  const app = currentApp();
  pendingApps[app] = (pendingApps[app] || 0) + u;
}

function onKeyDown(e) {
  const code = e.keycode;
  if (MODIFIER_CODES.has(code)) return;
  pendingKeys++;

  // 단축키(Ctrl, Alt, Win 조합)는 글자로 세지 않는다
  if (e.ctrlKey || e.altKey || e.metaKey) {
    addUnits(counter.flush());
    lastIme.at = 0; // 오른쪽 Alt가 한/영 키인 키보드도 있다
    return;
  }

  const letter = KEYCODE_TO_LETTER[code];
  if (letter) {
    if (currentHangulMode()) {
      addUnits(counter.hangulKey(KEY_TO_JAMO[letter][e.shiftKey ? 1 : 0]));
    } else {
      addUnits(counter.englishKey(letter, e.shiftKey));
    }
    return;
  }
  if (code === BACKSPACE) {
    addUnits(counter.backspace());
    return;
  }
  if (DIGIT_OF[code] !== undefined) {
    // Shift+숫자는 기호(!@#)
    addUnits(counter.symbolKey(e.shiftKey && !DIGIT_OF[code].numpad ? 's' + DIGIT_OF[code].d : 'd' + DIGIT_OF[code].d));
    return;
  }
  if (SYMBOL_CODES.has(code)) {
    addUnits(counter.symbolKey(code + (e.shiftKey ? '^' : '')));
    return;
  }
  // 띄어쓰기, 엔터, 방향키 등: 조합만 확정
  addUnits(counter.flush());
  // 그 밖의 키(한/영 키 포함)를 누르면 한/영 상태를 다시 확인하도록 캐시를 비운다
  lastIme.at = 0;
}

function onMouseDown() {
  addUnits(counter.flush());
  lastIme.at = 0;
  lastApp.at = 0;
}

function startHook() {
  let uIOhook, UiohookKey;
  try {
    ({ uIOhook, UiohookKey } = require('uiohook-napi'));
  } catch (e) {
    console.error('키보드 감지 모듈을 불러오지 못했습니다', e);
    return false;
  }
  for (const L of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') KEYCODE_TO_LETTER[UiohookKey[L]] = L;
  for (const d of '0123456789') {
    DIGIT_OF[UiohookKey[d]] = { d, numpad: false };
    DIGIT_OF[UiohookKey['Numpad' + d]] = { d, numpad: true };
  }
  for (const k of [
    'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote',
    'Comma', 'Period', 'Slash', 'NumpadMultiply', 'NumpadAdd', 'NumpadSubtract', 'NumpadDecimal', 'NumpadDivide',
  ]) {
    if (UiohookKey[k] !== undefined) SYMBOL_CODES.add(UiohookKey[k]);
  }
  MODIFIER_CODES = new Set(
    ['Shift', 'ShiftRight', 'Ctrl', 'CtrlRight', 'Alt', 'Meta', 'MetaRight', 'CapsLock', 'NumLock'].map((k) => UiohookKey[k])
  );
  BACKSPACE = UiohookKey.Backspace;
  uIOhook.on('keydown', onKeyDown);
  uIOhook.on('mousedown', onMouseDown);
  uIOhook.start();
  app.on('will-quit', () => {
    try {
      uIOhook.stop();
    } catch {}
  });
  return true;
}

// 쌓인 입력을 0.15초마다 화면으로 보낸다 (1자 = 3단위)
setInterval(() => {
  if (!win || win.isDestroyed()) return;
  if (pendingUnits !== 0 || pendingKeys !== 0) {
    win.webContents.send('typed', {
      units: pendingUnits,
      keys: pendingKeys,
      apps: pendingApps,
      app: pendingKeys ? currentApp() : null,
    });
    pendingUnits = 0;
    pendingKeys = 0;
    pendingApps = {};
  }
}, 150);

// ---------- 창 ----------
function createWindow() {
  const size = settings.expanded ? EXPANDED : COMPACT;
  const wa = screen.getPrimaryDisplay().workArea;
  let x = settings.x ?? wa.x + wa.width - size.width - 24;
  let y = settings.y ?? wa.y + wa.height - size.height - 24;
  // 화면 밖으로 나가 있으면 안쪽으로 되돌린다
  const onScreen = screen.getAllDisplays().some((d) => {
    const b = d.workArea;
    return x >= b.x - 40 && y >= b.y - 40 && x < b.x + b.width - 60 && y < b.y + b.height - 60;
  });
  if (!onScreen) {
    x = wa.x + wa.width - size.width - 24;
    y = wa.y + wa.height - size.height - 24;
  }

  win = new BrowserWindow({
    width: size.width,
    height: size.height,
    x,
    y,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: settings.alwaysOnTop,
    backgroundColor: '#2b1d16',
    title: '꼬마 작가',
    icon: path.join(__dirname, 'src', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  const rememberPos = () => {
    if (!win || win.isDestroyed()) return;
    const [px, py] = win.getPosition();
    settings.x = px;
    settings.y = py;
    writeJsonAtomic(settingsPath(), settings);
  };
  win.on('moved', rememberPos);
  // 창을 바로 닫으면 화면에 남은 진행을 저장할 수 없어서 종료 절차를 먼저 거친다
  win.on('close', (e) => {
    if (quitState === 'done') return;
    e.preventDefault();
    app.quit();
  });
}

function setExpanded(expanded) {
  if (!win) return;
  settings.expanded = expanded;
  const size = expanded ? EXPANDED : COMPACT;
  const [x, y] = win.getPosition();
  const wa = screen.getDisplayNearestPoint({ x, y }).workArea;
  // 아래쪽에 붙어 있으면 위로 펼친다
  const [, oldH] = win.getSize();
  let ny = y;
  if (y + size.height > wa.y + wa.height) ny = Math.max(wa.y, y + oldH - size.height);
  win.setBounds({ x, y: ny, width: size.width, height: size.height });
  writeJsonAtomic(settingsPath(), settings);
}

// ---------- IPC ----------
ipcMain.handle('load', () => ({
  save: readSave(),
  settings,
  imeAvailable,
  platform: process.platform,
  version: app.getVersion(),
}));
ipcMain.on('save', (_e, data) => {
  // 다른 기기가 쓰는 중이거나 고르는 중, 또는 받아 온 진행을 화면에 넣는 중이면 저장하지 않는다
  if (applyingLoad || cloud?.frozen) return;
  writeSave(data);
});
ipcMain.on('set-expanded', (_e, v) => setExpanded(!!v));
// 로그인 없이 하기를 골랐으면 다음부터 시작 화면을 건너뛴다
ipcMain.on('set-guest', (_e, v) => {
  settings.guest = !!v;
  writeJsonAtomic(settingsPath(), settings);
});
ipcMain.on('set-ontop', (_e, v) => {
  settings.alwaysOnTop = !!v;
  win?.setAlwaysOnTop(settings.alwaysOnTop);
  writeJsonAtomic(settingsPath(), settings);
});
ipcMain.on('set-input-mode', (_e, v) => {
  if (['auto', 'ko', 'en'].includes(v)) settings.inputMode = v;
  lastIme.at = 0;
  writeJsonAtomic(settingsPath(), settings);
});
ipcMain.handle('ime-status', () => ({ detected: lastDetected, available: imeAvailable, mode: settings.inputMode }));
ipcMain.on('minimize', () => win?.minimize());
ipcMain.on('quit', () => app.quit());

// ---------- 클라우드 동기화 ----------
let cloud = null;
let cloudStarted = false;
let applyingLoad = false;
const toRenderer = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};

// 화면에 보내고 답을 기다린다. 답이 없어도 ms 뒤에는 넘어간다
let askSeq = 0;
const asking = new Map();
function askRenderer(channel, payload, ms) {
  return new Promise((resolve) => {
    if (!win || win.isDestroyed()) return resolve();
    const id = ++askSeq;
    const done = () => {
      clearTimeout(timer);
      asking.delete(id);
      resolve();
    };
    const timer = setTimeout(done, ms);
    asking.set(id, done);
    toRenderer(channel, { id, ...payload });
  });
}
ipcMain.on('ack', (_e, id) => asking.get(id)?.());

function createCloud() {
  if (!settings.deviceId) {
    settings.deviceId = crypto.randomUUID();
    writeJsonAtomic(settingsPath(), settings);
  }
  cloud = new Cloud({
    url: SUPABASE_URL,
    key: SUPABASE_KEY,
    authFile: path.join(userDir(), 'auth.json'),
    deviceId: settings.deviceId,
    deviceName: os.hostname(),
    getLocal: readSave,
    writeLocal: async (data) => {
      // 화면이 새 진행으로 바뀌었다고 답할 때까지 예전 진행의 저장을 받지 않는다
      applyingLoad = true;
      writeSave(data);
      await askRenderer('cloud-load', { data }, 5000);
      applyingLoad = false;
    },
    flush: () => askRenderer('flush', {}, 1000),
    getMeta: () => settings.cloudMeta || null,
    setMeta: (m) => {
      settings.cloudMeta = m;
      writeJsonAtomic(settingsPath(), settings);
    },
    emit: toRenderer,
  });
}

ipcMain.handle('cloud-status', () => {
  // 화면이 준비된 뒤에 시작해야 질문을 놓치지 않는다
  if (!cloudStarted) {
    cloudStarted = true;
    cloud.start();
  }
  return cloud.status();
});
ipcMain.handle('cloud-signin', (_e, { email, password }) => cloud.signIn(String(email), String(password)));
ipcMain.handle('cloud-signup', (_e, { email, password }) => cloud.signUp(String(email), String(password)));
ipcMain.handle('cloud-signout', () => cloud.signOut());
ipcMain.on('cloud-choice', (_e, kind) => cloud.choice(kind));
ipcMain.on('cloud-sync-now', () => cloud.syncNow());

// 끌 때: 남은 진행을 저장하고 사용권을 반납한 뒤 (최대 4초) 종료
let quitState = 'running';
function shutdown(finish) {
  if (quitState !== 'running') return;
  quitState = 'closing';
  const limit = new Promise((r) => setTimeout(r, 4000));
  const work = (async () => {
    await askRenderer('flush', { closing: true }, 1000);
    if (cloud) await cloud.close();
  })().catch(() => {});
  Promise.race([work, limit]).then(() => {
    quitState = 'done';
    finish();
  });
}
app.on('before-quit', (e) => {
  if (quitState === 'done') return;
  e.preventDefault();
  shutdown(() => app.quit());
});

// ---------- 자동 업데이트 (설치한 앱에서만) ----------
// GitHub 릴리스에서 새 버전을 받아 두고, 다시 시작할 때 설치한다
let updater = null;
function startUpdater() {
  if (!app.isPackaged) return;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch (e) {
    console.error('업데이트 모듈을 불러오지 못했습니다', e);
    return;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-downloaded', (info) => toRenderer('update-ready', { version: info.version }));
  updater.on('error', (e) => console.error('업데이트 확인 실패', e && e.message));
  const check = () => updater.checkForUpdates().catch(() => {});
  win.webContents.once('did-finish-load', () => setTimeout(check, 10 * 1000));
  setInterval(check, 6 * 60 * 60 * 1000);
}
ipcMain.on('install-update', () => {
  if (!updater) return;
  // 조용히 설치하면 1분 가까이 화면에 아무것도 없어 꺼진 것처럼 보여서, 설치 진행 창을 보여 준다
  shutdown(() => updater.quitAndInstall(false, true));
});

// ---------- 시작 ----------
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
  app.setAppUserModelId('com.kkoma.writer');
  app.whenReady().then(() => {
    settings = { ...settings, ...(readJson(settingsPath()) || {}) };
    imeAvailable = ime.init();
    createCloud();
    createWindow();
    const ok = startHook();
    if (!ok) win.webContents.once('did-finish-load', () => win.webContents.send('hook-failed'));
    startUpdater();
  });
  app.on('window-all-closed', () => app.quit());
}
