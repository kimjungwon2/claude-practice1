"use strict";

/* ===== 상수 ===== */
const CATEGORIES = ["한식", "일식", "양식", "중식", "분식", "기타"];

const DEFAULT_MENUS = [
  { id: 1, name: "김치찌개", category: "한식" },
  { id: 2, name: "비빔밥", category: "한식" },
  { id: 3, name: "초밥", category: "일식" },
  { id: 4, name: "라멘", category: "일식" },
  { id: 5, name: "파스타", category: "양식" },
  { id: 6, name: "스테이크", category: "양식" },
  { id: 7, name: "짜장면", category: "중식" },
  { id: 8, name: "짬뽕", category: "중식" },
];

const MAX_HISTORY = 50; // history 길이 상한

/* ===== LocalStorage 래퍼 ===== */
function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (e) {
    console.warn("load 실패:", key, e);
    return fallback;
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/* ===== 상태 ===== */
let menus = load("menus", null);
if (menus === null) {
  menus = DEFAULT_MENUS.slice();
  save("menus", menus);
}
let history = load("history", []);
let settings = load("settings", { excludeRecent: true, recentCount: 5 });

let activeFilter = "all";   // 'all' 또는 카테고리명 (화면 상태, 미저장)
let lastResult = null;      // 현재 화면에 떠 있는 결과 메뉴명
let wheelCandidates = [];   // 현재 원판에 그려진 후보 (그린 순서 = 칸 순서)
let currentRotation = 0;    // 누적 회전각(deg)
let isSpinning = false;     // 회전 중 여부

/* ===== 원판 색 팔레트 ===== */
const WHEEL_COLORS = [
  "#ff6b35", "#ffa600", "#ffd23f", "#06a77d",
  "#118ab2", "#7b6ef6", "#ef476f", "#8d6e63",
];

/* ===== DOM 참조 ===== */
const $ = (id) => document.getElementById(id);
const els = {
  filters: $("filters"),
  wheel: $("wheel"),
  result: $("result"),
  spinBtn: $("spin-btn"),
  eatBtn: $("eat-btn"),
  excludeToggle: $("exclude-toggle"),
  recentCount: $("recent-count"),
  addForm: $("add-form"),
  menuName: $("menu-name"),
  menuCategory: $("menu-category"),
  menuList: $("menu-list"),
  menuCount: $("menu-count"),
  historyList: $("history-list"),
};

/* ===== 후보 계산 ===== */
function getCandidates() {
  let list = menus;
  if (activeFilter !== "all") {
    list = list.filter((m) => m.category === activeFilter);
  }
  if (settings.excludeRecent) {
    const recentNames = new Set(
      history.slice(0, settings.recentCount).map((h) => h.name)
    );
    list = list.filter((m) => !recentNames.has(m.name));
  }
  return list;
}

/* ===== 룰렛 결과 텍스트 ===== */
function setResult(text, { empty = false, final = false } = {}) {
  els.result.textContent = text;
  els.result.dataset.empty = empty ? "true" : "false";
  els.result.classList.toggle("is-final", final);
}

/* ===== 원판 그리기 ===== */
function drawWheel(list) {
  const canvas = els.wheel;
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const size = 300;

  // 선명하게: 내부 해상도를 DPR 배율로
  if (canvas.width !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 4;

  wheelCandidates = list;

  // 후보 0개 → 회색 빈 원판
  if (list.length === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#e6e6e6";
    ctx.fill();
    ctx.fillStyle = "#999";
    ctx.font = "15px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("메뉴 없음", cx, cy);
    return;
  }

  const n = list.length;
  const seg = (Math.PI * 2) / n;
  const start = -Math.PI / 2; // 상단(12시)부터 시계방향

  list.forEach((m, i) => {
    const a0 = start + i * seg;
    const a1 = a0 + seg;

    // 칸 채우기
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length];
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();

    // 라벨 (라디얼)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a0 + seg / 2);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 14px 'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
    const label = m.name.length > 7 ? m.name.slice(0, 6) + "…" : m.name;
    ctx.fillText(label, r - 12, 0);
    ctx.restore();
  });
}

/* 후보가 바뀔 때마다 원판 다시 그리기 */
function refreshWheel() {
  drawWheel(getCandidates());
}

/* ===== 회전 ===== */
function spin() {
  if (isSpinning) return;

  refreshWheel(); // 최신 후보로 원판 동기화
  const candidates = wheelCandidates;
  if (candidates.length === 0) {
    setResult("뽑을 수 있는 메뉴가 없어요 😢 (필터/제외 옵션 확인)", { empty: true });
    els.eatBtn.hidden = true;
    lastResult = null;
    return;
  }

  isSpinning = true;
  els.spinBtn.disabled = true;
  els.eatBtn.hidden = true;
  lastResult = null;
  setResult("돌리는 중…", { empty: true });

  const n = candidates.length;
  const winnerIndex = Math.floor(Math.random() * n);
  const segDeg = 360 / n;

  // 당첨 칸 중심이 상단 포인터에 오도록 목표 회전각 계산
  const desired = (360 - ((winnerIndex + 0.5) * segDeg) % 360) % 360;
  let target = currentRotation - (currentRotation % 360) + desired;
  if (target <= currentRotation) target += 360;
  target += 360 * 5; // 연출용 5바퀴
  currentRotation = target;

  els.wheel.style.transform = `rotate(${target}deg)`;

  const onDone = () => {
    els.wheel.removeEventListener("transitionend", onDone);
    const pick = wheelCandidates[winnerIndex];
    lastResult = pick ? pick.name : null;
    setResult(lastResult ? `오늘은 「${lastResult}」! 🎉` : "결과 없음", { final: true });
    els.eatBtn.hidden = !lastResult;
    els.spinBtn.disabled = false;
    isSpinning = false;
  };
  els.wheel.addEventListener("transitionend", onDone);
}

/* ===== 먹은 기록 ===== */
function todayStr() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}.${dd}`;
}

function eat(name) {
  history.unshift({ name, date: todayStr() });
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
  save("history", history);
  els.eatBtn.hidden = true;
  lastResult = null;
  setResult(`${name} 먹기 완료! 맛있게 드세요 😋`, { empty: true });
  renderHistory();
  refreshWheel(); // 최근제외 ON이면 방금 먹은 칸이 빠지도록
}

/* ===== 메뉴 추가/삭제 ===== */
function addMenu(name, category) {
  name = name.trim();
  if (!name) return false;
  const dup = menus.some((m) => m.name === name && m.category === category);
  if (dup) {
    alert("이미 있는 메뉴예요.");
    return false;
  }
  menus.push({ id: Date.now(), name, category });
  save("menus", menus);
  renderMenuList();
  refreshWheel();
  return true;
}

function deleteMenu(id) {
  menus = menus.filter((m) => m.id !== id);
  save("menus", menus);
  renderMenuList();
  refreshWheel();
}

/* ===== 렌더링 ===== */
function renderFilters() {
  const all = ["all", ...CATEGORIES];
  els.filters.innerHTML = "";
  all.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter-btn" + (activeFilter === cat ? " is-active" : "");
    btn.textContent = cat === "all" ? "전체" : cat;
    btn.addEventListener("click", () => {
      activeFilter = cat;
      renderFilters();
      refreshWheel();
    });
    els.filters.appendChild(btn);
  });
}

function renderCategoryOptions() {
  els.menuCategory.innerHTML = "";
  CATEGORIES.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    els.menuCategory.appendChild(opt);
  });
}

function renderMenuList() {
  els.menuCount.textContent = `(${menus.length}개)`;
  els.menuList.innerHTML = "";

  if (menus.length === 0) {
    els.menuList.innerHTML = '<p class="empty-msg">메뉴를 추가해 주세요.</p>';
    return;
  }

  // 카테고리 순서대로 정렬해서 보여주기
  const sorted = menus
    .slice()
    .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));

  sorted.forEach((m) => {
    const item = document.createElement("div");
    item.className = "menu-item";

    const cat = document.createElement("span");
    cat.className = "menu-item__cat";
    cat.textContent = m.category;

    const name = document.createElement("span");
    name.className = "menu-item__name";
    name.textContent = m.name;

    const del = document.createElement("button");
    del.className = "menu-item__del";
    del.type = "button";
    del.textContent = "×";
    del.title = "삭제";
    del.addEventListener("click", () => deleteMenu(m.id));

    item.append(cat, name, del);
    els.menuList.appendChild(item);
  });
}

function renderHistory() {
  els.historyList.innerHTML = "";
  if (history.length === 0) {
    els.historyList.innerHTML = '<p class="empty-msg">아직 먹은 기록이 없어요.</p>';
    return;
  }
  history.forEach((h) => {
    const span = document.createElement("span");
    span.className = "history__item";
    span.textContent = `${h.name} · ${h.date}`;
    els.historyList.appendChild(span);
  });
}

function renderSettings() {
  els.excludeToggle.checked = settings.excludeRecent;
  els.recentCount.value = settings.recentCount;
}

/* ===== 이벤트 바인딩 ===== */
function bindEvents() {
  els.spinBtn.addEventListener("click", spin);

  els.eatBtn.addEventListener("click", () => {
    if (lastResult) eat(lastResult);
  });

  els.excludeToggle.addEventListener("change", () => {
    settings.excludeRecent = els.excludeToggle.checked;
    save("settings", settings);
    refreshWheel();
  });

  els.recentCount.addEventListener("change", () => {
    let n = parseInt(els.recentCount.value, 10);
    if (isNaN(n) || n < 1) n = 1;
    if (n > MAX_HISTORY) n = MAX_HISTORY;
    settings.recentCount = n;
    els.recentCount.value = n;
    save("settings", settings);
    refreshWheel();
  });

  els.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const ok = addMenu(els.menuName.value, els.menuCategory.value);
    if (ok) {
      els.menuName.value = "";
      els.menuName.focus();
    }
  });
}

/* ===== 초기화 ===== */
function init() {
  renderFilters();
  renderCategoryOptions();
  renderMenuList();
  renderHistory();
  renderSettings();
  refreshWheel(); // 최초 원판 그리기
  bindEvents();
}

document.addEventListener("DOMContentLoaded", init);
