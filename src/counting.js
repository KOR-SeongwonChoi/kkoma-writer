// 키 입력 -> 글자 수 계산 규칙
//   한글 완성 글자 1개 = 1자, 숫자와 기호 1개 = 1자, 영문 알파벳 3개 = 1자
//   띄어쓰기, 엔터, 탭은 세지 않는다
//   같은 글자를 연달아 치면 처음 2개까지만 센다 (ㅇㅇㅇㅇ -> 2자), 숫자는 4개까지
// 소수 계산을 피하려고 1자 = 3단위(unit)로 센다.

const { HangulCounter } = require('./hangul');

const UNIT = 3; // 1자
const ENGLISH_UNIT = 1; // 알파벳 1개 = 1/3자
const MAX_REPEAT = 2;
const MAX_REPEAT_DIGIT = 4; // 10000 같은 숫자는 정상 입력이라 숫자만 4개까지 허용

class TypingCounter {
  constructor() {
    this.hangul = new HangulCounter();
    this.lastChar = null;
    this.run = 0;
  }

  // 확정된 글자를 반복 검사에 넣는다. 세도 되면 true
  _accept(char) {
    if (char === this.lastChar) {
      this.run++;
    } else {
      this.lastChar = char;
      this.run = 1;
    }
    return this.run <= (char.startsWith('S:d') ? MAX_REPEAT_DIGIT : MAX_REPEAT);
  }

  _hangulEvents(events) {
    let units = 0;
    for (const ev of events) {
      if (ev.type === 'start') {
        units += UNIT; // 모음이 붙는 순간 바로 1자 (반응이 빠르게)
      } else if (ev.type === 'undo') {
        units -= UNIT;
      } else if (ev.type === 'commit') {
        const ok = this._accept('H:' + ev.char);
        if (ev.counted && !ok) units -= UNIT; // 미리 셌는데 반복이면 취소
        if (!ev.counted && ok) units += UNIT; // ㅋ, ㅇ 같은 낱자는 확정될 때 센다
      }
    }
    return units;
  }

  // 한글 모드의 글자 키
  hangulKey(jamo) {
    return this._hangulEvents(this.hangul.input(jamo));
  }

  // 영문 모드의 글자 키
  englishKey(letter, shift) {
    let units = this._hangulEvents(this.hangul.commit());
    if (this._accept('E:' + (shift ? letter : letter.toLowerCase()))) units += ENGLISH_UNIT;
    return units;
  }

  // 숫자, 기호 (id 는 키와 Shift 조합)
  symbolKey(id) {
    let units = this._hangulEvents(this.hangul.commit());
    if (this._accept('S:' + id)) units += UNIT;
    return units;
  }

  backspace() {
    return this._hangulEvents(this.hangul.backspace());
  }

  // 띄어쓰기, 엔터, 방향키, 마우스 클릭, 단축키: 조합만 확정하고 세지는 않는다
  flush() {
    return this._hangulEvents(this.hangul.commit());
  }
}

module.exports = { TypingCounter, UNIT };
