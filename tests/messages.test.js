// 메시지 조건 확인. 실패하면 exit 1
process.env.TZ = 'Asia/Seoul'; // GitHub Actions 서버는 UTC라서 시간대를 고정한다
const assert = require('assert');

let clock = Date.parse('2026-12-02T15:00:00+09:00'); // 수요일 오후 3시
Date.now = () => clock;
const at = (iso) => (clock = Date.parse(iso));
const { MESSAGES } = require('../src/data');

function state(patch = {}) {
  const s = {
    fame: 0, money: 0,
    skills: { speed: 0, quality: 0, scope: 0 },
    ownedPlaces: ['room'], ownedOutfits: ['hoodie'],
    flags: { debut: false },
    stats: { totalChars: 0, completed: 0, earned: 0, contests: 0, wins: 0, startedAt: clock, daily: {}, stampsTotal: 0 },
  };
  return { ...s, ...patch, stats: { ...s.stats, ...(patch.stats || {}) }, skills: { ...s.skills, ...(patch.skills || {}) } };
}
const fired = (s) => MESSAGES.filter((m) => m.when(s)).map((m) => m.id);
let n = 0;
function check(name, fn) {
  fn();
  n++;
  console.log('통과', name);
}

check('id가 겹치지 않고 모든 메시지에 보낸 사람과 내용이 있음', () => {
  assert.equal(new Set(MESSAGES.map((m) => m.id)).size, MESSAGES.length);
  for (const m of MESSAGES) assert(m.from && m.text && typeof m.when === 'function', m.id);
  assert(MESSAGES.length >= 28);
});
check('글에 가운뎃점, 작은따옴표, 다른 화살표가 없음', () => {
  for (const m of MESSAGES) assert(!/[·'‘’→←⇒]/.test(m.from + m.text), m.id);
});
check('새 게임에서는 엄마 첫 메시지만', () => {
  assert.deepEqual(fired(state()), ['start']);
});
check('게임 진행 조건', () => {
  const s = state({ stats: { completed: 5, contests: 2, wins: 0 }, ownedPlaces: ['room', 'cafe'], ownedOutfits: ['hoodie', 'vest'] });
  const f = fired(s);
  for (const id of ['first', 'done5', 'contestLose', 'place1', 'outfit1']) assert(f.includes(id), id);
  for (const id of ['contestWin', 'done30', 'place4']) assert(!f.includes(id), id);
  assert(fired(state({ stats: { contests: 1, wins: 1 } })).includes('contestWin'));
  assert(!fired(state({ stats: { contests: 1, wins: 1 } })).includes('contestLose'));
});
check('새벽에 100자 넘게 쓰면 엄마', () => {
  at('2026-12-03T02:30:00+09:00');
  assert(fired(state({ stats: { daily: { '2026-12-03': 120 } } })).includes('dawn'));
  assert(!fired(state({ stats: { daily: { '2026-12-03': 50 } } })).includes('dawn'));
  at('2026-12-03T06:00:00+09:00');
  assert(!fired(state({ stats: { daily: { '2026-12-03': 500 } } })).includes('dawn'));
});
check('주말에 300자 넘게 쓰면 민호', () => {
  at('2026-12-05T14:00:00+09:00'); // 토요일
  assert(fired(state({ stats: { daily: { '2026-12-05': 300 } } })).includes('weekend'));
  at('2026-12-04T14:00:00+09:00'); // 금요일
  assert(!fired(state({ stats: { daily: { '2026-12-04': 900 } } })).includes('weekend'));
});
check('7일 넘게 쉬다 다시 쓰면 선배', () => {
  at('2026-12-12T10:00:00+09:00');
  assert(fired(state({ stats: { daily: { '2026-12-01': 400, '2026-12-12': 5 } } })).includes('comeback'));
  assert(!fired(state({ stats: { daily: { '2026-12-06': 400, '2026-12-12': 5 } } })).includes('comeback'));
  assert(!fired(state({ stats: { daily: { '2026-12-01': 400 } } })).includes('comeback')); // 오늘 아직 안 씀
});
check('함께한 지 30일, 100일', () => {
  at('2026-12-02T15:00:00+09:00');
  const start = Date.now();
  at('2026-12-31T16:00:00+09:00');
  assert(!fired(state({ stats: { startedAt: start } })).includes('together30'));
  at('2027-01-01T16:00:00+09:00');
  assert(fired(state({ stats: { startedAt: start } })).includes('together30'));
  at('2027-03-12T16:00:00+09:00');
  assert(fired(state({ stats: { startedAt: start } })).includes('together100'));
});
check('크리스마스와 새해 첫날에 쓰면', () => {
  at('2026-12-25T11:00:00+09:00');
  assert(fired(state({ stats: { daily: { '2026-12-25': 3 } } })).includes('christmas'));
  assert(!fired(state()).includes('christmas'));
  at('2027-01-01T09:00:00+09:00');
  assert(fired(state({ stats: { daily: { '2027-01-01': 3 } } })).includes('newyear'));
});

console.log(`모두 통과 (${n}개)`);
