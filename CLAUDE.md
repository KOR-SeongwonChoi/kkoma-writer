# 꼬마 작가 (KkomaWriter)

## 1. 프로젝트 개요

- 내가 타자를 치는 만큼 옆에서 같이 글을 쓰는 데스크톱 친구 앱. 스팀 게임 Little Writer Desktop Companion(영어)에서 출발해 한국어판으로 만들었고, 지금은 **개인 업무 게임화 앱**이 목표다. 과제, 보고서, 코딩 등 어떤 프로그램에서 치든 센다.
- 원작의 그림, 이름, 문구는 쓰지 않는다. 그림과 대사는 전부 새로 만든 것.
- 대상: **Windows x64만**. 여러 기기에서 같은 계정으로 진행을 이어 할 수 있다 (8장).
- 핵심 느낌: **내가 일할 때 같이 일하는 느낌**. 꼬마 작가는 조용히 옆에서 자기 일 하는 동료 성격.
- 저장소: https://github.com/KOR-SeongwonChoi/kkoma-writer (공개, main). 개발 폴더는 `C:\Users\septe\dev\kkoma-writer` (OneDrive 밖)

## 2. 기술 구성

- Electron 45 (Node 24). Supabase JS가 Node 22 이상의 전역 WebSocket을 요구한다
- `uiohook-napi`: 전역 키보드와 마우스 입력 감지 (다른 프로그램에서 친 것도 셈)
- `koffi`: Win32 API 호출. 한/영 상태 감지와 지금 포커스된 프로그램의 실행 파일 이름 감지
- `@supabase/supabase-js`: 기기 사이 동기화. `electron-updater`: 자동 업데이트
- 글꼴: 갈무리(Galmuri11, Galmuri11-Bold, Galmuri9). `src/fonts/`에 직접 넣어 둠 (SIL OFL, `src/fonts/OFL.md`)
- 그림: 캔버스에 직접 그리는 픽셀 아트 (논리 해상도 180x100, 2배 확대). 이미지 파일 없음 (`src/icon.png`, `build/icon.png` 아이콘만)
- 소리: Web Audio로 직접 합성 (파일 없음)

### 파일 구조와 역할

| 파일 | 역할 |
|---|---|
| `main.js` | 메인 프로세스. 창(테두리 없음, 항상 위, 접힘 360x326 / 펼침 360x664), 키 입력 훅, 0.15초마다 렌더러로 입력 전송, 저장(save.json, 백업), settings.json, 클라우드 연결, 자동 업데이트, 종료 절차, IPC |
| `preload.js` | `window.desk` API를 렌더러에 노출 (contextIsolation) |
| `src/hangul.js` | 두벌식 한글 오토마타. 자모를 받아 글자 조합 이벤트(start, commit, undo)를 낸다 |
| `src/counting.js` | 글자 세기 규칙 (3장). 1자 = 3단위(unit)로 계산 |
| `src/ime.js` | koffi로 한/영 상태(`isHangulMode`)와 포커스 프로그램 이름(`foregroundApp`) 감지 |
| `src/cloud.js` | 기기 사이 동기화 (8장) |
| `src/cloud-config.js` | Supabase Project URL과 Publishable key |
| `src/data.js` | 원고, 실력, 장소, 옷, 간식, 칭호, 대사, 메시지, 프로그램 이름 표 |
| `src/sprites.js` | 장면과 캐릭터 픽셀 그리기 (장소별 배경, 옷, 동작) |
| `src/sound.js` | 효과음, BGM(카페, 빗소리), 꼬마 작가 타자 소리 |
| `src/game.js` | 렌더러의 게임 로직과 화면 전부 (시작 화면, 클라우드 화면 포함) |
| `src/index.html`, `src/style.css` | 화면 |
| `tests/counting.test.js`, `tests/cloud.test.js` | 테스트 (10장) |
| `.github/workflows/release.yml` | 릴리스 자동 배포 (9장) |

## 3. 글자 세기 규칙 (사용자와 확정한 것)

