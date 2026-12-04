// 픽셀 장면 그리기. 논리 해상도 180x100, CSS로 2배 확대.

const W = 180;
const H = 100;

const BODY = [
  '....kkkkkk......',
  '...khhhhhhkk....',
  '..khhhhhhhhhk...',
  '..khhhhhhhhhhk..',
  '..khhhhhhsssshk.',
  '..khhhhsssssssk.',
  '..khhhhssssesssk',
  '..khhhsssssssssk',
  '...khhssssssskk.',
  '....kksssssk....',
  '......kssk......',
  '....kccccck.....',
  '...kcccccccck...',
  '...kccccccccck..',
  '...kccccccccck..',
  '...kccccccccck..',
  '...kcccccccck...',
  '...kddddddddk...',
  '...kppppppppppk.',
  '...kppppppppppk.',
  '....kkkkkkkkppk.',
  '...........kppk.',
  '...........kppk.',
  '...........kppk.',
  '...........kppk.',
  '..........kkkkkk',
];
const HEAD_ROWS = 10; // 0~9행이 머리

// 서 있는 모습: 머리와 윗몸은 앉은 모습과 같고 다리만 곧게 편다
const STAND = [
  ...BODY.slice(0, 18),
  '....kppppppk....',
  '....kppppppk....',
  '....kppkkppk....',
  '....kppk.kpk....',
  '....kppk.kpk....',
  '....kppk.kpk....',
  '....kppk.kpk....',
  '...kkkkk.kkkk...',
];

const BASE = {
  k: '#2b1d16',
  h: '#3b2a22',
  s: '#f2c7a0',
  e: '#2b1d16',
  p: '#4a4f6a',
};

const OUTFIT_COLORS = {
  hoodie: { c: '#8a8f99', d: '#6b707a' },
  vest: { c: '#efe6d2', d: '#7a3b2e' },
  beret: { c: '#f0ece0', d: '#3d4a6b' },
  hanbok: { c: '#6f8f78', d: '#4f6a57' },
  trench: { c: '#c8a46a', d: '#8f6f3e' },
  headband: { c: '#3e6db8', d: '#2c4f86' },
};

const PLACE_COLORS = {
  room: { wall: '#e8d6b8', wallDark: '#d6c09c', floor: '#9b6b48', floorDark: '#86593a' },
  cafe: { wall: '#cfd8c0', wallDark: '#b8c4a8', floor: '#7a5a44', floorDark: '#664a37' },
  library: { wall: '#e9dcc0', wallDark: '#d5c5a3', floor: '#6f5643', floorDark: '#5c4636' },
  hanok: { wall: '#f1e6cc', wallDark: '#dccca8', floor: '#a8784e', floorDark: '#8f633e' },
  seaside: { wall: '#dfe9ec', wallDark: '#c5d5da', floor: '#c9b48c', floorDark: '#b39d74' },
  rooftop: { wall: '#9ccfe8', wallDark: '#9ccfe8', floor: '#8f9aa0', floorDark: '#7b858a' },
};

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
const pxRaw = px;

function skyColor(hour) {
  if (hour >= 6 && hour < 17) return { sky: '#9ccfe8', night: false };
  if (hour >= 17 && hour < 19) return { sky: '#f2a65a', night: false };
  if (hour >= 5 && hour < 6) return { sky: '#c8a2c8', night: false };
  return { sky: '#1f2a44', night: true };
}

