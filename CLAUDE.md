# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요
"오늘 뭐 먹지?" — 점심 메뉴를 회전 룰렛으로 뽑는 **순수 정적 웹앱**.
HTML + CSS + Vanilla JS만 사용한다. **빌드 도구·서버·DB·프레임워크·npm 의존성이 없다.** 데이터는 브라우저 **LocalStorage**에만 저장된다. (루트의 `.idea/`는 IntelliJ 잔재이며 Java/JPA는 쓰지 않는다 — 무시.)

## 실행 / 검사 명령
- **앱 실행**: `index.html`을 브라우저에서 직접 연다. (로컬 서빙이 필요하면 `python -m http.server` 후 `localhost:8000`)
- **린트(문법 검사)**: `node --check app.js` — 유일한 자동 검사 수단.
- **테스트**: 아직 없음. 커밋 훅의 test 단계는 자리표시자(`// TODO`)다.
- **빌드**: 없음(정적 사이트).

## 아키텍처 (큰 그림)
파일은 3개뿐이고 로직은 전부 `app.js` 한 파일에 있다(모듈 없음).

- **`index.html`**: 정적 마크업. 각 요소에 `id`가 있고 `app.js`의 `els` 객체가 그 id로 DOM을 잡는다. UI를 추가할 때는 **`index.html`의 id와 `els` 매핑을 함께** 맞춰야 한다.
- **`app.js`**: 상태 + LocalStorage + 룰렛 + 렌더링 전부.
- **`style.css`**: 회전 원판(`#wheel`)은 CSS `transform: rotate()` + `transition`(ease-out)으로 돈다.

### 상태와 저장
- **영속 상태(LocalStorage 키 3개)**: `menus`(`[{id,name,category}]`), `history`(먹은 기록, 최신이 앞), `settings`(`{excludeRecent, recentCount}`).
- **휘발 상태(메모리)**: `activeFilter`, `wheelCandidates`, `currentRotation`, `isSpinning`.
- LocalStorage 접근은 **반드시 `load(key, fallback)` / `save(key, value)` 래퍼만** 사용한다(직접 `localStorage` 접근 금지). 첫 실행 시 `menus`가 없으면 `DEFAULT_MENUS`로 시드된다.

### 핵심 데이터 흐름 (여러 파일/함수를 봐야 이해되는 부분)
- **`getCandidates()`** 가 "지금 뽑을 수 있는 메뉴"의 단일 기준이다 — `activeFilter` 필터 + (`settings.excludeRecent`면) `history` 최근 `recentCount`개 제외를 적용한다.
- **`drawWheel(list)`** 는 후보를 캔버스 파이로 그리고 `wheelCandidates`에 저장한다. **`refreshWheel()` = `drawWheel(getCandidates())`**.
- ⚠️ **중요 규칙**: 후보 집합이 바뀌는 모든 지점에서 `refreshWheel()`을 호출해야 원판이 동기화된다 — 필터 클릭, 메뉴 추가/삭제, 최근제외 토글·개수 변경, `eat()` 직후, `init()`. (새 "후보를 바꾸는" 동작을 추가하면 여기서 `refreshWheel()` 호출을 빠뜨리지 말 것.)
- **`spin()`**: 먼저 당첨 `winnerIndex`를 랜덤으로 정하고, 그 칸이 상단 포인터 아래 멈추도록 목표 회전각을 역산한다(연출용 +5바퀴). CSS transform을 걸고 **`transitionend`** 에서 결과 확정 + "이거 먹기" 노출. 각도 부호를 바꾸면 포인터-당첨이 어긋나니 주의.
- 렌더링은 상태 변경 시 전체를 다시 그리는 `render*()` 함수들(`renderFilters`/`renderMenuList`/`renderHistory`/`renderSettings`)로 처리한다.
- 이벤트 바인딩과 최초 렌더는 `DOMContentLoaded` → `init()`에서 한 번만.

## `.claude/` 도구 (이 저장소 전용)
- **커밋 전 훅** — `.claude/hooks/pre-commit-check.js` + `.claude/settings.json`. 이건 git 훅이 아니라 **Claude Code `PreToolUse` 훅**이다: Claude가 Bash로 `git commit`을 실행하려 할 때 가로채 lint(`node --check app.js`) → build(핵심 파일 존재 확인) → test(자리표시자)를 돌리고, 실패하면 `exit 2`로 커밋을 **차단**한다. 검사 단계를 바꾸려면 이 스크립트의 `steps` 배열을 수정한다. (settings.json의 훅을 고친 뒤엔 `/hooks`를 한 번 열거나 재시작해야 반영될 수 있다.)
- **코드 리뷰 스킬** — `.claude/skills/code-review/SKILL.md` (정확성/재사용·단순화·효율/가독성 기준 리뷰 절차).
- **코드 리뷰 서브에이전트** — `.claude/agents/code-reviewer.md` (위 스킬을 호출해 리뷰 수행).

## 주의할 점
- 이 디렉터리는 **아직 git 저장소가 아니다.** 실제 커밋/훅 동작까지 보려면 `git init`이 필요하다.
- UI·주석·문자열은 한국어다. 기존 톤과 주석 밀도를 맞출 것.
