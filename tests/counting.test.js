// 키 입력 문자열로 글자 수를 확인한다. 실패하면 exit 1
//   한글 모드: 두벌식 자판의 영문 키로 적는다 (dkssud = 안녕)
//   기호: ' ' 띄어쓰기, '<' 백스페이스, '|' 한/영 전환
//   숫자와 =, . 은 기호 키로 친다
const { TypingCounter, UNIT } = require('../src/counting');
const { KEY_TO_JAMO } = require('../src/hangul');

function count(keys, startKorean = true) {
  const c = new TypingCounter();
  let korean = startKorean;
  let units = 0;
  for (const k of keys) {
    if (k === '|') {
      korean = !korean;
      units += c.flush();
    } else if (k === ' ') {
      units += c.flush();
    } else if (k === '<') {
      units += c.backspace();
    } else if (/[a-zA-Z]/.test(k)) {
      const shift = k !== k.toLowerCase();
      const L = k.toUpperCase();
      units += korean ? c.hangulKey(KEY_TO_JAMO[L][shift ? 1 : 0]) : c.englishKey(L, shift);
    } else {
      units += c.symbolKey(/\d/.test(k) ? 'd' + k : k);
    }
  }
  units += c.flush();
  return units / UNIT;
}

const cases = [
  ['안녕하세요', 'dkssudgktpdy', true, 5],
  ['ㅇ x 11', 'ddddddddddd', true, 2],
  ['ㅋㅋㅋㅋㅋ', 'zzzzz', true, 2],
  ['ㅋㅋ ㅋㅋ (띄어쓰기는 반복을 끊지 않음)', 'zz zz', true, 2],
  ['각각각', 'rkrrkrrkr', true, 2],
  ['사랑<< (사ㄹ)', 'tkfkd<<', true, 2],
  ['안녕 = 2자', 'dkssud', true, 2],
  ['쌍자음과 겹받침 (빠르게 읽었다)', 'Qkfmrp dlfrdjTek', true, 6],
  ['hello', 'hello', false, 5 / 3],
  ['aaaa', 'aaaa', false, 2 / 3],
  ['...', '...', true, 2],
  ['=====', '=====', true, 2],
  ['2026', '2026', true, 4],
  ['1000', '1000', true, 4],
  ['100000', '100000', true, 5],
  ['혼합: 오늘 meeting 3시', 'dhsmf|meeting|3tl', true, 2 + 7 / 3 + 1 + 1],
];

let failed = 0;
for (const [name, keys, korean, want] of cases) {
  const got = count(keys, korean);
  const ok = Math.abs(got - want) < 1e-9;
  if (!ok) failed++;
  console.log(`${ok ? '통과' : '실패'} ${name}: ${+got.toFixed(3)}자${ok ? '' : ` (기대 ${+want.toFixed(3)}자)`}`);
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exit(failed ? 1 : 0);