function drawWindow(ctx, place, hour, t) {
  const x = 12, y = 10, w = 40, h = 34;
  const { sky, night } = skyColor(hour);
  if (place === 'hanok') {
    // 창호지 문
    px(ctx, x - 2, y - 2, w + 4, h + 4, '#6b4a2f');
    px(ctx, x, y, w, h, night ? '#e9d9a8' : '#f6eed8');
    for (let i = x + 6; i < x + w; i += 7) px(ctx, i, y, 1, h, '#8a6440');
    for (let j = y + 6; j < y + h; j += 7) px(ctx, x, j, w, 1, '#8a6440');
    return;
  }
  px(ctx, x - 2, y - 2, w + 4, h + 4, '#6b4a2f');
  px(ctx, x, y, w, h, sky);
  if (night) {
    const stars = [[4, 5], [15, 3], [27, 8], [34, 4], [9, 14], [22, 17], [31, 20]];
    for (const [sx, sy] of stars) if ((sx + Math.floor(t / 8)) % 5 !== 0) px(ctx, x + sx, y + sy, 1, 1, '#f6f0c8');
    px(ctx, x + 30, y + 10, 4, 4, '#f6f0c8');
    px(ctx, x + 31, y + 10, 3, 3, sky);
  } else {
    // 구름
    const cx = x + ((Math.floor(t / 6)) % (w + 14)) - 12;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    px(ctx, cx, y + 7, 10, 3, '#ffffff');
    px(ctx, cx + 3, y + 5, 5, 2, '#ffffff');
    ctx.restore();
  }
  if (place === 'seaside') {
    px(ctx, x, y + h - 11, w, 11, night ? '#23395b' : '#3f8fb5');
    for (let i = 0; i < w; i += 6) px(ctx, x + ((i + Math.floor(t / 3)) % w), y + h - 9 + (i % 3), 3, 1, '#d7f0fa');
    px(ctx, x, y + h - 3, w, 3, '#e8d3a0');
  } else {
    // 건너편 건물
    px(ctx, x + 2, y + h - 12, 10, 12, night ? '#2c3550' : '#b7c3cc');
    px(ctx, x + 16, y + h - 18, 9, 18, night ? '#323c5a' : '#a9b6c0');
    px(ctx, x + 28, y + h - 9, 11, 9, night ? '#2c3550' : '#b7c3cc');
    if (night) {
      px(ctx, x + 18, y + h - 15, 2, 2, '#f2d27a');
      px(ctx, x + 5, y + h - 8, 2, 2, '#f2d27a');
    }
  }
  // 창틀 십자
  px(ctx, x + w / 2 - 1, y, 2, h, '#6b4a2f');
  px(ctx, x, y + h / 2 - 1, w, 2, '#6b4a2f');
}

function drawRooftop(ctx, hour, t) {
  const { sky, night } = skyColor(hour);
  px(ctx, 0, 0, W, 72, sky);
  if (night) {
    for (let i = 0; i < 24; i++) if ((i * 7 + Math.floor(t / 8)) % 6) px(ctx, (i * 37) % W, (i * 13) % 40, 1, 1, '#f6f0c8');
    px(ctx, 150, 8, 6, 6, '#f6f0c8');
    px(ctx, 152, 8, 4, 4, sky);
  } else {
    const cx = (Math.floor(t / 5) % (W + 30)) - 20;
    px(ctx, cx, 10, 16, 4, '#ffffff');
    px(ctx, cx + 4, 7, 8, 3, '#ffffff');
    px(ctx, ((cx + 90) % (W + 30)) - 20, 22, 12, 3, '#ffffff');
  }
  // 먼 건물들
  const b = night ? ['#2c3550', '#323c5a'] : ['#b7c3cc', '#a9b6c0'];
  const xs = [[0, 40, 18], [20, 30, 14], [44, 46, 20], [110, 36, 16], [128, 44, 22], [150, 34, 14], [168, 40, 12]];
  xs.forEach(([x, y, w], i) => px(ctx, x, y, w, 72 - y, b[i % 2]));
  if (night) [[6, 46], [26, 36], [50, 52], [116, 42], [134, 50], [156, 40]].forEach(([x, y]) => px(ctx, x, y, 2, 2, '#f2d27a'));
  // 난간
  px(ctx, 0, 56, W, 2, '#5d6268');
  for (let x = 2; x < W; x += 8) px(ctx, x, 56, 1, 16, '#5d6268');
  px(ctx, 0, 64, W, 1, '#5d6268');
  // 화분과 전구 줄
  px(ctx, 150, 62, 10, 10, '#c96f4a');
  px(ctx, 153, 52, 4, 10, '#5f9a4a');
  px(ctx, 151, 55, 8, 3, '#5f9a4a');
  for (let x = 0; x < W; x += 12) {
    const y = 4 + Math.round(Math.sin(x / 30) * 3);
    px(ctx, x, y, 12, 1, '#2b1d16');
    px(ctx, x + 5, y + 1, 2, 2, night ? '#f6dc8a' : '#e8e2d0');
  }
}