- 한글: **완성된 글자 1개 = 1자** (안녕 = 2자, ㅋㅋ = 2자). 모음이 붙는 순간 바로 1자로 센다 (반응을 빠르게)
- 숫자와 기호: **1개 = 1자** (Shift+숫자 기호 포함)
- 영문 알파벳: **3개 = 1자** (hello = 약 1.7자). 소수까지 쌓는다
- 띄어쓰기, 엔터, 탭, 방향키: 세지 않음. 조합 중인 한글만 확정
- **같은 글자 연속은 2개까지만** 셈 (ㅇㅇㅇㅇ = 2자, aaaa = 2/3자, ===== = 2자). **숫자만 4개까지** (10000 = 5자). 띄어쓰기는 반복을 끊지 않음 (ㅋㅋ ㅋㅋ = 2자)
- 백스페이스: 조합 중인 글자만 되돌림. 이미 확정된 글자를 지워도 진행은 줄지 않음
- Ctrl, Alt, Win 조합 단축키는 세지 않음. 오른쪽 Alt가 한/영 키인 키보드가 있어서 이때 한/영 상태 캐시를 비움 (사용자 키보드는 한/영 키가 따로 있다)
- 한/영 판정: 설정에서 자동(기본) / 항상 한글 / 항상 영문. 자동은 `GetGUIThreadInfo`로 **포커스를 가진 칸**을 찾아 그 IME에 `WM_IME_CONTROL` + `IMC_GETCONVERSIONMODE`를 보내 `IME_CMODE_NATIVE` 비트로 판단한다. 맨 위 창을 보면 안 된다 (Windows 11 메모장은 창과 입력 칸의 스레드와 한/영 상태가 따로다). 칸을 못 찾으면 맨 위 창, 알 수 없으면 직전 값, 처음엔 한글로 가정
- 프로그램은 고르지 않고 **전부 센다** (사용자 결정). 대신 기록 탭에 프로그램별 글자 수를 보여 준다
- 친 내용은 절대 저장하지 않는다. 숫자와 실행 파일 이름만 저장

## 4. 게임 시스템

- **원고 18종**, 기획력 단계(0~5)로 열림. 일기 300자부터 대하소설 20만 자까지. 일부는 공모전(당선 확률, 문장력 1레벨당 +5%p, 최대 85%). 신춘문예 당선 시 등단 플래그
- **원고 진행** = 친 글자 x 타자 속도(1 + 0.35 x 레벨) x 장소 보정 x 의욕 보정 x 포모도로 집중 보너스
- **수익**: 기본 보수 x 문장력(1 + 0.25 x 레벨) x 장소 보정 x 랜덤 0.85~1.35
- **실력**: 타자 속도(15,000원부터 1.75배씩), 문장력(25,000원부터 1.85배씩), 기획력(6만 -> 60만 -> 400만 -> 2,500만 -> 1.2억원, 명성 20/150/800/4000/15000 필요)
- **의욕**: 1자마다 0.02 감소. 50 아래 0.8배, 20 아래 0.5배(휴대폰 보는 모습). 회복은 간식 4종, 산책(3분 자리 비움, 의욕 100, 30분 쿨다운), 2분 무입력 시 낮잠(1분에 +4), 포모도로 휴식, 원고 완성 +15
- **장소 6곳**: 자취방, 카페, 도서관 열람실, 한옥 서재, 바닷가 작업실, 옥상 작업실(도장 30개로 열림, 집중 보너스 1.3배)
- **옷 6벌**: 후드티, 니트 조끼, 베레모, 생활한복, 트렌치코트, 집중 머리띠(도장 10개). 꾸미기용
- **칭호 8단계**: 습작생부터 국민 작가까지 (명성 기준)
- **메시지 8개**: 엄마, 친구 지훈, 독자, 출판사 편집자. 조건 달성 시 도착
- 원고 완성 후 같은 원고가 자동으로 다시 시작. 원고를 바꾸면 진행이 사라짐(5% 넘으면 두 번 눌러 확인)
- 앱이 꺼진 동안은 진행 없음

