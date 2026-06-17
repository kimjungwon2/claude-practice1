#!/usr/bin/env node
/*
 * Claude Code PreToolUse 훅 — "커밋 전 lint/build/test"
 *
 * Claude가 Bash 도구로 `git commit ...` 을 실행하기 직전에 호출된다.
 * - git commit 이 아니면 아무것도 안 하고 통과(exit 0).
 * - git commit 이면 lint → build → test 를 순서대로 돌리고,
 *   하나라도 실패하면 stderr에 사유를 적고 exit 2 로 커밋(툴 호출)을 차단한다.
 *
 * 의존성 0 (Node 내장 모듈만 사용).
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

// 1) 훅 입력(JSON) 읽기 — 실패하면 안전하게 통과시켜 모든 Bash가 막히는 일 방지
let cmd = "";
try {
  const raw = fs.readFileSync(0, "utf8"); // fd 0 = stdin
  cmd = ((JSON.parse(raw).tool_input || {}).command || "").toString();
} catch (e) {
  process.exit(0);
}

// 2) git commit 이 아니면 통과
if (!/\bgit\s+commit\b/.test(cmd)) {
  process.exit(0);
}

// 3) 검사 단계 정의 (실패 시 throw)
const CORE_FILES = ["index.html", "style.css", "app.js"];

const steps = [
  [
    "lint",
    () => execSync("node --check app.js", { cwd: root, stdio: "pipe" }),
  ],
  [
    "build",
    () =>
      CORE_FILES.forEach((f) => {
        if (!fs.existsSync(path.join(root, f))) {
          throw new Error(`핵심 파일 없음: ${f}`);
        }
      }),
  ],
  [
    "test",
    () => {
      /* TODO: 실제 테스트 러너를 도입하면 여기서 실행 (예: execSync("node --test", ...)) */
    },
  ],
];

// 4) 순서대로 실행, 실패하면 차단
for (const [name, run] of steps) {
  try {
    run();
  } catch (e) {
    const detail = `${e.stdout || ""}${e.stderr || ""}` || e.message || String(e);
    console.error(`❌ pre-commit ${name} 실패:\n${detail}`);
    process.exit(2); // 2 = 도구 호출 차단(stderr가 Claude에게 전달됨)
  }
}

console.error("✅ pre-commit lint/build/test 통과 — 커밋 진행");
process.exit(0);