function drawPlaceProps(ctx, place, t) {
  if (place === 'room') {
    // 침대
    px(ctx, 0, 60, 34, 12, '#7e5a3c');
    px(ctx, 0, 56, 30, 6, '#f3efe6');
    px(ctx, 0, 58, 26, 6, '#c96f5a');
    px(ctx, 0, 58, 26, 1, '#a9533f');
    // 포스터
    px(ctx, 146, 16, 18, 24, '#2b1d16');
    px(ctx, 147, 17, 16, 22, '#e4b35c');
    px(ctx, 150, 22, 10, 10, '#c95b4a');
    px(ctx, 149, 34, 12, 2, '#2b1d16');
  } else if (place === 'cafe') {
    // 펜던트 조명
    for (const lx of [100, 150]) {
      px(ctx, lx, 0, 1, 14, '#2b1d16');
      px(ctx, lx - 4, 14, 9, 4, '#2b1d16');
      px(ctx, lx - 2, 18, 5, 1, '#f6dc8a');
    }
    // 카운터와 커피머신
    px(ctx, 142, 52, 38, 20, '#5c3d2b');
    px(ctx, 142, 50, 38, 3, '#3a271c');
    px(ctx, 150, 40, 14, 10, '#9aa3a8');
    px(ctx, 152, 42, 10, 4, '#2b1d16');
    if (t % 12 < 6) px(ctx, 156, 36, 1, 3, '#ffffff');
    // 메뉴판
    px(ctx, 140, 14, 30, 18, '#2b2b2b');
    for (let i = 0; i < 4; i++) px(ctx, 143, 17 + i * 4, 14 + (i % 2) * 6, 1, '#e8e2d0');
  } else if (place === 'library') {
    for (const sx of [138, 160]) {
      px(ctx, sx, 10, 20, 62, '#6b4a2f');
      for (let r = 0; r < 4; r++) {
        const sy = 13 + r * 15;
        px(ctx, sx + 1, sy + 11, 18, 2, '#4f3523');
        const colors = ['#b84a3e', '#3e6db8', '#d9b44a', '#4f8a5b', '#8a4fa0', '#e8e2d0'];
        for (let b = 0; b < 6; b++) px(ctx, sx + 2 + b * 3, sy + (b % 3), 2, 11 - (b % 3), colors[(b + r + (sx > 150 ? 2 : 0)) % colors.length]);
      }
    }
  } else if (place === 'hanok') {
    // 병풍
    const colors = ['#efe3c2', '#e6d6ae'];
    for (let i = 0; i < 4; i++) {
      px(ctx, 140 + i * 9, 26, 9, 46, '#6b4a2f');
      px(ctx, 141 + i * 9, 27, 7, 44, colors[i % 2]);
    }
    px(ctx, 145, 40, 1, 20, '#4a5a3a');
    px(ctx, 143, 44, 5, 3, '#6f8f5a');
    px(ctx, 163, 34, 6, 3, '#c95b4a');
    px(ctx, 155, 50, 4, 1, '#4a5a3a');
    // 서까래 느낌
    px(ctx, 0, 0, W, 3, '#6b4a2f');
  } else if (place === 'seaside') {
    // 화분
    px(ctx, 150, 60, 12, 12, '#c96f4a');
    px(ctx, 150, 60, 12, 2, '#a9533f');
    px(ctx, 155, 40, 2, 20, '#4f7a3e');
    px(ctx, 149, 44, 7, 3, '#5f9a4a');
    px(ctx, 156, 38, 7, 3, '#5f9a4a');
    px(ctx, 150, 50, 6, 3, '#5f9a4a');
    // 조개 액자
    px(ctx, 140, 16, 16, 14, '#6b4a2f');
    px(ctx, 141, 17, 14, 12, '#bfe3ef');
    px(ctx, 145, 21, 6, 4, '#f2c7a0');
  }
}

