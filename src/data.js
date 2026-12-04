// 게임 데이터: 원고(프로젝트), 실력, 상점, 대사, 메시지

const PROJECTS = [
  // tier = 필요한 기획력 단계
  { id: 'diary', tier: 0, title: '오늘의 일기', len: 300, pay: 4000, fame: 1, desc: '아무도 안 읽지만, 쓰는 게 시작이다.' },
  { id: 'sns', tier: 0, title: '새벽 감성 SNS 글', len: 450, pay: 6000, fame: 3, desc: '좋아요 몇 개에 하루가 행복해진다.' },
  { id: 'review', tier: 0, title: '동네 맛집 블로그 후기', len: 800, pay: 12000, fame: 2, desc: '체험단 원고료가 쏠쏠하다.' },

  { id: 'essay', tier: 1, title: '독립출판 에세이 한 꼭지', len: 2000, pay: 38000, fame: 8, desc: '북페어에서 팔릴지도 모른다.' },
  { id: 'web1', tier: 1, title: '웹소설 1화 연재', len: 3000, pay: 52000, fame: 10, desc: '무료 연재 플랫폼에 첫 화를 올린다.' },
  { id: 'poem', tier: 1, title: '대학 문학상 응모 (시)', len: 1200, contest: { chance: 0.25, prize: 150000, fame: 45, loseFame: 3 }, desc: '당선되면 상금과 명성, 떨어지면 경험.' },

  { id: 'column', tier: 2, title: '잡지 칼럼 원고', len: 4000, pay: 150000, fame: 25, desc: '마감일은 매달 20일.' },
  { id: 'web10', tier: 2, title: '웹소설 10화 몰아쓰기', len: 15000, pay: 420000, fame: 60, desc: '독자들이 다음 화를 기다린다.' },
  { id: 'short', tier: 2, title: '단편소설 공모전', len: 8000, contest: { chance: 0.15, prize: 1500000, fame: 180, loseFame: 10 }, desc: '심사평에 이름이라도 오르면 좋겠다.' },

  { id: 'mag', tier: 3, title: '문예지 청탁 단편', len: 10000, pay: 600000, fame: 120, desc: '편집부에서 먼저 연락이 왔다.' },
  { id: 'webpaid', tier: 3, title: '유료 웹소설 25화', len: 30000, pay: 1900000, fame: 260, desc: '한 화에 100원, 독자는 냉정하다.' },
  { id: 'sinchun', tier: 3, title: '신춘문예 응모작', len: 12000, contest: { chance: 0.08, prize: 7000000, fame: 1200, loseFame: 25, debut: true }, desc: '새해 첫날 신문에 이름이 실리는 꿈.' },

  { id: 'novel', tier: 4, title: '첫 장편소설 출간', len: 50000, pay: 4500000, fame: 800, desc: '서점 매대에 내 책이 놓인다.' },
  { id: 'season', tier: 4, title: '웹소설 시즌 1 완결', len: 80000, pay: 9000000, fame: 1300, desc: '완결 기념 굿즈 이야기가 나온다.' },
  { id: 'award', tier: 4, title: '장편 문학상 응모', len: 60000, contest: { chance: 0.1, prize: 50000000, fame: 6000, loseFame: 80 }, desc: '상금보다 무서운 건 심사위원의 한 줄.' },

  { id: 'drama', tier: 5, title: '드라마 대본 16부작', len: 120000, pay: 30000000, fame: 4000, desc: '내 대사를 배우가 읽는다.' },
  { id: 'epic', tier: 5, title: '대하소설 1부', len: 200000, pay: 60000000, fame: 9000, desc: '평생의 역작이 될지도.' },
  { id: 'world', tier: 5, title: '세계 문학상 후보작', len: 150000, contest: { chance: 0.05, prize: 200000000, fame: 50000, loseFame: 500 }, desc: '번역가가 벌써 줄을 섰다.' },
];

const SKILLS = {
  speed: {
    name: '타자 속도',
    desc: (lv) => `한 글자당 원고 진행 x${(1 + 0.35 * lv).toFixed(2)}`,
    cost: (lv) => Math.round((15000 * Math.pow(1.75, lv)) / 100) * 100,
    max: 25,
  },
  quality: {
    name: '문장력',
    desc: (lv) => `원고 수익 x${(1 + 0.25 * lv).toFixed(2)}, 공모전 당선 확률 +${Math.round(lv * 5)}%p`,
    cost: (lv) => Math.round((25000 * Math.pow(1.85, lv)) / 100) * 100,
    max: 25,
  },
  scope: {
    name: '기획력',
    desc: (lv) => `${lv}단계: ${['짧은 글', '연재와 응모', '공모전과 칼럼', '청탁과 유료 연재', '장편과 문학상', '대본과 대하소설'][lv]}`,
    cost: (lv) => [60000, 600000, 4000000, 25000000, 120000000][lv],
    fameReq: (lv) => [20, 150, 800, 4000, 15000][lv],
    max: 5,
  },
};