## 5. 같이 일하는 느낌

- **리듬 따라 하기**: 최근 5초 동안 초당 3자 이상이면 빠르게 치는 동작(손 주변 효과), 그 아래는 보통 쓰기, 멈추면 생각하기
- **오래 일하면**: 쉬지 않고 50분(5분 넘게 안 치면 쉰 것으로 봄) 일하면 기지개를 켜며 쉬자고 함. 25분 쿨다운. 포모도로 사용 중에는 생략
- **프로그램 반응**: 실행 파일 이름으로 종류를 나눠(문서, 표, 발표, 코드, 노트, 브라우저, 메신저, 메일) 그 프로그램에서 10자 이상 친 뒤 멈추면 한마디. 종류별 쿨다운
- **시간 반응**: 아침 5~11시 첫 입력에 인사(하루 한 번), 새벽 1~5시에는 한 시간에 한 번 무리하지 말자고 함
- **타자 중에는 말 걸지 않기**: 마지막 입력 후 2초가 지나야 말풍선을 띄운다. 그 전의 말은 대기열에 넣었다가 멈추면 보여 줌 (원고 완성, 포모도로 알림은 예외)
- **말풍선 빈도** 설정: 조용히(포모도로, 완성, 새벽 안내만) / 보통(기본, 혼잣말 4~8분 간격) / 자주(1.5~3분)
- 대사는 **조용한 동료 톤** (예: 나도 방금 한 문단 끝냈어.)

## 6. 포모도로와 BGM

- 포모도로는 **선택 기능**. 창 아래 줄의 집중 시작 버튼
- 모드: **20분 / 5분**(4세트마다 15분 긴 휴식), **50분 / 10분**(2세트마다 20분). 자유 모드와 25분 모드는 사용자 요청으로 지움. 예전 저장의 다른 모드는 20분으로 바꿈
- 집중 중 원고 진행 **1.2배**(옥상 작업실 1.3배). 세트 완료 시 도장 1개, 효과음, Windows 알림, 휴식 자동 시작
- 집중 중 **10분 무입력이면 일시정지**, 다시 치면 이어서 감 (끝나는 시각을 멈춘 만큼 미룸)
- 휴식 중 꼬마 작가는 차를 마시거나 기지개. 의욕 회복(짧은 휴식 1분에 +6, 긴 휴식 +10). 휴식 중 타자도 정상으로 셈 (한 번만 한마디)
- 그만 버튼은 두 번 눌러야 멈춤
- **BGM**: 카페 / 빗소리 중 선택 (끄기 옵션은 지움). 음량 막대 왼쪽 **스피커 아이콘을 누르면 빨간 대각선이 그어진 아이콘으로 바뀌며 음소거**. 처음 실행 시 음소거 상태. 음소거는 BGM과 꼬마 작가 타자 소리에만 적용되고 효과음은 별도 체크

## 7. UI 결정 사항

- **시작 화면** (game.js의 `startPhase`: loading -> start 또는 gate -> game)
  - 로딩: 꼬마 작가 그림과 원고지 칸. 최소 1.2초, 서버가 10초 넘게 답이 없으면 기다리지 않고 게임으로
  - start(로그인 전): 이메일, 비밀번호, 로그인, 처음이면 가입, 로그인 없이 하기. 로그인 없이 하기를 고르면 settings.json의 `guest`가 켜져 다음부터 건너뜀. 구글, 카카오 로그인 자리(`#social-login`)를 비워 둠
  - gate(다른 기기 물음): 다른 기기가 쓰는 중이거나 충돌이면 게임 화면을 보여 주지 않고 여기서 묻는다. 다른 기기가 놓으면 자동으로 이어서 시작
  - 클라우드 설정(`cloud-config.js`)이 비어 있으면 시작 화면 없이 바로 게임
  - 접힌 창 높이에서는 칸과 버튼을 줄여 한 화면에 들어가게 함 (`@media (max-height: 400px)`)