function drawDesk(ctx, state, t) {
  // 책상
  px(ctx, 74, 61, 60, 3, '#7a4f30');
  px(ctx, 74, 64, 60, 1, '#5c3a22');
  px(ctx, 77, 65, 3, 8, '#5c3a22');
  px(ctx, 128, 65, 3, 8, '#5c3a22');
  // 노트북
  px(ctx, 80, 60, 16, 1, '#5d6268');
  px(ctx, 80, 59, 14, 1, '#9aa1a8');
  const glow = state === 'sleep' || state === 'away' || state === 'bed' ? '#7f8a96' : '#cfe8ff';
  for (let i = 0; i < 12; i++) {
    const sx = 93 + Math.floor(i / 4);
    px(ctx, sx, 48 + i, 3, 1, glow);
    px(ctx, sx + 3, 48 + i, 1, 1, '#4a4f55');
  }
  px(ctx, 93, 47, 4, 1, '#4a4f55');
  // 머그컵 (차 마실 때는 손에 들고 있음)
  if (state !== 'tea') {
    px(ctx, 105, 55, 6, 6, '#e9e2d4');
    px(ctx, 111, 56, 2, 3, '#e9e2d4');
    px(ctx, 106, 56, 4, 1, '#5c3a22');
  }
  if (state !== 'away' && state !== 'tea' && t % 10 < 5) {
    px(ctx, 107, 51, 1, 2, '#ffffff');
    px(ctx, 109, 49, 1, 2, '#ffffff');
  }
  // 원고지 더미
  px(ctx, 114, 57, 16, 4, '#f6eed8');
  px(ctx, 114, 57, 16, 1, '#d9603b');
  px(ctx, 114, 59, 16, 1, '#e8c9b0');
  // 스탠드
  px(ctx, 126, 47, 1, 10, '#2b1d16');
  px(ctx, 122, 45, 7, 3, '#c95b4a');
  px(ctx, 124, 57, 6, 2, '#2b1d16');
}

function drawChair(ctx) {
  px(ctx, 58, 50, 3, 21, '#5c3a22');
  px(ctx, 59, 51, 1, 19, '#7a4f30');
  px(ctx, 60, 66, 16, 2, '#7a4f30');
  px(ctx, 62, 68, 2, 5, '#5c3a22');
  px(ctx, 72, 68, 2, 5, '#5c3a22');
}

// flip 이면 좌우를 뒤집어 왼쪽을 본다
function drawSprite(ctx, rows, ox, oy, pal, fromRow = 0, toRow = rows.length, shiftX = 0, shiftY = 0, eyesClosed = false, flip = false) {
  const col = (c, len) => (flip ? len - 1 - c : c);
  for (let r = fromRow; r < toRow; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      let ch = row[c];
      if (ch === '.') continue;
      if (eyesClosed && ch === 'e') ch = 's';
      px(ctx, ox + col(c, row.length) + shiftX, oy + r + shiftY, 1, 1, pal[ch] || '#ff00ff');
    }
  }
  if (eyesClosed) {
    // 감은 눈
    const ey = rows.findIndex((r) => r.includes('e'));
    const ex = col(rows[ey].indexOf('e'), rows[ey].length);
    px(ctx, ox + (flip ? ex : ex - 1) + shiftX, oy + ey + shiftY, 2, 1, pal.k);
  }
}

