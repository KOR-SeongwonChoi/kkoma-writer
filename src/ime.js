// Windows 전용 도우미 (koffi 로 Win32 API 호출)
//  - isHangulMode(): 지금 포커스된 창의 한/영 상태
//  - foregroundApp(): 지금 포커스된 프로그램의 실행 파일 이름 (예: hwp.exe)
// 입력 내용은 읽지 않는다.

let api = null;
let koffi = null;
let guiInfoSize = 0;

function init() {
  if (process.platform !== 'win32') return false;
  try {
    koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const imm32 = koffi.load('imm32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    const RECT = koffi.struct({ left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    const GUITHREADINFO = koffi.struct({
      cbSize: 'uint32',
      flags: 'uint32',
      hwndActive: 'uintptr',
      hwndFocus: 'uintptr',
      hwndCapture: 'uintptr',
      hwndMenuOwner: 'uintptr',
      hwndMoveSize: 'uintptr',
      hwndCaret: 'uintptr',
      rcCaret: RECT,
    });
    guiInfoSize = koffi.sizeof(GUITHREADINFO);
    api = {
      GetGUIThreadInfo: user32.func('__stdcall', 'GetGUIThreadInfo', 'bool', ['uint32', koffi.inout(koffi.pointer(GUITHREADINFO))]),
      ImmGetDefaultIMEWndOf: imm32.func('__stdcall', 'ImmGetDefaultIMEWnd', 'void*', ['uintptr']),
      GetForegroundWindow: user32.func('void* __stdcall GetForegroundWindow()'),
      GetWindowThreadProcessId: user32.func('uint32 __stdcall GetWindowThreadProcessId(void* hWnd, _Out_ uint32* pid)'),
      ImmGetDefaultIMEWnd: imm32.func('void* __stdcall ImmGetDefaultIMEWnd(void* hWnd)'),
      SendMessageTimeoutW: user32.func(
        'intptr __stdcall SendMessageTimeoutW(void* hWnd, uint32 Msg, uintptr wParam, intptr lParam, uint32 fuFlags, uint32 uTimeout, _Out_ uintptr* lpdwResult)'
      ),
      OpenProcess: kernel32.func('void* __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'),
      QueryFullProcessImageNameW: kernel32.func(
        'bool __stdcall QueryFullProcessImageNameW(void* hProcess, uint32 flags, void* buf, _Inout_ uint32* size)'
      ),
      CloseHandle: kernel32.func('bool __stdcall CloseHandle(void* h)'),
    };
    return true;
  } catch (e) {
    console.error('Windows 도우미 초기화 실패:', e);
    api = null;
    return false;
  }
}

const WM_IME_CONTROL = 0x0283;
const IMC_GETCONVERSIONMODE = 0x0001;
const SMTO_ABORTIFHUNG = 0x0002;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

// 실제로 글을 치는 칸의 IME 창을 찾는다.
// Windows 11 메모장처럼 맨 위 창과 입력 칸의 스레드가 다르면 한/영 상태도 따로라서,
// 맨 위 창이 아니라 포커스를 가진 칸을 먼저 본다.
function focusedImeWnd() {
  const info = {
    cbSize: guiInfoSize, flags: 0, hwndActive: 0, hwndFocus: 0, hwndCapture: 0,
    hwndMenuOwner: 0, hwndMoveSize: 0, hwndCaret: 0, rcCaret: { left: 0, top: 0, right: 0, bottom: 0 },
  };
  if (api.GetGUIThreadInfo(0, info) && info.hwndFocus) {
    const w = api.ImmGetDefaultIMEWndOf(info.hwndFocus);
    if (w) return w;
  }
  const hwnd = api.GetForegroundWindow();
  return hwnd ? api.ImmGetDefaultIMEWnd(hwnd) : null;
}

// true = 한글, false = 영문, null = 알 수 없음
function isHangulMode() {
  if (!api) return null;
  try {
    const imeWnd = focusedImeWnd();
    if (!imeWnd) return null;
    const out = [0];
    const ok = api.SendMessageTimeoutW(imeWnd, WM_IME_CONTROL, IMC_GETCONVERSIONMODE, 0, SMTO_ABORTIFHUNG, 40, out);
    if (!ok) return null;
    return (Number(out[0]) & 1) === 1;
  } catch {
    return null;
  }
}

const pidCache = new Map(); // pid -> exe 이름

// 지금 포커스된 프로그램의 실행 파일 이름 (소문자), 모르면 null
function foregroundApp() {
  if (!api) return null;
  try {
    const hwnd = api.GetForegroundWindow();
    if (!hwnd) return null;
    const pidOut = [0];
    api.GetWindowThreadProcessId(hwnd, pidOut);
    const pid = pidOut[0];
    if (!pid) return null;
    if (pidCache.has(pid)) return pidCache.get(pid);
    const h = api.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (!h) return null;
    let name = null;
    try {
      const buf = Buffer.alloc(1040);
      const size = [520];
      if (api.QueryFullProcessImageNameW(h, 0, buf, size)) {
        const full = buf.toString('utf16le', 0, size[0] * 2);
        name = full.split('\\').pop().toLowerCase();
      }
    } finally {
      api.CloseHandle(h);
    }
    if (pidCache.size > 200) pidCache.clear();
    pidCache.set(pid, name);
    return name;
  } catch {
    return null;
  }
}

module.exports = { init, isHangulMode, foregroundApp };