- **설정은 장면 오른쪽 위 모서리의 톱니바퀴 아이콘**으로 연다 (자취방 포스터 옆, 포스터는 가리지 않음). 누르면 제목줄 아래를 덮는 설정 화면, x나 톱니바퀴로 닫음. 펼친 메뉴의 탭은 원고 / 실력 / 상점 / 기록 (설정 탭은 없앰)
- 설정 순서: 클라우드 동기화, 포모도로, 말풍선, BGM, 입력 언어 감지, 항상 위, 초기화(두 번 눌러 확인), 버전 표시
- 제목줄의 작은 구름: 초록 동기화됨, 노랑 맞추는 중, 주황 연결 안 됨이나 다른 기기 사용 중. 마우스를 올리면 상태 설명
- 팝업은 버튼 여러 개를 지원한다. key가 있는 팝업(클라우드)은 대기열 맨 앞
- 진행 막대는 원고지 20칸 모양
- 색감은 원고지 느낌의 따뜻한 갈색 톤 (원작의 초록 게임보이 톤을 쓰지 않음)
- 창밖은 실제 시간에 맞춰 낮, 노을, 밤
- 기록 탭: 오늘 쓴 글자, 전체 글자, 오늘과 전체 도장, 포모도로 집중 시간, 최근 7일 막대 그래프, 오늘과 전체의 프로그램별 글자 수, 받은 메시지

## 8. 저장과 기기 동기화

### 로컬 저장

- 위치: `%APPDATA%\꼬마 작가\save.json` (Electron userData, productName 기준). 창 설정, 기기 ID, 동기화 기준점은 `settings.json`, 로그인 세션은 `auth.json`
- 바뀐 게 있으면 5초마다 저장, 원고 완성 등은 즉시. 임시 파일에 쓰고 이름을 바꾸는 방식. 렌더러는 저장할 때마다 `S.savedAt = Date.now()`를 넣는다
- **10분마다 save.json.bak 백업**, save.json을 못 읽으면 백업에서 불러옴
- 저장 구조를 바꿀 때는 `mergeState`에서 예전 저장을 옮겨 준다 (예: v1.2에서 ambient -> bgm, bgmMuted)
- 끌 때(창 닫기, 종료 버튼, 업데이트 설치 모두): main이 렌더러에 flush를 요청해 남은 진행을 저장하고, 사용권을 반납한 뒤 (최대 4초) 종료한다
- 설치한 앱과 `npm start`는 같은 저장을 써서 동시에 켜지지 않는다 (단일 인스턴스)

### Supabase

- 테이블 (SQL Editor에서 실행한 것)

```sql
create table public.saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  device_id text,
  device_name text,
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.saves enable row level security;
create policy "own select" on public.saves for select using (auth.uid() = user_id);
create policy "own insert" on public.saves for insert with check (auth.uid() = user_id);
create policy "own update" on public.saves for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update on public.saves to authenticated;
```

- 이 프로젝트에서는 새 테이블에 권한이 자동으로 주어지지 않아서 마지막 grant 줄이 필요했다. anon에는 주지 않는다
- Authentication에서 **Confirm email을 껐다** (가입 즉시 로그인)
- 앱에는 Project URL과 **Publishable key**(sb_publishable_)만 넣는다. 공개 저장소에 올라가도 되는 키. **Secret key(service_role)는 절대 넣지 않는다**
- 무료 플랜은 1주일 동안 사용이 적으면 일시정지될 수 있다. 연결이 안 되면 로컬 저장으로 계속 돌고, 대시보드에서 복구하라는 안내를 띄운다

### 동기화 (`src/cloud.js`, 메인 프로세스)

원칙
- **로컬 save.json이 항상 기본**, 클라우드는 그 위에 얹는다. 연결이 안 돼도 게임은 계속 돈다
- **한 번에 한 기기만 진행을 쌓는다**: 쓰는 기기가 **2분짜리 사용권(lease)** 을 잡고 30초마다 저장 또는 갱신
- 양쪽 다 바뀌었으면 사용자가 고른다