// 침대에 누워 자는 모습 (자취방)
function drawBedSleep(ctx, s, pal) {
  const t = s.t;
  const breathe = Math.floor(t / 8) % 2;
  // 베개
  px(ctx, 1, 52, 13, 5, '#f3efe6');
  px(ctx, 1, 56, 13, 1, '#d9d2c4');
  // 머리 (눈 감고 베개에)
  drawSprite(ctx, BODY, -1, 43, pal, 0, HEAD_ROWS, 0, 0, true);
  // 몸은 이불 속이라 머리에 쓰는 것만 보인다
  if (s.outfit === 'beret' || s.outfit === 'headband') drawOutfitExtra(ctx, s.outfit, -1, 43);
  // 이불 덮은 몸
  px(ctx, 11, 53 - breathe, 21, 6 + breathe, '#c96f5a');
  px(ctx, 11, 53 - breathe, 21, 1, '#a9533f');
  px(ctx, 13, 55 - breathe, 17, 1, '#d9775f');
  px(ctx, 30, 55, 3, 4, '#c96f5a');
}

// 창가에 서서 밖을 보는 모습
function drawWindowGaze(ctx, s, pal) {
  const t = s.t;
  const ox = 44, oy = 48;
  drawSprite(ctx, STAND, ox, oy, pal, 0, STAND.length, 0, 0, false, true);
  drawOutfitExtra(ctx, s.outfit, ox, oy, 0, 0, true);
  // 눈은 위로 올려 창밖을 본다 (가끔 깜빡)
  const ey = STAND.findIndex((r) => r.includes('e'));
  const ex = ox + 15 - STAND[ey].indexOf('e');
  px(ctx, ex, oy + ey, 1, 1, pal.s);
  px(ctx, ex, oy + ey - 1, 1, 1, t % 41 === 0 ? pal.s : pal.e);
  // 뒷짐 진 팔
  px(ctx, ox + 9, oy + 12, 2, 4, pal.c);
  px(ctx, ox + 10, oy + 16, 2, 1, pal.s);
}

function drawOutfitExtra(ctx0, outfit, ox, oy, hx = 0, hy = 0, flip = false) {
  // flip 이면 16칸 너비 기준으로 좌우를 뒤집어 그린다
  const ctx = ctx0;
  const px = (c, x, y, w, h, color) => {
    const fx = flip ? ox + 16 - (x - ox) - w : x;
    pxRaw(c, fx, y, w, h, color);
  };
  const k = '#2b1d16';
  if (outfit === 'hoodie') {
    // 등 뒤 후드
    px(ctx, ox + 2, oy + 10, 3, 3, '#6b707a');
    px(ctx, ox + 1, oy + 11, 1, 2, k);
  } else if (outfit === 'vest') {
    px(ctx, ox + 5, oy + 12, 7, 5, '#7a3b2e');
    px(ctx, ox + 8, oy + 13, 1, 1, '#d9b44a');
    px(ctx, ox + 8, oy + 15, 1, 1, '#d9b44a');
  } else if (outfit === 'beret') {
    px(ctx, ox + 2 + hx, oy - 1 + hy, 11, 3, '#b23a3a');
    px(ctx, ox + 1 + hx, oy + 1 + hy, 3, 2, '#b23a3a');
    px(ctx, ox + 7 + hx, oy - 2 + hy, 1, 1, k);
  } else if (outfit === 'hanbok') {
    for (let i = 0; i < 4; i++) px(ctx, ox + 9 - i, oy + 11 + i, 1, 1, '#f3efe6');
    px(ctx, ox + 4, oy + 16, 9, 1, '#3e5244');
  } else if (outfit === 'headband') {
    px(ctx, ox + 3 + hx, oy + 3 + hy, 11, 2, '#d9603b');
    px(ctx, ox + 1 + hx, oy + 4 + hy, 2, 4, '#d9603b');
  } else if (outfit === 'trench') {
    px(ctx, ox + 4, oy + 16, 9, 1, '#5c4422');
    px(ctx, ox + 4, oy + 18, 6, 2, '#c8a46a');
    px(ctx, ox + 9, oy + 12, 1, 4, '#8f6f3e');
  }
}

