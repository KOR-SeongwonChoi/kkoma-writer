// 두벌식 키 입력을 한 글자씩 조합하는 오토마타.
// 입력한 내용은 저장하지 않고, 지금 조합 중인 한 글자의 상태만 기억한다.
//
// 이벤트
//   { type: 'start' }                 새 글자에 모음이 붙어 한 글자가 생김 (바로 1자로 셈)
//   { type: 'commit', char, counted } 글자가 확정됨. counted=false 면 자음/모음만 있던 글자
//   { type: 'undo' }                  백스페이스로 모음이 빠져 셌던 글자가 사라짐

const KEY_TO_JAMO = {
  Q: ['ㅂ', 'ㅃ'], W: ['ㅈ', 'ㅉ'], E: ['ㄷ', 'ㄸ'], R: ['ㄱ', 'ㄲ'], T: ['ㅅ', 'ㅆ'],
  Y: ['ㅛ', 'ㅛ'], U: ['ㅕ', 'ㅕ'], I: ['ㅑ', 'ㅑ'], O: ['ㅐ', 'ㅒ'], P: ['ㅔ', 'ㅖ'],
  A: ['ㅁ', 'ㅁ'], S: ['ㄴ', 'ㄴ'], D: ['ㅇ', 'ㅇ'], F: ['ㄹ', 'ㄹ'], G: ['ㅎ', 'ㅎ'],
  H: ['ㅗ', 'ㅗ'], J: ['ㅓ', 'ㅓ'], K: ['ㅏ', 'ㅏ'], L: ['ㅣ', 'ㅣ'],
  Z: ['ㅋ', 'ㅋ'], X: ['ㅌ', 'ㅌ'], C: ['ㅊ', 'ㅊ'], V: ['ㅍ', 'ㅍ'], B: ['ㅠ', 'ㅠ'],
  N: ['ㅜ', 'ㅜ'], M: ['ㅡ', 'ㅡ'],
};

const VOWELS = new Set('ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'.split(''));
const NO_JONG = new Set(['ㄸ', 'ㅃ', 'ㅉ']);
const VOWEL_COMBO = {
  'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ',
  'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ',
};
const VOWEL_SPLIT = Object.fromEntries(Object.entries(VOWEL_COMBO).map(([p, c]) => [c, p[0]]));
const JONG_COMBO = {
  'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ',
  'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ',
};
const JONG_SPLIT = Object.fromEntries(Object.entries(JONG_COMBO).map(([p, c]) => [c, [p[0], p[1]]]));

class HangulCounter {
  constructor() {
    this.cho = this.jung = this.jong = null;
  }

  _empty() {
    return !this.cho && !this.jung && !this.jong;
  }

  // 조합 중인 글자를 확정한다
  commit() {
    if (this._empty()) return [];
    const ev = {
      type: 'commit',
      char: (this.cho || '') + (this.jung || '') + (this.jong || ''),
      counted: !!this.jung,
    };
    this.cho = this.jung = this.jong = null;
    return [ev];
  }

  input(jamo) {
    const out = [];
    const start = () => out.push({ type: 'start' });

    if (VOWELS.has(jamo)) {
      if (this._empty() || (this.cho && !this.jung)) {
        this.jung = jamo;
        start();
      } else if (this.jung && !this.jong) {
        const combo = !VOWEL_SPLIT[this.jung] && VOWEL_COMBO[this.jung + jamo];
        if (combo) {
          this.jung = combo;
        } else {
          out.push(...this.commit());
          this.jung = jamo;
          start();
        }
      } else if (this.jong) {
        // 받침이 다음 글자의 첫소리로 넘어간다
        const split = JONG_SPLIT[this.jong];
        let next;
        if (split) {
          this.jong = split[0];
          next = split[1];
        } else {
          next = this.jong;
          this.jong = null;
        }
        out.push(...this.commit());
        this.cho = next;
        this.jung = jamo;
        start();
      }
    } else {
      if (this._empty()) {
        this.cho = jamo;
      } else if (!this.jung) {
        out.push(...this.commit());
        this.cho = jamo;
      } else if (!this.cho && !this.jong) {
        // 모음만 있는 글자 뒤의 자음은 새 글자
        out.push(...this.commit());
        this.cho = jamo;
      } else if (!this.jong) {
        if (NO_JONG.has(jamo)) {
          out.push(...this.commit());
          this.cho = jamo;
        } else {
          this.jong = jamo;
        }
      } else {
        const combo = !JONG_SPLIT[this.jong] && JONG_COMBO[this.jong + jamo];
        if (combo) {
          this.jong = combo;
        } else {
          out.push(...this.commit());
          this.cho = jamo;
        }
      }
    }
    return out;
  }

  // 백스페이스: 조합 중인 글자에서 마지막 자모를 지운다
  backspace() {
    if (this._empty()) return []; // 이미 확정된 글자를 지우는 건 진행에 영향 없음
    if (this.jong) {
      const split = JONG_SPLIT[this.jong];
      this.jong = split ? split[0] : null;
      return [];
    }
    if (this.jung) {
      if (VOWEL_SPLIT[this.jung]) {
        this.jung = VOWEL_SPLIT[this.jung];
        return [];
      }
      this.jung = null;
      return [{ type: 'undo' }];
    }
    this.cho = null;
    return [];
  }
}

module.exports = { HangulCounter, KEY_TO_JAMO };