const PLACES = [
  { id: 'room', name: '자취방', price: 0, effect: '효과 없음. 그래도 내 방이다.' },
  { id: 'cafe', name: '동네 카페', price: 80000, effect: '의욕이 25% 천천히 줄어든다.', drain: 0.75 },
  { id: 'library', name: '도서관 열람실', price: 350000, effect: '원고 진행 +10%', speed: 1.1 },
  { id: 'hanok', name: '한옥 서재', price: 2000000, effect: '원고 수익 +15%', pay: 1.15 },
  { id: 'seaside', name: '바닷가 작업실', price: 9000000, effect: '진행 +15%, 의욕 25% 천천히 줄어듦', speed: 1.15, drain: 0.75 },
  { id: 'rooftop', name: '옥상 작업실', price: 0, stamps: 30, effect: '포모도로 집중 보너스 1.2배 -> 1.3배' },
];

const OUTFITS = [
  { id: 'hoodie', name: '회색 후드티', price: 0 },
  { id: 'vest', name: '니트 조끼', price: 40000 },
  { id: 'beret', name: '베레모와 셔츠', price: 150000 },
  { id: 'hanbok', name: '생활한복', price: 700000 },
  { id: 'trench', name: '트렌치코트', price: 2500000 },
  { id: 'headband', name: '집중 머리띠', price: 0, stamps: 10 },
];

const SNACKS = [
  { id: 'bung', name: '붕어빵 3개', price: 3000, mot: 12 },
  { id: 'coffee', name: '아이스 아메리카노', price: 4500, mot: 25 },
  { id: 'tteok', name: '떡볶이 1인분', price: 14000, mot: 50 },
  { id: 'chicken', name: '치킨 한 마리', price: 25000, mot: 100 },
];

const RANKS = [
  { fame: 0, name: '습작생' },
  { fame: 30, name: '동네 블로거' },
  { fame: 150, name: '작가 지망생' },
  { fame: 600, name: '신인 작가' },
  { fame: 2500, name: '주목받는 작가' },
  { fame: 8000, name: '인기 작가' },
  { fame: 25000, name: '베스트셀러 작가' },
  { fame: 80000, name: '국민 작가' },
];

// 대사: 조용히 옆에서 자기 일 하는 동료 톤
const LINES = {
  writing: [
    '나도 방금 한 문단 끝냈어.',
    '좋아, 이 흐름 그대로.',
    '옆에서 같이 하니까 잘 된다.',
    '나는 주인공 대사 고치는 중.',
    '조금만 더 하면 나도 한 장이다.',
    '타닥타닥, 듣기 좋다.',
    '방금 문장 좀 괜찮게 썼어.',
  ],
  fast: ['오늘 손 엄청 빠르다.', '나도 따라가 볼게!', '불붙었네.'],
  idle: [
    '생각 정리 중이구나. 나도 그래.',
    '막히면 잠깐 창밖 보는 것도 좋아.',
    '천천히 해. 나도 여기 있을게.',
    '다음 문장 고르는 중이야.',
  ],
  low: ['나 커피 한 잔만 마시면 살 것 같아.', '오늘은 좀 늘어지네...', '집중이 안 돼... 간식 없나.'],
  tired: ['꽤 오래 했다. 잠깐 쉬었다 할까?', '어깨 한 번 돌리자.', '눈 좀 쉬어 주자. 나도 쉴게.'],
  noProject: ['나는 다음엔 뭘 쓰지?', '원고 하나 골라 줄래?'],
  wake: ['헉, 졸았다!', '왔어? 다시 해 볼까.'],
  back: ['산책하니 머리가 맑아졌어!', '바람 쐬고 왔다!'],
  morning: ['좋은 아침. 오늘도 옆에서 같이 할게.', '아침부터 시작이네. 나도 펜 들게.'],
  night: ['벌써 새벽 {h}시야. 너무 무리하지 말자.', '새벽 {h}시... 오늘은 여기까지 할까?'],
  pomoStart: ['좋아, 같이 집중하자.', '시작! 나도 조용히 쓸게.'],
  pomoEnd: ['한 세트 끝! 쉬자.', '수고했어. 도장 꾹.'],
  breakStart: ['물 한 잔 마시고 와.', '스트레칭 같이 하자.', '눈 좀 감고 있자.'],
  breakTyping: ['쉬는 시간인데... 그래도 같이 할게.'],
  breakEnd: ['다시 해 볼까? 준비되면 눌러 줘.', '쉬는 시간 끝. 시작할 때 알려 줘.'],
  away: ['자리 비운 것 같아서 타이머 멈췄어.'],
};