function drawCharacter(ctx, s) {
  const ox = 62, oy = 46;
  const pal = { ...BASE, ...(OUTFIT_COLORS[s.outfit] || OUTFIT_COLORS.hoodie) };
  const st = s.anim;
  const t = s.t;

  if (st === 'away') return;
  if (st === 'bed') return drawBedSleep(ctx, s, pal);
  if (st === 'window') return drawWindowGaze(ctx, s, pal);

  if (st === 'sleep') {
    drawSprite(ctx, BODY, ox, oy, pal, HEAD_ROWS, BODY.length);
    // 팔을 책상에 베고
    px(ctx, ox + 8, oy + 13, 7, 3, pal.c);
    px(ctx, ox + 8, oy + 12, 7, 1, pal.k);
    const breathe = Math.floor(t / 6) % 2;
    drawSprite(ctx, BODY, ox, oy, pal, 0, HEAD_ROWS, 4, 4 + breathe, true);
    drawOutfitExtra(ctx, s.outfit, ox, oy, 4, 4 + breathe);
    return;
  }

  const bob = st === 'celebrate' ? (Math.floor(t / 2) % 2 ? -2 : 0) : 0;
  const lookDown = st === 'phone' ? 1 : 0;
  drawSprite(ctx, BODY, ox, oy + bob, pal, HEAD_ROWS, BODY.length);
  const blink = st !== 'phone' && t % 37 === 0;
  drawSprite(ctx, BODY, ox, oy + bob, pal, 0, HEAD_ROWS, 0, lookDown, blink);
  drawOutfitExtra(ctx, s.outfit, ox, oy + bob, 0, lookDown);

  const k = pal.k;
  const c = pal.c;
  const skin = pal.s;
  if (st === 'stretch') {
    // 기지개
    const up = Math.floor(t / 4) % 2;
    px(ctx, ox + 0, oy + 3 - up, 2, 10, c);
    px(ctx, ox + 0, oy + 1 - up, 2, 2, skin);
    px(ctx, ox + 15, oy + 3 - up, 2, 10, c);
    px(ctx, ox + 15, oy + 1 - up, 2, 2, skin);
    return;
  }
  if (st === 'tea') {
    // 머그컵 들고 한 모금
    px(ctx, ox + 8, oy + 13, 2, 3, c);
    px(ctx, ox + 9, oy + 11, 4, 2, c);
    const sip = Math.floor(t / 12) % 3 === 0 ? -1 : 0;
    px(ctx, ox + 13, oy + 7 + sip, 4, 5, '#e9e2d4');
    px(ctx, ox + 12, oy + 9 + sip, 2, 2, skin);
    if (t % 10 < 5) {
      px(ctx, ox + 14, oy + 3 + sip, 1, 2, '#ffffff');
      px(ctx, ox + 16, oy + 2 + sip, 1, 2, '#ffffff');
    }
    return;
  }
  if (st === 'celebrate') {
    // 만세
    px(ctx, ox + 0, oy + bob + 3, 2, 10, c);
    px(ctx, ox + 0, oy + bob + 1, 2, 2, skin);
    px(ctx, ox + 15, oy + bob + 3, 2, 10, c);
    px(ctx, ox + 15, oy + bob + 1, 2, 2, skin);
    const sp = ['#f2d27a', '#c95b4a', '#3e6db8'];
    for (let i = 0; i < 6; i++) {
      const a = (t * 0.5 + i) % 6;
      px(ctx, ox - 4 + i * 5, oy - 6 + ((i * 7 + t) % 8), 1, 1, sp[i % 3]);
      if (a < 1) px(ctx, ox + i * 4, oy - 2, 1, 1, '#ffffff');
    }
    return;
  }
  if (st === 'phone') {
    // 휴대폰 보는 중
    px(ctx, ox + 8, oy + 13, 2, 3, c);
    px(ctx, ox + 9, oy + 11, 4, 2, c);
    px(ctx, ox + 12, oy + 9, 2, 2, skin);
    px(ctx, ox + 13, oy + 6, 2, 4, '#2b2b2b');
    px(ctx, ox + 14, oy + 7, 1, 2, t % 8 < 4 ? '#9fe3ff' : '#c7f0ff');
    return;
  }
  // 글쓰기 / 생각 중
  const typing = st === 'write' || st === 'fast';
  const f = typing ? Math.floor(t / (st === 'fast' ? 1 : 2)) % 2 : 0;
  if (st === 'fast' && t % 2 === 0) {
    // 빠르게 칠 때 손 주변 효과
    px(ctx, ox + 18, oy + 10, 2, 1, '#ffffff');
    px(ctx, ox + 19, oy + 12, 2, 1, '#ffffff');
    px(ctx, ox + 14, oy + 9, 1, 2, '#ffffff');
  }
  px(ctx, ox + 7, oy + 12, 3, 4, c);
  px(ctx, ox + 7, oy + 12, 1, 4, k);
  px(ctx, ox + 9, oy + 14, 6, 2, c);
  px(ctx, ox + 9, oy + 16, 6, 1, k);
  if (st === 'think') {
    // 턱 괴기
    px(ctx, ox + 14, oy + 9, 2, 2, skin);
    px(ctx, ox + 13, oy + 11, 2, 4, c);
  } else {
    px(ctx, ox + 15, oy + 13 + (typing ? f : 1), 2, 2, skin);
    px(ctx, ox + 17, oy + 14 + (typing ? 1 - f : 1), 1, 1, skin);
  }
}