상태: off(설정 없음), signedout, connecting, synced, offline, blocked(다른 기기가 쓰는 중), prompt(선택 기다림). 상태마다 seq를 붙여 늦게 도착한 예전 상태를 렌더러가 버린다

구성
- `createClient`의 auth storage는 userData의 `auth.json`에 읽고 쓰는 어댑터. fetch에 8초 시간 제한
- 로그인: 이메일 + 비밀번호. 오류 메시지는 한국어로 바꿈
- 기기 식별: settings.json의 `deviceId`(처음 실행 때 `crypto.randomUUID()`), 기기 이름은 `os.hostname()`
- 기준점(settings.json의 `cloudMeta`): `userId`, `lastRemoteIso`, `lastRemoteAt`, `lastLocalSavedAt`, `pendingIso`, `pendingSavedAt`

연결(connect, 시작과 로그인 직후, 사용권을 잃었을 때)
1. 렌더러에 flush를 요청하고 원격 행을 읽는다
2. 원격 행이 없으면 내 저장을 올리고 사용권을 잡음
3. 다른 기기가 사용권을 가지고 있으면(`device_id`가 내 것이 아니고 `lease_until > now`) 이어 하기 질문(takeover, 이미 쓰던 중이었으면 lost)
4. 사용권을 먼저 잡고 비교한다. 고르는 동안에도 사용권을 유지한다
5. 원격 변경 = 다른 계정이었거나 updated_at이 기준점과 500ms 넘게 다름 (늦든 이르든. 기기 시계가 달라도 놓치지 않게). 로컬 변경 = savedAt이 기준점과 다름 (크기로 비교하면 시계가 느린 기기의 진행을 놓친다). 처음 로그인하는 기기면 로컬이 새 게임 수준(50자 미만, 완성 0편)인지로 판단
6. 올린 뒤 응답만 못 받은 저장은 pendingIso로 알아보고 내 것으로 친다
7. 둘 다 바뀜 -> 충돌 질문(양쪽 요약). 로컬 저장이 새 게임 수준인데 클라우드에 진행이 있어도 충돌로 묻는다 (저장이 사라진 경우 덮지 않게). 원격만 -> 받아 와서 렌더러에 적용. 로컬만 -> 올림. 둘 다 아님 -> 사용권만

주기 저장(tick, 30초)
- 조건부 update: `user_id = 나` AND (`device_id = 나` OR `lease_until < now`) AND `updated_at = lastRemoteIso`. PostgREST `or` 필터 값은 큰따옴표로 감쌈
- 바뀐 행이 0개 -> 다른 기기가 가져갔거나 그사이 저장한 것 -> connect를 다시 실행. **이 조건 덕분에 오래 꺼져 있던 기기가 새 진행을 덮어쓰지 않는다**
- blocked면 원격만 보고 다른 기기가 놓았을 때 connect. 네트워크 오류 -> offline, 다음 tick에 다시

렌더러 쪽
- blocked, prompt 동안: 친 글자를 진행에 넣지 않고, 저장하지 않고, 구매, 포모도로, 의욕 회복도 멈춘다
- connecting 동안 친 글자는 모아 뒀다가 끝나면 넣는다
- 받아 온 진행(cloud-load)을 화면에 넣는 동안 main은 렌더러의 저장을 받지 않는다 (예전 진행으로 덮지 않게)

## 9. 배포와 자동 업데이트