// 프로그램 이름 -> 표시 이름과 종류 (내용은 읽지 않고 실행 파일 이름만 본다)
const APPS = {
  'hwp.exe': ['한글', 'doc'], 'hword.exe': ['한글', 'doc'], 'winword.exe': ['워드', 'doc'],
  'soffice.bin': ['리브레오피스', 'doc'], 'acrobat.exe': ['아크로뱃', 'doc'],
  'excel.exe': ['엑셀', 'sheet'], 'hcell.exe': ['한셀', 'sheet'],
  'powerpnt.exe': ['파워포인트', 'slide'], 'hshow.exe': ['한쇼', 'slide'],
  'code.exe': ['VS Code', 'code'], 'cursor.exe': ['Cursor', 'code'], 'pycharm64.exe': ['PyCharm', 'code'],
  'idea64.exe': ['IntelliJ', 'code'], 'rstudio.exe': ['RStudio', 'code'], 'stata-64.exe': ['Stata', 'code'],
  'statase-64.exe': ['Stata', 'code'], 'statamp-64.exe': ['Stata', 'code'], 'matlab.exe': ['MATLAB', 'code'],
  'windowsterminal.exe': ['터미널', 'code'], 'cmd.exe': ['명령 프롬프트', 'code'], 'powershell.exe': ['PowerShell', 'code'],
  'jupyter-lab.exe': ['Jupyter', 'code'], 'antigravity.exe': ['Antigravity', 'code'],
  'notion.exe': ['노션', 'notes'], 'obsidian.exe': ['옵시디언', 'notes'], 'onenote.exe': ['원노트', 'notes'],
  'notepad.exe': ['메모장', 'notes'], 'notepad++.exe': ['메모장++', 'notes'],
  'chrome.exe': ['크롬', 'browser'], 'msedge.exe': ['엣지', 'browser'], 'whale.exe': ['웨일', 'browser'],
  'firefox.exe': ['파이어폭스', 'browser'], 'arc.exe': ['Arc', 'browser'],
  'kakaotalk.exe': ['카카오톡', 'chat'], 'discord.exe': ['디스코드', 'chat'], 'slack.exe': ['슬랙', 'chat'],
  'teams.exe': ['팀즈', 'chat'], 'ms-teams.exe': ['팀즈', 'chat'], 'telegram.exe': ['텔레그램', 'chat'],
  'claude.exe': ['Claude', 'chat'], 'chatgpt.exe': ['ChatGPT', 'chat'],
  'outlook.exe': ['아웃룩', 'mail'], 'olk.exe': ['아웃룩', 'mail'],
  'kkomawriter.exe': ['꼬마 작가', 'self'], 'electron.exe': ['꼬마 작가', 'self'],
};
function appInfo(exe) {
  if (!exe || exe === 'unknown') return { name: '기타', kind: 'other' };
  const hit = APPS[exe];
  if (hit) return { name: hit[0], kind: hit[1] };
  return { name: exe.replace(/\.exe$/, ''), kind: 'other' };
}
const APP_LINES = {
  doc: ['문서 작업이구나. 같이 끝내자.', '과제야? 나도 옆에서 쓸게.'],
  sheet: ['표 작업이네. 숫자는 너한테 맡길게.', '엑셀 장인 등장.'],
  slide: ['발표 자료구나. 멋지게 나오겠다.'],
  code: ['코딩하는구나. 나는 옆에서 소설 쓸게.', '에러 없길 빌게.'],
  notes: ['정리하는구나. 나도 메모 좀 해야지.'],
  browser: ['자료 찾는 중?'],
  chat: ['답장하고 다시 하자.'],
  mail: ['메일 쓰는구나. 인사말이 제일 어렵지.'],
};

