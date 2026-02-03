// ====== 設定 ======
const PRESET_SECONDS = { 10: 10 * 60, 7: 7 * 60 };

const START_COUNTDOWN = 5;
const END_COUNTDOWN = 10;
const INTERVAL = 30;

// ====== 状態 ======
let targetSeconds = PRESET_SECONDS[10];
let remainingSeconds = targetSeconds;

let running = false;
let paused = false;

let startTimeMs = null;
let pauseStartedMs = null;
let pausedTotalMs = 0;

let nextSpeakAt = null;
let lastEndCountSpoken = null;
let lastBeepSecond = null;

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

// ====== 音声 ======
function speak(text) {
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ja-JP";
  window.speechSynthesis.speak(u);
}

// ====== ピッ音 ======
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function beep() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.frequency.value = 1100;

  gain.gain.setValueAtTime(0.5, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(t);
  osc.stop(t + 0.12);
}

// ====== 表示 ======
function fmtMMSS(sec) {
  return `${String(Math.floor(sec/60)).padStart(2,"0")}:${String(sec%60).padStart(2,"0")}`;
}

function updateUI() {
  display.textContent = fmtMMSS(remainingSeconds);
  subDisplay.textContent = `設定:${fmtMMSS(targetSeconds)}`;
}

// ====== ロジック ======
function nowMs(){return performance.now();}

function elapsedSec(){
  if(!startTimeMs) return 0;
  const base=(paused?pauseStartedMs:nowMs())-startTimeMs-pausedTotalMs;
  return Math.floor(base/1000);
}

function setTarget(s){
  targetSeconds=s;
  remainingSeconds=s;
  nextSpeakAt=null;
  lastBeepSecond=null;
  updateUI();
}

function wait(ms){return new Promise(r=>setTimeout(r,ms));}

function phrase(sec){
  const m=Math.floor(sec/60), s=sec%60;
  if(m===0) return `${s}秒経過`;
  if(s===0) return `${m}分経過`;
  return `${m}分${s}秒経過`;
}

async function startSeq(){
  statusPill.textContent="開始カウント";
  for(let i=START_COUNTDOWN;i>=1;i--){
    beep();
    speak(String(i));
    await wait(1000);
  }
  speak("計測開始");
}

async function start(){
  if(running&&!paused) return;
  ensureAudio();

  if(!running){
    await startSeq();
    running=true;
    startTimeMs=nowMs();
    pausedTotalMs=0;
    nextSpeakAt=INTERVAL;
    statusPill.textContent="実行中";
  } else {
    paused=false;
    pausedTotalMs+=nowMs()-pauseStartedMs;
  }
}

function pause(){
  if(!running) return;
  paused=true;
  pauseStartedMs=nowMs();
}

function reset(){
  running=false;
  paused=false;
  remainingSeconds=targetSeconds;
  nextSpeakAt=null;
  lastBeepSecond=null;
  updateUI();
}

function tick(){
  if(!running||paused) return;

  const e=elapsedSec();
  remainingSeconds=Math.max(0,targetSeconds-e);

  // ✅ 毎秒ピッのみ
  if(e!==lastBeepSecond && e>=1 && remainingSeconds>0){
    beep();
    lastBeepSecond=e;
  }

  // ✅ 30秒ごと読み上げ（ピッ無し）
  if(nextSpeakAt && e>=nextSpeakAt && remainingSeconds>0){
    speak(phrase(nextSpeakAt));
    nextSpeakAt+=INTERVAL;
  }

  // 終了前10秒読み上げ（ピッは毎秒ですでに鳴る）
  if(remainingSeconds<=END_COUNTDOWN && remainingSeconds>=1){
    if(lastEndCountSpoken!==remainingSeconds){
      speak(String(remainingSeconds));
      lastEndCountSpoken=remainingSeconds;
    }
  }

  // 終了
  if(remainingSeconds===0){
    const m=Math.floor(targetSeconds/60);
    speak(`${m}分経過、計測終了`);
    running=false;
    statusPill.textContent="終了";
  }

  updateUI();
}

// ====== イベント ======
preset10.onclick=()=>setTarget(PRESET_SECONDS[10]);
preset7.onclick=()=>setTarget(PRESET_SECONDS[7]);
applyCustom.onclick=()=>setTarget(Number(customMin.value)*60+Number(customSec.value));
startBtn.onclick=start;
pauseBtn.onclick=pause;
resetBtn.onclick=reset;

setTarget(PRESET_SECONDS[10]);
setInterval(tick,120);
