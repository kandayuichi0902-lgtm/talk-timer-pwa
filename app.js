// ====== 設定 ======
const PRESET_SECONDS = { 10: 10 * 60, 7: 7 * 60 };

const START_COUNTDOWN = 5;          // 開始前 5秒
const END_COUNTDOWN = 10;           // 終了前 10秒
const INTERVAL = 30;                // 30秒ごとに読み上げ

// ====== 状態 ======
let targetSeconds = PRESET_SECONDS[10];
let remainingSeconds = targetSeconds;

let running = false;
let paused = false;

let startTimeMs = null;
let pauseStartedMs = null;
let pausedTotalMs = 0;

let nextSpeakAt = null;          // 次の読み上げタイミング（経過秒）
let lastEndCountSpoken = null;   // 終了前カウント重複防止

// ====== DOM ======
const $ = (id) => document.getElementById(id);
const display = $("display");
const subDisplay = $("subDisplay");
const statusPill = $("statusPill");

const preset10 = $("preset10");
const preset7 = $("preset7");
const startBtn = $("start");
const pauseBtn = $("pause");
const resetBtn = $("reset");
const customMin = $("customMin");
const customSec = $("customSec");
const applyCustom = $("applyCustom");

// ====== 読み上げ ======
function speak(text) {
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ja-JP";
  u.rate = 1.0;
  u.pitch = 1.0;
  u.volume = 1.0;
  window.speechSynthesis.speak(u);
}

// ====== ピッ音（Web Audio） ======
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

function beep() {
  if (!audioCtx) return;

  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(880, t);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(t);
  osc.stop(t + 0.10);
}

// ====== 表示 ======
function fmtMMSS(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function setStatus(text) {
  statusPill.textContent = text;
}

function updateUI() {
  display.textContent = fmtMMSS(remainingSeconds);
  subDisplay.textContent = `設定: ${fmtMMSS(targetSeconds)} / 残り: ${fmtMMSS(remainingSeconds)}`;
  startBtn.disabled = running && !paused;
  pauseBtn.disabled = !running;
}

// ====== タイマー処理 ======
function nowMs() { return performance.now(); }

function calcElapsedSeconds() {
  if (!startTimeMs) return 0;
  const base = (paused ? pauseStartedMs : nowMs()) - startTimeMs - pausedTotalMs;
  return Math.max(0, Math.floor(base / 1000));
}

function setTarget(seconds) {
  if (running && !paused) return;
  targetSeconds = Math.max(1, seconds);
  remainingSeconds = targetSeconds;
  nextSpeakAt = null;
  lastEndCountSpoken = null;
  updateUI();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatElapsedPhrase(elapsedSec) {
  // 30秒 → "30秒経過"
  // 60秒 → "1分経過"
  // 90秒 → "1分30秒経過"
  const m = Math.floor(elapsedSec / 60);
  const s = elapsedSec % 60;

  if (m === 0) return `${s}秒経過`;
  if (s === 0) return `${m}分経過`;
  return `${m}分${s}秒経過`;
}

async function startSequence() {
  setStatus("開始カウント中");
  for (let i = START_COUNTDOWN; i >= 1; i--) {
    beep();
    speak(String(i));
    await wait(1000);
  }
  beep();
  speak("開始");
}

async function start() {
  if (running && !paused) return;

  // ユーザー操作のタイミングで音を有効化
  ensureAudio();

  if (!running) {
    await startSequence();

    running = true;
    paused = false;
    startTimeMs = nowMs();
    pausedTotalMs = 0;
    pauseStartedMs = null;

    nextSpeakAt = INTERVAL; // 30秒で最初の読み上げ
    lastEndCountSpoken = null;

    setStatus("実行中");
  } else if (paused) {
    paused = false;
    pausedTotalMs += (nowMs() - pauseStartedMs);
    pauseStartedMs = null;
    setStatus("実行中");
  }

  updateUI();
}

function pause() {
  if (!running) return;
  if (!paused) {
    paused = true;
    pauseStartedMs = nowMs();
    setStatus("一時停止");
  }
  updateUI();
}

function reset() {
  running = false;
  paused = false;
  startTimeMs = null;
  pauseStartedMs = null;
  pausedTotalMs = 0;

  remainingSeconds = targetSeconds;
  nextSpeakAt = null;
  lastEndCountSpoken = null;

  window.speechSynthesis.cancel();
  setStatus("待機");
  updateUI();
}

function tick() {
  if (!running) return;

  const elapsed = calcElapsedSeconds();
  const newRemaining = Math.max(0, targetSeconds - elapsed);

  const prevRemaining = remainingSeconds;
  remainingSeconds = newRemaining;

  // 30秒ごと：ピッ＋「◯◯経過」
  if (!paused && nextSpeakAt != null && elapsed >= nextSpeakAt && newRemaining > 0) {
    // 現在の「区切り」の経過秒を確定（ブレ対策）
    const mark = Math.floor(elapsed / INTERVAL) * INTERVAL;
    // 30秒, 60秒, 90秒... の形に揃える
    beep();
    speak(formatElapsedPhrase(mark));

    nextSpeakAt = mark + INTERVAL;
  }

  // 終了前10秒：毎秒ピッ＋数字読み上げ
  if (!paused && newRemaining <= END_COUNTDOWN && newRemaining >= 1) {
    if (prevRemaining !== newRemaining && lastEndCountSpoken !== newRemaining) {
      beep();
      speak(String(newRemaining));
      lastEndCountSpoken = newRemaining;
    }
  }

  // 終了：ピッ＋「終了」
  if (!paused && newRemaining === 0 && prevRemaining !== 0) {
    beep();
    speak("終了");
    running = false;
    paused = false;
    setStatus("終了");
  }

  updateUI();
}

// ====== イベント ======
preset10.addEventListener("click", () => setTarget(PRESET_SECONDS[10]));
preset7.addEventListener("click", () => setTarget(PRESET_SECONDS[7]));

applyCustom.addEventListener("click", () => {
  const m = Number(customMin.value || 0);
  const s = Number(customSec.value || 0);
  const total = Math.max(1, m * 60 + s);
  setTarget(total);
});

startBtn.addEventListener("click", () => start());
pauseBtn.addEventListener("click", () => pause());
resetBtn.addEventListener("click", () => reset());

// 初期表示
setTarget(PRESET_SECONDS[10]);
setStatus("待機");
updateUI();

// 画面更新ループ
setInterval(tick, 120);

// PWA: service worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