- `npm start`: 개발 실행. `npm test`: 테스트 두 개. `npm run dist`: 로컬에서 설치 파일 만들기 (`dist/`)
- 설치 파일: electron-builder, NSIS 한 번 클릭 설치, x64, 사용자 폴더(`%LOCALAPPDATA%\Programs\kkoma-writer`)에 설치. 이름 `KkomaWriter-Setup-버전.exe`. 서명하지 않아 SmartScreen 경고가 뜬다
- `asar`는 껐다 (koffi와 uiohook의 .node 파일 로딩을 단순하게). `npmRebuild`도 끔. productName이 같아서 예전 저장이 이어진다
- `build/icon.png`: `src/icon.png`(64x64)를 256x256으로 nearest 확대
- **배포 방법**: package.json의 version을 올려 커밋하고 push, 같은 이름의 태그(예: v1.3.2)를 push
- GitHub Actions(`.github/workflows/release.yml`): `v*` 태그 push 또는 수동 실행. windows-latest, Node 22 -> `npm ci` -> 태그와 package.json 버전이 같은지 확인 -> 테스트 두 개 -> `electron-builder --publish never`로 빌드 -> `gh release create`로 설치 파일, blockmap, latest.yml을 한 번에 올림
- electron-builder의 GitHub 올리기(`--publish always`)는 같은 태그로 릴리스를 두 개 만들어 파일이 나뉘어 올라갔다 (v1.3.0, v1.3.1. blockmap만 든 중복은 지웠다). 그래서 올리기는 gh로 한다. package.json의 `build.publish`는 앱 안의 app-update.yml을 만들려고 남겨 둔다
- 자동 업데이트(main.js, 설치한 앱에서만): 창 로드 10초 뒤, 이후 6시간마다 확인. 받아 두면 렌더러에 `update-ready` -> 팝업(지금 다시 시작 / 나중에). 시작 화면에서는 게임에 들어간 뒤 묻는다. 지금이면 종료 절차(저장, 사용권 반납) 뒤 `quitAndInstall`. 나중에면 앱을 끌 때 설치
- 릴리스 이력: v1.3.0(첫 릴리스), v1.3.1(자동 업데이트 확인용, 코드 변경 없음). 설치와 v1.3.0 -> v1.3.1 자동 업데이트를 실제로 확인했다

## 10. 테스트

- `tests/counting.test.js`: 키 입력 문자열로 글자 수 확인 (안녕하세요 5, ㅇ x 11 2, ㅋㅋㅋㅋㅋ 2, 각각각 2, 사랑<< 2, hello 5/3, ===== 2, 2026 4, 100000 5, 혼합 입력 등). 실패 시 exit 1
- `tests/cloud.test.js`: Supabase 클라이언트를 가짜 DB로 바꿔(`Module._load` 가로채기) 두 기기 시나리오 14개 확인 (첫 업로드, 진행 push, blocked, 이어 하기, 넘어간 것 감지, 종료 시 반납, 충돌, 오프라인 복구, 오래된 기기가 덮지 않음, 충돌 중 껐다 켜기, 응답만 잃은 저장, 저장이 사라진 경우, 시계가 느린 기기, 로그아웃). Date.now도 가짜 시계를 쓰므로 코드에서는 `new Date()` 대신 `new Date(Date.now())`를 쓴다

## 11. 남은 할 일

- 다른 PC에서 같은 계정으로 실제 동기화 확인 (한 PC에서 로그인과 동기화는 확인했다)
- 프로그램별 한/영 감지와 글자 수 확인 (한글, 워드, 크롬, VS Code, 카카오톡). 메모장은 고쳐서 확인했다. 사용자가 나중으로 미룸
- 포모도로 Windows 알림 확인
- 시작 화면과 설정의 로그인 칸에서 친 글자도 진행으로 센다. 고칠지 정하지 않았다
- npm audit: 앱에 들어가는 패키지는 0건. 남은 경고는 electron-builder 쪽 개발 도구뿐
- 라이선스는 사용자가 아직 정하지 않았다 (`UNLICENSED`)

## 12. 작업 규칙

- 답은 **한국어**로
- 화살표는 `->`만 쓴다 (다른 화살표 기호 쓰지 않기)
- **가운뎃점과 작은따옴표를 쓰지 않는다** (대사, UI 문구, 문서, 답변 모두)
- 기능이나 수치를 사용자와 의논하지 않고 정했으면, 끝난 뒤 무엇을 임의로 정했는지 알려 준다 (사용자가 따로 물어본 적이 있음)
- 사용자가 /ask를 붙이면 모르는 점을 먼저 묻고, 하라고 할 때 실행한다