// 조건이 맞으면 한 번씩 오는 메시지
const MESSAGES = [
  {
    id: 'start',
    from: '엄마',
    when: () => true,
    text: '우리 작가님~ 글 쓴다고 방 얻어 나가더니 연락이 없네? 하루에 한 줄이라도 써라. 월세 지원은 올해까지야. 밥 챙겨 먹고!',
  },
  {
    id: 'first',
    from: '친구 지훈',
    when: (s) => s.stats.completed >= 1,
    text: '야 너 진짜 글 쓰네? 블로그 봤다 ㅋㅋ 다음에 나 주인공으로 써 줘. 멋있게.',
  },
  {
    id: 'scope1',
    from: '엄마',
    when: (s) => s.skills.scope >= 1,
    text: '웹소설도 쓴다며? 이모가 봤대. 제목이 너무 길다던데 원래 그런 거니?',
  },
  {
    id: 'fame150',
    from: '독자 쪽지',
    when: (s) => s.fame >= 150,
    text: '작가님 글 매번 챙겨 보고 있어요. 다음 화 언제 올라오나요? 기다릴게요!',
  },
  {
    id: 'editor',
    from: '출판사 편집자',
    when: (s) => s.fame >= 600,
    text: '안녕하세요, 작가님. 연재 중인 글을 인상 깊게 읽었습니다. 혹시 출간 생각 있으시면 편하게 연락 주세요.',
  },
  {
    id: 'debut',
    from: '출판사 편집자',
    when: (s) => s.flags.debut,
    text: '등단 축하드립니다! 이제 정말 작가님이시네요. 청탁 원고 보내드릴게요. 마감은... 지켜 주실 거죠?',
  },
  {
    id: 'rich',
    from: '엄마',
    when: (s) => s.stats.earned >= 10000000,
    text: '통장에 용돈 들어온 거 너니? 고맙다 우리 작가님. 근데 밥은 먹고 쓰는 거지?',
  },
  {
    id: 'best',
    from: '출판사 편집자',
    when: (s) => s.fame >= 25000,
    text: '작가님, 베스트셀러 1위입니다! 사인회 일정 잡아도 될까요? 손목 관리 잘 해 두세요.',
  },

  // ---------- 게임 진행 ----------
  {
    id: 'done5',
    from: '글쓰기 모임 선배',
    when: (s) => s.stats.completed >= 5,
    text: '원고 다섯 편째라며? 처음엔 다들 한두 편 쓰고 멈추던데. 다음 모임 때 하나 가져와 봐.',
  },
  {
    id: 'outfit1',
    from: '친구 다은',
    when: (s) => s.ownedOutfits.length >= 2,
    text: '새 옷 샀다며? 마감 끝나면 그거 입고 밥 먹으러 가자. 내가 살게.',
  },
  {
    id: 'place1',
    from: '친구 민호',
    when: (s) => s.ownedPlaces.length >= 2,
    text: '작업실 옮겼다며? 사진 좀 보내 봐. 나도 거기 가서 노트북 펴고 싶다.',
  },
  {
    id: 'contestLose',
    from: '글쓰기 모임 선배',
    when: (s) => s.stats.contests > s.stats.wins,
    text: '떨어졌다고 들었어. 나는 첫 공모전 때 심사평에 이름도 안 나왔어. 계속 내는 사람이 결국 붙더라.',
  },
  {
    id: 'contestWin',
    from: '엄마',
    when: (s) => s.stats.wins >= 1,
    text: '상 받았다며! 아빠가 동네방네 자랑하고 다녀. 상금으로 맛있는 거 꼭 사 먹어.',
  },
  {
    id: 'speed3',
    from: '친구 민호',
    when: (s) => s.skills.speed >= 3,
    text: '너 통화할 때 타자 소리 다 들린다. 손가락이 무슨 기관총이냐. 키보드 뭐 쓰는지 알려 줘.',
  },
  {
    id: 'stamps10',
    from: '친구 다은',
    when: (s) => s.stats.stampsTotal >= 10,
    text: '포모도로가 그 토마토 타이머 맞지? 나도 따라 해 봤는데 20분 버티는 것도 힘들더라. 너 진짜 끈기 있다.',
  },
  {
    id: 'quality3',
    from: '글쓰기 모임 선배',
    when: (s) => s.skills.quality >= 3,
    text: '요즘 문장이 많이 단단해졌더라. 군더더기가 줄었어. 이대로만 가.',
  },
  {
    id: 'scope2',
    from: '친구 지훈',
    when: (s) => s.skills.scope >= 2,
    text: '장편도 쓴다고? 나 조연이라도 꼭 넣어 줘. 이름은 그대로 써도 돼. 멋있게만.',
  },
  {
    id: 'done30',
    from: '친구 다은',
    when: (s) => s.stats.completed >= 30,
    text: '요즘 몇 편 썼냐고 물었더니 서른 편이라고? 나는 일기도 사흘 쓰고 말았는데. 존경한다 진짜.',
  },
  {
    id: 'place4',
    from: '친구 지훈',
    when: (s) => s.ownedPlaces.length >= 4,
    text: '너 작업실을 몇 군데나 다니는 거야. 작가라기보다 여행가 같은데 ㅋㅋ 다음엔 나도 데려가.',
  },
  {
    id: 'fame2500',
    from: '글쓰기 모임 선배',
    when: (s) => s.fame >= 2500,
    text: '요즘 모임에서 네 이름이 자주 나와. 칭찬이야. 너무 들뜨지는 말고, 하던 대로 써.',
  },
  {
    id: 'fame8000',
    from: '독자 쪽지',
    when: (s) => s.fame >= 8000,
    text: '작가님 이름으로 검색하면 이제 글이 잔뜩 나와요. 처음부터 따라온 독자로서 괜히 뿌듯합니다.',
  },

  // ---------- 시간과 날 ----------
  {
    id: 'dawn',
    from: '엄마',
    when: (s) => {
      const h = new Date(Date.now()).getHours();
      return h >= 1 && h < 5 && todayChars(s) >= 100;
    },
    text: '너 아직 안 자니? 메신저에 초록불 켜져 있던데. 글은 내일도 쓸 수 있어. 얼른 자.',
  },
  {
    id: 'weekend',
    from: '친구 민호',
    when: (s) => {
      const d = new Date(Date.now()).getDay();
      return (d === 0 || d === 6) && todayChars(s) >= 300;
    },
    text: '주말에도 쓰냐? 대단하다. 나는 오늘 하루 종일 누워서 천장만 봤어.',
  },
  {
    id: 'comeback',
    from: '글쓰기 모임 선배',
    when: (s) => daysSinceLastWrite(s) >= 7 && todayChars(s) >= 1,
    text: '한동안 안 보이더니 다시 쓰는구나. 쉬는 것도 쓰는 일의 일부야. 반가워.',
  },
  {
    id: 'together30',
    from: '친구 지훈',
    when: (s) => daysTogether(s) >= 30,
    text: '너 글 쓴다고 한 지 벌써 한 달이네. 솔직히 일주일 갈 줄 알았는데 미안 ㅋㅋ',
  },
  {
    id: 'together100',
    from: '엄마',
    when: (s) => daysTogether(s) >= 100,
    text: '글 쓴 지 벌써 백 일이래. 백일 떡이라도 보내 줄까? 꾸준한 게 제일 어려운 건데 우리 작가님 장하다.',
  },
  {
    id: 'christmas',
    from: '친구 민호',
    when: (s) => {
      const d = new Date(Date.now());
      return d.getMonth() === 11 && (d.getDate() === 24 || d.getDate() === 25) && todayChars(s) >= 1;
    },
    text: '크리스마스에도 원고라니. 케이크 한 조각은 먹으면서 해. 메리 크리스마스.',
  },
  {
    id: 'newyear',
    from: '친구 다은',
    when: (s) => {
      const d = new Date(Date.now());
      return d.getMonth() === 0 && d.getDate() === 1 && todayChars(s) >= 1;
    },
    text: '새해 첫날부터 쓰는 거야? 올해는 네 이름 박힌 책 나오는 거지? 기대할게.',
  },
];

// 메시지 조건에 쓰는 날짜 도우미 (Date.now 기준이라 테스트의 가짜 시계와 맞는다)
function dayKeyOf(t) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function todayChars(s) {
  return (s.stats.daily && s.stats.daily[dayKeyOf(Date.now())]) || 0;
}
// 오늘 전에 마지막으로 1자 이상 쓴 날로부터 며칠 지났는지 (기록이 없으면 0)
function daysSinceLastWrite(s) {
  const today = dayKeyOf(Date.now());
  const days = Object.keys(s.stats.daily || {})
    .filter((k) => k < today && s.stats.daily[k] >= 1)
    .sort();
  if (!days.length) return 0;
  const last = days[days.length - 1];
  return Math.round((Date.parse(today + 'T00:00:00') - Date.parse(last + 'T00:00:00')) / 86400000);
}
function daysTogether(s) {
  return Math.floor((Date.now() - (s.stats.startedAt || Date.now())) / 86400000);
}

if (typeof module !== 'undefined') module.exports = { PROJECTS, SKILLS, PLACES, OUTFITS, SNACKS, RANKS, LINES, MESSAGES, APPS, appInfo, APP_LINES };