function drawScene(ctx, s) {
  const place = s.place || 'room';
  const pc = PLACE_COLORS[place] || PLACE_COLORS.room;
  ctx.clearRect(0, 0, W, H);
  // 벽과 바닥
  if (place === 'rooftop') {
    drawRooftop(ctx, s.hour, s.t);
  } else {
    px(ctx, 0, 0, W, 72, pc.wall);
    for (let y = 6; y < 72; y += 12) px(ctx, 0, y, W, 1, pc.wallDark);
    px(ctx, 0, 70, W, 2, pc.wallDark);
  }
  px(ctx, 0, 72, W, 28, pc.floor);
  for (let x = (s.t % 1) - 4; x < W; x += 22) px(ctx, x, 72, 1, 28, pc.floorDark);
  px(ctx, 0, 84, W, 1, pc.floorDark);

  if (place !== 'rooftop') {
    drawWindow(ctx, place, s.hour, s.t);
    drawPlaceProps(ctx, place, s.t);
  }
  drawChair(ctx);
  drawDesk(ctx, s.anim, s.t);
  drawCharacter(ctx, s);
  if (s.anim === 'away') {
    // 의자 위 쪽지
    px(ctx, 64, 62, 8, 5, '#f6eed8');
    px(ctx, 65, 63, 6, 1, '#9b6b48');
    px(ctx, 65, 65, 4, 1, '#9b6b48');
  }
  // 바닥 러그
  px(ctx, 52, 88, 90, 6, '#c95b4a');
  px(ctx, 54, 89, 86, 4, '#d9775f');
  for (let x = 58; x < 138; x += 8) px(ctx, x, 90, 4, 1, '#f3d6a8');
}

if (typeof module !== 'undefined') module.exports = { drawScene, W, H };
