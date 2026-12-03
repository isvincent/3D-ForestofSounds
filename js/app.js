import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* =========================================================================
 * 0. 裝置效能分級（RWD + 行動裝置最佳化）
 *    依觸控/螢幕尺寸/CPU 核心/記憶體推估 high | low，並於執行期依 FPS 動態調整解析度
 * ========================================================================= */
const IS_COARSE = window.matchMedia('(pointer: coarse)').matches;
const IS_SMALL = Math.min(window.innerWidth, window.innerHeight) < 600;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOW_END = IS_COARSE || IS_SMALL || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
const QUALITY = LOW_END
  ? { tier: 'low',  maxDpr: 1.5, minDpr: 0.75, shadowSize: 1024, shadowEvery: 3, rain: 900,  fireflies: 160, stars: 600, trees: 300, terrainSeg: 140, screenDist: 90 }
  : { tier: 'high', maxDpr: 2.0, minDpr: 1.0,  shadowSize: 2048, shadowEvery: 1, rain: 2000, fireflies: 280, stars: 900, trees: 420, terrainSeg: 180, screenDist: 140 };

// 共用暫存向量，避免動畫迴圈中每幀配置新物件造成 GC 卡頓
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const $ = (id) => document.getElementById(id);

/* =========================================================================
 * 1. 14 大場景區、22 種自然聲景與 4 種天候設定 (680×680 超廣闊保護區)
 * ========================================================================= */
const ZONES = {
  panorama:   { name: '全景俯瞰', center: new THREE.Vector3(0, 0, 0),        camPos: new THREE.Vector3(0, 210, 340),     target: new THREE.Vector3(0, 6, 0),        color: '#fbbf24' },
  valley:     { name: '迎賓溪谷', center: new THREE.Vector3(0, 0, 205),      camPos: new THREE.Vector3(18, 13, 228),     target: new THREE.Vector3(0, 2.5, 205),    color: '#38bdf8' },
  sakura:     { name: '櫻花風車', center: new THREE.Vector3(-94, 0, 193),    camPos: new THREE.Vector3(-76, 16, 214),    target: new THREE.Vector3(-94, 7, 193),    color: '#f9a8d4' },
  monolith:   { name: '迷霧石林', center: new THREE.Vector3(-167, 0, 135),   camPos: new THREE.Vector3(-145, 16, 156),   target: new THREE.Vector3(-167, 6, 135),   color: '#818cf8' },
  waterfall:  { name: '飛瀑吊橋', center: new THREE.Vector3(-210, 0, 48),    camPos: new THREE.Vector3(-182, 20, 74),    target: new THREE.Vector3(-214, 9, 44),    color: '#60a5fa' },
  maple:      { name: '楓紅鐘谷', center: new THREE.Vector3(-210, 0, -48),   camPos: new THREE.Vector3(-188, 15, -26),   target: new THREE.Vector3(-210, 5.5, -48), color: '#f87171' },
  bamboo:     { name: '靜謐竹林', center: new THREE.Vector3(-167, 0, -135),  camPos: new THREE.Vector3(-148, 12, -114),  target: new THREE.Vector3(-167, 3.8, -135),color: '#4ade80' },
  alpine:     { name: '雪松冰谷', center: new THREE.Vector3(-94, 0, -193),   camPos: new THREE.Vector3(-76, 22, -168),   target: new THREE.Vector3(-94, 11, -193),  color: '#bae6fd' },
  campfire:   { name: '營火木屋', center: new THREE.Vector3(0, 0, -215),     camPos: new THREE.Vector3(18, 11, -192),    target: new THREE.Vector3(0, 3, -215),     color: '#fb923c' },
  mushroom:   { name: '螢光菇谷', center: new THREE.Vector3(94, 0, -193),    camPos: new THREE.Vector3(76, 11, -170),    target: new THREE.Vector3(94, 3.5, -193),  color: '#e879f9' },
  canopy:     { name: '樹冠觀測', center: new THREE.Vector3(167, 0, -135),   camPos: new THREE.Vector3(144, 22, -110),   target: new THREE.Vector3(167, 12, -135),  color: '#a78bfa' },
  hotspring:  { name: '地熱溫泉', center: new THREE.Vector3(210, 0, -48),    camPos: new THREE.Vector3(186, 14, -26),    target: new THREE.Vector3(210, 2.5, -48),  color: '#22d3ee' },
  meadow:     { name: '陽光花田', center: new THREE.Vector3(210, 0, 48),     camPos: new THREE.Vector3(186, 13, 68),     target: new THREE.Vector3(210, 4, 48),     color: '#facc15' },
  lotus:      { name: '鏡面蓮池', center: new THREE.Vector3(167, 0, 135),    camPos: new THREE.Vector3(144, 12, 156),    target: new THREE.Vector3(167, 1.5, 135),  color: '#f472b6' },
  lighthouse: { name: '靜湖燈塔', center: new THREE.Vector3(94, 0, 193),     camPos: new THREE.Vector3(70, 18, 220),     target: new THREE.Vector3(94, 8, 193),     color: '#2dd4bf' }
};

const SOUND_DEFS = [
  { id: 'stream',     icon: '💧', name: '溪水潺潺',             pos: new THREE.Vector3(0, 1, 205),        vol: 0.78, color: '#38bdf8' },
  { id: 'waterwheel', icon: '⚙️', name: '木造水車轉動',         pos: new THREE.Vector3(6, 2, 201),        vol: 0.76, color: '#0ea5e9' },
  { id: 'birds',      icon: '🐦', name: '台灣藍鵲與群鳥',       pos: new THREE.Vector3(-4, 12, 198),      vol: 0.78, color: '#34d399' },
  { id: 'windmill',   icon: '🌸', name: '櫻花風車葉聲與蜂鳴',   pos: new THREE.Vector3(-94, 9, 193),      vol: 0.78, color: '#f9a8d4' },
  { id: 'monolith',   icon: '🗿', name: '巨石陣空靈泛音共鳴',   pos: new THREE.Vector3(-167, 6, 135),     vol: 0.82, color: '#818cf8' },
  { id: 'waterfall',  icon: '🌊', name: '飛瀑轟鳴與水霧',       pos: new THREE.Vector3(-216, 10, 42),     vol: 0.84, color: '#60a5fa' },
  { id: 'bell',       icon: '🔔', name: '楓紅山林古鐘共鳴',     pos: new THREE.Vector3(-210, 7, -48),     vol: 0.85, color: '#f87171' },
  { id: 'woodpecker', icon: '🪵', name: '啄木鳥／五色鳥敲木',   pos: new THREE.Vector3(-200, 8, -40),     vol: 0.72, color: '#f97316' },
  { id: 'chime',      icon: '🎋', name: '茶亭竹風鈴',           pos: new THREE.Vector3(-167, 4.5, -135),  vol: 0.80, color: '#fcd34d' },
  { id: 'shishi',     icon: '🎍', name: '驚鹿竹筒敲石',         pos: new THREE.Vector3(-162, 1.5, -138),  vol: 0.86, color: '#a3e635' },
  { id: 'alpine',     icon: '❄️', name: '雪松寒風與冰晶風鈴',   pos: new THREE.Vector3(-94, 12, -193),    vol: 0.82, color: '#bae6fd' },
  { id: 'campfire',   icon: '🔥', name: '營火木柴劈啪',         pos: new THREE.Vector3(0, 1.5, -211),     vol: 0.86, color: '#fb923c' },
  { id: 'mushroom',   icon: '🍄', name: '螢光菇谷孢子水滴',     pos: new THREE.Vector3(94, 4, -193),      vol: 0.84, color: '#e879f9' },
  { id: 'eagle',      icon: '🦅', name: '高空大冠鷲長嘯',       pos: new THREE.Vector3(167, 29, -135),    vol: 0.68, color: '#c084fc' },
  { id: 'cicada',     icon: '🦗', name: '盛夏樹梢蟬鳴',         pos: new THREE.Vector3(167, 13, -126),    vol: 0.56, color: '#bef264' },
  { id: 'hotspring',  icon: '♨️', name: '地熱溫泉冒泡與蒸氣',   pos: new THREE.Vector3(210, 2, -48),      vol: 0.82, color: '#22d3ee' },
  { id: 'meadow',     icon: '🌻', name: '陽光花田牧鈴與鳴禽',   pos: new THREE.Vector3(210, 4, 48),       vol: 0.80, color: '#facc15' },
  { id: 'frog',       icon: '🐸', name: '濕地蛙鳴合唱',         pos: new THREE.Vector3(167, 1, 135),      vol: 0.80, color: '#2dd4bf' },
  { id: 'cricket',    icon: '🪲', name: '夜間草叢蟋蟀',         pos: new THREE.Vector3(156, 1.5, 128),    vol: 0.62, color: '#4ade80' },
  { id: 'lake',       icon: '⛵', name: '靜湖拍岸與燈塔低鳴',   pos: new THREE.Vector3(94, 4, 193),       vol: 0.84, color: '#14b8a6' },
  { id: 'wind',       icon: '🍃', name: '山谷林風與松濤',       pos: new THREE.Vector3(0, 15, 0),         vol: 0.62, color: '#86efac', global: true },
  { id: 'rain_owl',   icon: '🌧️', name: '細雨雷鳴／星夜領角鴞', pos: new THREE.Vector3(0, 20, -20),       vol: 0.65, color: '#93c5fd', global: true }
];

const WEATHER_CFG = {
  morning: {
    label: '晨曦朝陽', sky: 0x87b8d4, fog: 0xa8ccbe, fogDensity: 0.00185,
    sunCol: 0xffd29e, sunInt: 1.6, sunPos: new THREE.Vector3(190, 95, 175),
    hemiSky: 0xdff5ff, hemiGnd: 0x2a452c, hemiInt: 0.82, wind: 2.5,
    mult: { stream:1, waterwheel:1, birds:1, windmill:0.95, monolith:0.85, waterfall:1, bell:1, woodpecker:0.95, chime:0.85, shishi:1, alpine:0.95, campfire:0.55, mushroom:0.85, eagle:0.9, cicada:0.45, hotspring:1, meadow:1, frog:0.72, cricket:0.2, lake:1, wind:0.75, rain_owl:0.05 }
  },
  afternoon: {
    label: '午後陽光', sky: 0x5ca4d6, fog: 0x99c2b8, fogDensity: 0.00155,
    sunCol: 0xfff5dc, sunInt: 1.94, sunPos: new THREE.Vector3(-155, 165, 130),
    hemiSky: 0xe6f7ff, hemiGnd: 0x355832, hemiInt: 0.90, wind: 3.4,
    mult: { stream:1, waterwheel:1, birds:0.82, windmill:1.1, monolith:0.8, waterfall:1, bell:0.95, woodpecker:1, chime:1, shishi:1, alpine:0.85, campfire:0.4, mushroom:0.75, eagle:1, cicada:1, hotspring:0.9, meadow:1.05, frog:0.45, cricket:0.15, lake:0.95, wind:0.9, rain_owl:0.0 }
  },
  rain: {
    label: '林間細雨', sky: 0x455a66, fog: 0x4f646e, fogDensity: 0.0034,
    sunCol: 0xa4bcc9, sunInt: 0.68, sunPos: new THREE.Vector3(55, 120, -55),
    hemiSky: 0x8ca2ae, hemiGnd: 0x1d3225, hemiInt: 0.64, wind: 5.4,
    mult: { stream:1.2, waterwheel:1.15, birds:0.25, windmill:1.25, monolith:0.95, waterfall:1.25, bell:0.9, woodpecker:0.2, chime:1.15, shishi:1, alpine:1.2, campfire:0.35, mushroom:1.15, eagle:0.15, cicada:0.05, hotspring:1.15, meadow:0.4, frog:1.1, cricket:0.5, lake:1.25, wind:1.2, rain_owl:0.95 }
  },
  night: {
    label: '靜謐星夜', sky: 0x06101b, fog: 0x091824, fogDensity: 0.0024,
    sunCol: 0x8eb8ff, sunInt: 0.48, sunPos: new THREE.Vector3(-165, 145, -135),
    hemiSky: 0x1b3452, hemiGnd: 0x0b1a14, hemiInt: 0.48, wind: 1.8,
    mult: { stream:0.95, waterwheel:0.9, birds:0.05, windmill:0.65, monolith:1.15, waterfall:0.95, bell:1.05, woodpecker:0.0, chime:0.75, shishi:0.9, alpine:1.05, campfire:1.15, mushroom:1.25, eagle:0.0, cicada:0.0, hotspring:1.1, meadow:0.3, frog:1.0, cricket:1.0, lake:1.1, wind:0.65, rain_owl:0.95 }
  }
};

const state = {
  started: false,
  weather: 'morning',
  muted: false,
  masterVol: 0.82,
  vols: {},
  spatialLevels: {},
  activity: {},
  camLerp: null,
  keys: { w:false, a:false, s:false, d:false, ArrowUp:false, ArrowDown:false, ArrowLeft:false, ArrowRight:false },
  db: 44,
  wind: 2.5,
  radarAzimuth: 0,
  lightning: 0,
  currentZone: '迎賓溪谷',
  shishiPhase: 0,
  shishiStruck: false,
  bellSwing: 0,
  // 旅人步道漫遊與自動播放系統狀態
  walker: {
    t: 0.0,            // 0..1 沿 14 區環狀步道的進度
    autoPlay: true,    // 是否自動播放步行
    speedMult: 1,      // 1x, 2x, 3x
    manualDir: 0,      // -1 後退, 0 停止, +1 前進 (按鈕按住)
    followMode: 'free',// 'free' 自由視角 | 'follow' 第三人稱跟隨 | 'fpv' 第一人稱
    walkCycle: 0,
    lastStepSin: 0,
    prevPos: new THREE.Vector3()
  }
};
SOUND_DEFS.forEach(s => { state.vols[s.id] = s.vol; state.spatialLevels[s.id] = 0; state.activity[s.id] = 0; });

/* =========================================================================
 * 2. Tone.js 22 種自然聲景 + 旅人腳步聲合成引擎
 * ========================================================================= */
class SoundscapeEngine {
  constructor() {
    this.ready = false;
    this.ch = {};
    this.timers = [];
  }

  async init() {
    if (this.ready) return;
    try {
      await Tone.start();
      this.limiter = new Tone.Limiter(-3).toDestination();
      this.master = new Tone.Gain(state.masterVol).connect(this.limiter);
      this.reverb = new Tone.Reverb({ decay: 3.1, wet: 0.32 }).connect(this.master);

      this.fft = new Tone.Analyser('fft', 64);
      this.wave = new Tone.Analyser('waveform', 64);
      this.master.connect(this.fft);
      this.master.connect(this.wave);

      SOUND_DEFS.forEach(s => { this.ch[s.id] = new Tone.Gain(0).connect(this.reverb); });

      // 旅人踩踏林間步道的輕柔腳步聲
      this.stepF = new Tone.Filter(780, 'bandpass').connect(this.master);
      this.stepF.Q.value = 1.6;
      this.stepSynth = new Tone.NoiseSynth({
        noise: { type: 'brown' },
        envelope: { attack: 0.005, decay: 0.065, sustain: 0, release: 0.04 }
      }).connect(this.stepF);
      this.stepSynth.volume.value = -16;

      // 1. 溪水潺潺
      this.streamF = new Tone.Filter(920, 'bandpass').connect(this.ch.stream);
      new Tone.Noise('pink').connect(this.streamF).start().volume.value = -16;

      // 2. 木造水車
      this.wwF = new Tone.Filter(480, 'bandpass').connect(this.ch.waterwheel);
      this.wwTrem = new Tone.Tremolo(1.8, 0.7).connect(this.wwF).start();
      new Tone.Noise('pink').connect(this.wwTrem).start().volume.value = -16;

      // 3. 台灣藍鵲與群鳥
      this.birdSynth = new Tone.FMSynth({
        harmonicity: 2.4, modulationIndex: 4.5,
        envelope: { attack: 0.015, decay: 0.14, sustain: 0.04, release: 0.12 }
      }).connect(this.ch.birds);
      this.birdSynth.volume.value = -10;

      // 4. 櫻花風車葉聲與蜜蜂嗡鳴
      this.wmWhooshF = new Tone.Filter(340, 'bandpass').connect(this.ch.windmill);
      this.wmTrem = new Tone.Tremolo(1.15, 0.78).connect(this.wmWhooshF).start();
      new Tone.Noise('pink').connect(this.wmTrem).start().volume.value = -16;
      this.beeSynth = new Tone.Synth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.15, decay: 0.3, sustain: 0.4, release: 0.35 }
      });
      const beeF = new Tone.Filter(420, 'bandpass').connect(this.ch.windmill);
      beeF.Q.value = 3.2;
      this.beeSynth.connect(beeF);
      this.beeSynth.volume.value = -20;

      // 5. 迷霧巨石陣泛音共鳴
      this.monoSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.65, decay: 1.4, sustain: 0.45, release: 2.6 }
      }).connect(this.ch.monolith);
      this.monoSynth.volume.value = -13;

      // 6. 飛瀑轟鳴 + 水霧
      this.wfLow = new Tone.Filter(240, 'lowpass').connect(this.ch.waterfall);
      new Tone.Noise('brown').connect(this.wfLow).start().volume.value = -11;
      this.wfHigh = new Tone.Filter(2800, 'highpass').connect(this.ch.waterfall);
      new Tone.Noise('white').connect(this.wfHigh).start().volume.value = -24;

      // 7. 楓紅山林古鐘共鳴
      this.bellSynth = new Tone.FMSynth({
        harmonicity: 2.756, modulationIndex: 6.2,
        envelope: { attack: 0.008, decay: 2.8, sustain: 0.08, release: 3.4 },
        modulationEnvelope: { attack: 0.005, decay: 1.2, sustain: 0.02, release: 1.8 }
      }).connect(this.ch.bell);
      this.bellSynth.volume.value = -7;

      // 8. 啄木鳥敲木
      this.woodF = new Tone.Filter(1250, 'bandpass').connect(this.ch.woodpecker);
      this.woodF.Q.value = 5.0;
      this.woodSynth = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.002, decay: 0.028, sustain: 0, release: 0.015 }
      }).connect(this.woodF);
      this.woodSynth.volume.value = -4;

      // 9. 茶亭竹風鈴
      this.chimeSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.012, decay: 0.65, sustain: 0.04, release: 0.85 }
      }).connect(this.ch.chime);
      this.chimeSynth.volume.value = -11;

      // 10. 驚鹿敲石
      this.shishiF = new Tone.Filter(760, 'bandpass').connect(this.ch.shishi);
      this.shishiF.Q.value = 6.5;
      this.shishiSynth = new Tone.MembraneSynth({
        pitchDecay: 0.025, octaves: 1.4,
        envelope: { attack: 0.003, decay: 0.16, sustain: 0, release: 0.1 }
      }).connect(this.shishiF);
      this.shishiSynth.volume.value = -3;

      // 11. NEW 雪松寒風與冰晶風鈴
      this.alpineWindF = new Tone.Filter(720, 'bandpass').connect(this.ch.alpine);
      this.alpineWindF.Q.value = 3.6;
      new Tone.LFO(0.18, 420, 1380).connect(this.alpineWindF.frequency).start();
      new Tone.Noise('white').connect(this.alpineWindF).start().volume.value = -21;
      this.iceChimeSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.008, decay: 1.1, sustain: 0.06, release: 1.4 }
      }).connect(this.ch.alpine);
      this.iceChimeSynth.volume.value = -10;

      // 12. 營火木柴劈啪
      this.fireLow = new Tone.Filter(210, 'lowpass').connect(this.ch.campfire);
      new Tone.Noise('brown').connect(this.fireLow).start().volume.value = -17;
      this.fireCrackF = new Tone.Filter(3200, 'bandpass').connect(this.ch.campfire);
      this.fireCrack = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.018, sustain: 0, release: 0.01 }
      }).connect(this.fireCrackF);
      this.fireCrack.volume.value = -9;

      // 13. NEW 螢光菇谷空靈水滴與孢子共鳴
      this.mushSynth = new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.01, decay: 0.24, sustain: 0.02, release: 0.5 }
      }).connect(this.ch.mushroom);
      this.mushSynth.volume.value = -9;

      // 14. 高空大冠鷲長嘯
      this.eagleSynth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.12, decay: 0.55, sustain: 0.25, release: 0.6 }
      }).connect(this.ch.eagle);
      this.eagleSynth.volume.value = -9;

      // 15. 盛夏蟬鳴
      this.cicadaF = new Tone.Filter(5200, 'bandpass').connect(this.ch.cicada);
      this.cicadaF.Q.value = 4.2;
      const cTrem = new Tone.Tremolo(15, 0.65).connect(this.cicadaF).start();
      new Tone.Noise('white').connect(cTrem).start().volume.value = -24;

      // 16. 地熱溫泉冒泡與蒸氣
      this.hsSteamF = new Tone.Filter(1850, 'bandpass').connect(this.ch.hotspring);
      this.hsSteamF.Q.value = 1.2;
      new Tone.Noise('pink').connect(this.hsSteamF).start().volume.value = -18;
      this.bubbleSynth = new Tone.MembraneSynth({
        pitchDecay: 0.04, octaves: 1.6,
        envelope: { attack: 0.005, decay: 0.11, sustain: 0, release: 0.08 }
      }).connect(this.ch.hotspring);
      this.bubbleSynth.volume.value = -10;

      // 17. NEW 陽光花田牧鈴與花間鳴禽
      this.cowbellSynth = new Tone.FMSynth({
        harmonicity: 1.48, modulationIndex: 4.0,
        envelope: { attack: 0.005, decay: 0.55, sustain: 0.02, release: 0.5 }
      }).connect(this.ch.meadow);
      this.cowbellSynth.volume.value = -12;

      // 18. 濕地蛙鳴合唱
      this.frogF = new Tone.Filter(640, 'bandpass').connect(this.ch.frog);
      this.frogF.Q.value = 3.8;
      this.frogSynth = new Tone.Synth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.02, decay: 0.13, sustain: 0.04, release: 0.09 }
      }).connect(this.frogF);
      this.frogSynth.volume.value = -13;

      // 19. 夜間蟋蟀
      this.cricketSynth = new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.005, decay: 0.038, sustain: 0, release: 0.025 }
      }).connect(this.ch.cricket);
      this.cricketSynth.volume.value = -15;

      // 20. NEW 靜湖拍岸水波與遠方燈塔霧號低鳴
      this.lakeWaveF = new Tone.Filter(380, 'lowpass').connect(this.ch.lake);
      new Tone.LFO(0.22, 180, 620).connect(this.lakeWaveF.frequency).start();
      new Tone.Noise('pink').connect(this.lakeWaveF).start().volume.value = -15;
      this.hornSynth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.55, decay: 0.8, sustain: 0.65, release: 1.4 }
      }).connect(this.ch.lake);
      this.hornSynth.volume.value = -13;

      // 21. 山谷林風與松濤
      this.windF = new Tone.Filter(460, 'bandpass').connect(this.ch.wind);
      this.windF.Q.value = 1.8;
      new Tone.LFO(0.12, 240, 880).connect(this.windF.frequency).start();
      new Tone.Noise('pink').connect(this.windF).start().volume.value = -18;

      // 22. 細雨雷鳴 + 星夜領角鴞
      this.rainF = new Tone.Filter(2300, 'highpass').connect(this.ch.rain_owl);
      this.rainNoise = new Tone.Noise('white').connect(this.rainF).start();
      this.rainNoise.volume.value = -60;

      this.thunderF = new Tone.Filter(125, 'lowpass').connect(this.ch.rain_owl);
      this.thunderSynth = new Tone.NoiseSynth({
        noise: { type: 'brown' },
        envelope: { attack: 0.35, decay: 1.7, sustain: 0.15, release: 2.0 }
      }).connect(this.thunderF);
      this.thunderSynth.volume.value = -4;

      this.owlSynth = new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.09, decay: 0.28, sustain: 0.35, release: 0.45 }
      }).connect(this.ch.rain_owl);
      this.owlSynth.volume.value = -8;

      this.ready = true;
      this.startSchedulers();
    } catch (err) {
      console.error('Tone.js 啟動錯誤:', err);
    }
  }

  playFootstep() {
    if (!this.ready || state.muted) return;
    // 在跟隨或第一人稱模式下步聲更清晰，自由視角則依距離衰減
    const d = camera.position.distanceTo(walkerGroup.position);
    const atten = state.walker.followMode !== 'free' ? 0.65 : Math.max(0.05, Math.min(0.6, 18 / (d + 10)));
    if (atten < 0.08) return;
    try {
      this.stepF.frequency.value = 620 + Math.random() * 340;
      this.stepSynth.volume.value = -24 + atten * 12;
      this.stepSynth.triggerAttackRelease(0.055, Tone.now());
    } catch (e) {}
  }

  trigger(id) {
    if (!this.ready) return;
    const now = Tone.now();
    state.activity[id] = 1.0;
    try {
      switch (id) {
        case 'birds': {
          const seq = [[2100, 2650, 2350, 2900], [1850, 2400, 2050], [2600, 3200, 2800]][Math.floor(Math.random()*3)];
          seq.forEach((f, i) => this.birdSynth.triggerAttackRelease(f, 0.085, now + i * 0.11));
          break;
        }
        case 'eagle': {
          this.eagleSynth.triggerAttackRelease(2200, 0.55, now);
          this.eagleSynth.frequency.exponentialRampToValueAtTime(1450, now + 0.55);
          break;
        }
        case 'woodpecker': {
          for (let i = 0; i < 6; i++) this.woodSynth.triggerAttackRelease(0.02, now + i * 0.068);
          break;
        }
        case 'chime': {
          const notes = ['C5','D5','E5','G5','A5','C6'];
          this.chimeSynth.triggerAttackRelease(notes[Math.floor(Math.random()*notes.length)], '2n', now);
          this.chimeSynth.triggerAttackRelease(notes[Math.floor(Math.random()*notes.length)], '2n', now + 0.26);
          break;
        }
        case 'shishi': {
          this.shishiSynth.triggerAttackRelease(285, 0.12, now);
          break;
        }
        case 'bell': {
          this.bellSynth.triggerAttackRelease(220, 2.8, now);
          state.bellSwing = 1.0;
          break;
        }
        case 'alpine': {
          const iceNotes = ['E6','B5','F#6','A6','D6'];
          this.iceChimeSynth.triggerAttackRelease(iceNotes[Math.floor(Math.random()*iceNotes.length)], '4n', now);
          this.iceChimeSynth.triggerAttackRelease(iceNotes[Math.floor(Math.random()*iceNotes.length)], '4n', now + 0.34);
          break;
        }
        case 'mushroom': {
          const base = 520 + Math.random()*380;
          this.mushSynth.triggerAttackRelease(base, 0.12, now);
          this.mushSynth.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.14);
          this.mushSynth.triggerAttackRelease(base * 1.25, 0.12, now + 0.32);
          break;
        }
        case 'meadow': {
          const bellF = [560, 620, 490][Math.floor(Math.random()*3)];
          this.cowbellSynth.triggerAttackRelease(bellF, 0.25, now);
          this.cowbellSynth.triggerAttackRelease(bellF * 1.12, 0.22, now + 0.38);
          break;
        }
        case 'lake': {
          this.hornSynth.triggerAttackRelease('F2', 1.6, now);
          break;
        }
        case 'hotspring': {
          for (let i = 0; i < 3; i++) {
            this.bubbleSynth.triggerAttackRelease(135 + Math.random()*95, 0.08, now + i * 0.14);
          }
          break;
        }
        case 'frog': {
          this.frogSynth.triggerAttackRelease(185, 0.12, now);
          this.frogSynth.frequency.exponentialRampToValueAtTime(340, now + 0.11);
          this.frogSynth.triggerAttackRelease(175, 0.12, now + 0.24);
          this.frogSynth.frequency.exponentialRampToValueAtTime(325, now + 0.35);
          break;
        }
        case 'cricket': {
          for (let i = 0; i < 4; i++) this.cricketSynth.triggerAttackRelease(4300 + (i%2)*140, 0.032, now + i * 0.068);
          break;
        }
        case 'windmill': {
          this.beeSynth.triggerAttackRelease(215 + Math.random()*35, 0.45, now);
          break;
        }
        case 'monolith': {
          const chords = [['D3','A3','E4','A4'], ['C3','G3','D4','G4'], ['F3','C4','G4']];
          this.monoSynth.triggerAttackRelease(chords[Math.floor(Math.random()*chords.length)], '1n', now);
          break;
        }
        case 'campfire': {
          this.fireCrack.triggerAttackRelease(0.015, now);
          this.fireCrack.triggerAttackRelease(0.012, now + 0.09);
          break;
        }
        case 'rain_owl': {
          if (state.weather === 'rain') {
            this.thunderSynth.triggerAttackRelease(1.5, now);
            state.lightning = 1.0;
          } else {
            this.owlSynth.triggerAttackRelease(340, 0.28, now);
            this.owlSynth.triggerAttackRelease(280, 0.45, now + 0.42);
          }
          break;
        }
      }
    } catch (e) {}
  }

  startSchedulers() {
    const sched = (id, min, max) => {
      const run = () => {
        const m = WEATHER_CFG[state.weather].mult[id] ?? 1;
        if (this.ready && !state.muted && m * state.vols[id] > 0.08) this.trigger(id);
        this.timers.push(setTimeout(run, min + Math.random() * (max - min)));
      };
      this.timers.push(setTimeout(run, 900 + Math.random() * min));
    };
    sched('birds', 2500, 5200);
    sched('eagle', 6500, 12500);
    sched('woodpecker', 5000, 9800);
    sched('chime', 3400, 7200);
    sched('bell', 7800, 14000);
    sched('alpine', 3200, 6800);
    sched('mushroom', 2400, 5200);
    sched('meadow', 3600, 7500);
    sched('lake', 7500, 14500);
    sched('hotspring', 1500, 3200);
    sched('frog', 2600, 5400);
    sched('cricket', 1800, 3500);
    sched('windmill', 2400, 4800);
    sched('monolith', 5800, 10500);
    sched('campfire', 1200, 2800);
    sched('rain_owl', 5500, 11000);
  }

  updateSpatial(listenerPos) {
    if (!this.ready) return;
    const mults = WEATHER_CFG[state.weather].mult;
    this.master.gain.rampTo(state.muted ? 0 : state.masterVol, 0.08);
    this.rainNoise.volume.rampTo(state.weather === 'rain' ? -18 : -60, 0.4);

    const continuous = new Set(['stream','waterfall','waterwheel','wind','cicada','campfire','hotspring','windmill','alpine','lake']);
    SOUND_DEFS.forEach(s => {
      const dist = listenerPos.distanceTo(s.pos);
      const atten = s.global ? 1.0 : Math.max(0.04, Math.min(1.0, 1.0 / (1.0 + Math.pow(dist / 68, 1.55))));
      const gain = (state.vols[s.id] || 0) * (mults[s.id] ?? 1) * atten;
      this.ch[s.id].gain.rampTo(gain, 0.12);
      state.spatialLevels[s.id] = gain;
      if (continuous.has(s.id) && gain > 0.08) {
        state.activity[s.id] = Math.max(state.activity[s.id], gain * 0.8);
      }
    });
  }
}
const audio = new SoundscapeEngine();

/* =========================================================================
 * 3. Three.js 場景、燈光與 680×680 超廣闊連續地形高度場
 * ========================================================================= */
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(WEATHER_CFG.morning.sky);
scene.fog = new THREE.FogExp2(WEATHER_CFG.morning.fog, WEATHER_CFG.morning.fogDensity);

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.4, 1450);
camera.position.copy(ZONES.panorama.camPos);

// 高 DPR 螢幕本身已夠銳利，關閉 MSAA 可大幅節省行動 GPU 填充率
const renderer = new THREE.WebGLRenderer({
  antialias: window.devicePixelRatio < 1.5,
  powerPreference: 'high-performance',
  stencil: false
});
let currentDpr = Math.min(window.devicePixelRatio, QUALITY.maxDpr);
renderer.setPixelRatio(currentDpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW_END ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // 改由主迴圈依效能分級節流更新陰影
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(ZONES.panorama.target);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.485;
controls.minDistance = 4;
controls.maxDistance = 460;
controls.update();

// 燈光系統
const hemiLight = new THREE.HemisphereLight(0xdff5ff, 0x2a452c, 0.82);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffd29e, 1.6);
sunLight.position.copy(WEATHER_CFG.morning.sunPos);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(QUALITY.shadowSize, QUALITY.shadowSize);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 720;
const sd = 295;
sunLight.shadow.camera.left = -sd; sunLight.shadow.camera.right = sd;
sunLight.shadow.camera.top = sd; sunLight.shadow.camera.bottom = -sd;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const campfireLight = new THREE.PointLight(0xff7b29, 2.4, 48);
scene.add(campfireLight);
const monolithLight = new THREE.PointLight(0x818cf8, 2.4, 42);
scene.add(monolithLight);
const mushroomLight = new THREE.PointLight(0xe879f9, 2.6, 52);
scene.add(mushroomLight);
const beaconSpot = new THREE.PointLight(0xfef08a, 3.2, 75);
scene.add(beaconSpot);
const lightningLight = new THREE.DirectionalLight(0xdbeafe, 0);
lightningLight.position.set(45, 160, -45);
scene.add(lightningLight);

// 680×680 連續山林高度場（14 大特色地形與外圍壯麗雪嶺環山）
function getTerrainHeight(x, z) {
  let h = Math.sin(x * 0.014) * Math.cos(z * 0.014) * 6.2 + Math.sin(x * 0.036 + z * 0.032) * 1.6;

  // 外圍壯闊群山環抱 (r > 265)
  const radial = Math.hypot(x, z);
  if (radial > 265) {
    const rim = (radial - 265) / 62;
    h += rim * rim * 34.0;
  }

  // 區 1 迎賓溪谷河道凹槽 (0, 205)
  const streamX = Math.sin(z * 0.04) * 6.0;
  if (z > 155 && z < 265) {
    const ds = Math.abs(x - streamX);
    if (ds < 9.5) { const t = 1 - ds / 9.5; h -= t * t * 4.4; }
  }
  // 區 2 櫻花風車坡 (-94, 193) 向陽緩丘
  const dSakura = Math.hypot(x + 94, z - 193);
  if (dSakura < 28) h = THREE.MathUtils.lerp(h, 6.4, 1 - dSakura / 28);

  // 區 3 迷霧石林 (-167, 135) 高台草坪
  const dMono = Math.hypot(x + 167, z - 135);
  if (dMono < 25) h = THREE.MathUtils.lerp(h, 5.8, 1 - dMono / 25);

  // 區 4 飛瀑深潭 (-212, 46) 與高聳峭壁 (-236, 38)
  const dPool = Math.hypot(x + 212, z - 46);
  if (dPool < 21) { const t = 1 - dPool / 21; h -= t * t * 4.8; }
  const dCliff = Math.hypot(x + 236, z - 38);
  if (dCliff < 30) { const t = 1 - dCliff / 30; h += t * t * 32.0; }

  // 區 5 楓紅鐘谷 (-210, -48)
  const dMaple = Math.hypot(x + 210, z + 48);
  if (dMaple < 25) h = THREE.MathUtils.lerp(h, 5.4, 1 - dMaple / 25);

  // 區 6 靜謐竹林 (-167, -135)
  const dBamboo = Math.hypot(x + 167, z + 135);
  if (dBamboo < 22) h = THREE.MathUtils.lerp(h, 2.6, 1 - dBamboo / 22);

  // 區 7 NEW 雪松冰谷 (-94, -193) 高海拔霜雪台地
  const dAlpine = Math.hypot(x + 94, z + 193);
  if (dAlpine < 32) { const t = 1 - dAlpine / 32; h = THREE.MathUtils.lerp(h, 11.2, t); }

  // 區 8 營火木屋草坪 (0, -215)
  const dCamp = Math.hypot(x, z + 215);
  if (dCamp < 24) h = THREE.MathUtils.lerp(h, 2.4, 1 - dCamp / 24);

  // 區 9 NEW 螢光菇谷 (94, -193) 幽靜凹谷
  const dMush = Math.hypot(x - 94, z + 193);
  if (dMush < 26) h = THREE.MathUtils.lerp(h, 1.4, 1 - dMush / 26);

  // 區 10 古木樹冠觀測 (167, -135)
  const dCanopy = Math.hypot(x - 167, z + 135);
  if (dCanopy < 24) h = THREE.MathUtils.lerp(h, 4.8, 1 - dCanopy / 24);

  // 區 11 地熱溫泉谷 (210, -48)
  const dHot = Math.hypot(x - 210, z + 48);
  if (dHot < 16) { const t = 1 - dHot / 16; h = THREE.MathUtils.lerp(h, -1.7, t * t); }
  else if (dHot < 30) { const t = 1 - (dHot - 16) / 14; h += t * 3.8; }

  // 區 12 NEW 陽光花田 (210, 48) 開闊向陽坡
  const dMeadow = Math.hypot(x - 210, z - 48);
  if (dMeadow < 30) h = THREE.MathUtils.lerp(h, 3.6, 1 - dMeadow / 30);

  // 區 13 鏡面蓮池 (167, 135)
  const dLotus = Math.hypot(x - 167, z - 135);
  if (dLotus < 26) { const t = 1 - dLotus / 26; h -= t * t * 4.5; }

  // 區 14 NEW 靜湖燈塔 (94, 193) 廣闊碧綠森林湖盆
  const dLake = Math.hypot(x - 94, z - 193);
  if (dLake < 36) { const t = 1 - dLake / 36; h -= t * t * 5.2; }

  // 中央森林之心秘境平地 (0, 0)
  const dCenter = Math.hypot(x, z);
  if (dCenter < 24) h = THREE.MathUtils.lerp(h, 4.2, 1 - dCenter / 24);

  return h;
}

const terrainGeo = new THREE.PlaneGeometry(680, 680, QUALITY.terrainSeg, QUALITY.terrainSeg);
terrainGeo.rotateX(-Math.PI / 2);
const tPos = terrainGeo.attributes.position;
const tCols = [];
const cGrass = new THREE.Color(0x2d5e35), cMoss = new THREE.Color(0x3c7038), cRock = new THREE.Color(0x5b6360);
const cBed = new THREE.Color(0x4a4337), cAutumn = new THREE.Color(0x7c4a26), cSpring = new THREE.Color(0x4b8744);
const cSulfur = new THREE.Color(0x7d7a64), cSnow = new THREE.Color(0xdbeafe), cMush = new THREE.Color(0x2e2a4a);
const cMeadow = new THREE.Color(0x65a30d), cTmp = new THREE.Color();

for (let i = 0; i < tPos.count; i++) {
  const x = tPos.getX(i), z = tPos.getZ(i);
  const y = getTerrainHeight(x, z);
  tPos.setY(i, y);
  if (y < -0.25) cTmp.copy(cBed);
  else if (Math.hypot(x + 94, z + 193) < 36 || y > 22) cTmp.copy(cSnow);
  else if (y > 13) cTmp.copy(cRock);
  else if (Math.hypot(x + 210, z + 48) < 38) cTmp.copy(cAutumn);
  else if (Math.hypot(x - 210, z + 48) < 32) cTmp.copy(cSulfur);
  else if (Math.hypot(x - 94, z + 193) < 32) cTmp.copy(cMush);
  else if (Math.hypot(x - 210, z - 48) < 38) cTmp.copy(cMeadow);
  else if (Math.hypot(x + 94, z - 193) < 36) cTmp.copy(cSpring);
  else cTmp.copy(cGrass).lerp(cMoss, (Math.sin(x * 0.08) * Math.cos(z * 0.08) + 1) * 0.5);
  tCols.push(cTmp.r, cTmp.g, cTmp.b);
}
terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCols, 3));
terrainGeo.computeVertexNormals();
const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
terrain.receiveShadow = true;
scene.add(terrain);

// 廣闊清澈水面 (覆蓋溪谷、深潭、蓮池、溫泉與靜湖)
const waterMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(680, 680, 24, 24).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x1e849e, roughness: 0.14, metalness: 0.28, transparent: true, opacity: 0.78 })
);
waterMesh.position.y = -0.58;
waterMesh.receiveShadow = true;
scene.add(waterMesh);

// 串聯全部 14 大場景的超大環山森林步道 (供旅人阿森沿路行走與自動播放)
const loopPts = [
  new THREE.Vector3(0, 0, 205),       // 1 迎賓溪谷
  new THREE.Vector3(-46, 0, 204),
  new THREE.Vector3(-88, 0, 182),     // 2 櫻花風車
  new THREE.Vector3(-128, 0, 162),
  new THREE.Vector3(-156, 0, 128),    // 3 迷霧石林
  new THREE.Vector3(-184, 0, 90),
  new THREE.Vector3(-196, 0, 50),     // 4 飛瀑吊橋
  new THREE.Vector3(-206, 0, 2),
  new THREE.Vector3(-198, 0, -48),    // 5 楓紅鐘谷
  new THREE.Vector3(-186, 0, -94),
  new THREE.Vector3(-158, 0, -126),   // 6 靜謐竹林
  new THREE.Vector3(-128, 0, -162),
  new THREE.Vector3(-88, 0, -182),    // 7 雪松冰谷
  new THREE.Vector3(-44, 0, -204),
  new THREE.Vector3(0, 0, -204),      // 8 營火木屋
  new THREE.Vector3(46, 0, -200),
  new THREE.Vector3(88, 0, -182),     // 9 螢光菇谷
  new THREE.Vector3(128, 0, -160),
  new THREE.Vector3(156, 0, -124),    // 10 樹冠觀測
  new THREE.Vector3(184, 0, -86),
  new THREE.Vector3(196, 0, -44),     // 11 地熱溫泉
  new THREE.Vector3(204, 0, 4),
  new THREE.Vector3(196, 0, 48),      // 12 陽光花田
  new THREE.Vector3(182, 0, 92),
  new THREE.Vector3(152, 0, 134),     // 13 鏡面蓮池
  new THREE.Vector3(122, 0, 162),
  new THREE.Vector3(74, 0, 174),      // 14 靜湖燈塔岸邊步道
  new THREE.Vector3(38, 0, 198)
];
loopPts.forEach(p => { p.y = Math.max(0.22, getTerrainHeight(p.x, p.z) + 0.14); });
const trailCurve = new THREE.CatmullRomCurve3(loopPts, true);

/* -------------------------------------------------------------------------
 * 效能最佳化：共用幾何體快取 + InstancedMesh 批次合併
 * 原版每棵樹、每塊踏石都是獨立 Mesh（約 2,000+ 次 draw call），
 * 改為「同幾何 × 同材質」合併成單一 InstancedMesh，draw call 降至數十次。
 * ------------------------------------------------------------------------- */
const GEO_CACHE = new Map();
function sharedGeo(key, factory) {
  let g = GEO_CACHE.get(key);
  if (!g) { g = factory(); GEO_CACHE.set(key, g); }
  return g;
}
const instanceBatches = new Map();
/**
 * 登記一個實例，最後由 flushInstances() 一次建立 InstancedMesh
 * @param {THREE.BufferGeometry} g 共用幾何
 * @param {THREE.Material} mat 共用材質
 * @param {{x:number,y:number,z:number,s?:number,sx?:number,sy?:number,sz?:number,rx?:number,ry?:number,rz?:number,cast?:boolean,receive?:boolean}} o
 */
function addInstance(g, mat, o) {
  const key = g.uuid + '|' + mat.uuid;
  let b = instanceBatches.get(key);
  if (!b) { b = { g, mat, list: [], cast: o.cast !== false, receive: !!o.receive }; instanceBatches.set(key, b); }
  const s = o.s ?? 1;
  _e.set(o.rx || 0, o.ry || 0, o.rz || 0);
  _q.setFromEuler(_e);
  _v1.set(o.x, o.y, o.z);
  _s.set(o.sx ?? s, o.sy ?? s, o.sz ?? s);
  b.list.push(new THREE.Matrix4().compose(_v1, _q, _s));
}
function flushInstances() {
  instanceBatches.forEach(b => {
    const im = new THREE.InstancedMesh(b.g, b.mat, b.list.length);
    b.list.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = b.cast; im.receiveShadow = b.receive;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false; im.updateMatrix();
    scene.add(im);
  });
  instanceBatches.clear();
}

const stepStoneMat = new THREE.MeshStandardMaterial({ color: 0xbcb09b, roughness: 0.9 });
const stepStoneGeo = new THREE.CylinderGeometry(1.25, 1.38, 0.16, 7);
for (let i = 0; i < 420; i++) {
  const t = i / 420;
  const pt = trailCurve.getPointAt(t);
  const tan = trailCurve.getTangentAt(t);
  addInstance(stepStoneGeo, stepStoneMat, {
    x: pt.x, y: Math.max(-0.12, getTerrainHeight(pt.x, pt.z) + 0.06), z: pt.z,
    sx: 1.3, sy: 1, sz: 0.8, ry: Math.atan2(tan.x, tan.z), cast: false, receive: true
  });
}

/* =========================================================================
 * 4. 動態 3D 實體螢幕與互動註冊工具
 * ========================================================================= */
const dynamicScreens = [];
function createScreen3D(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 320;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, emissive: 0x10b981, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.25 })
  );
  dynamicScreens.push({ c, ctx, tex, drawFn, mesh });
  return mesh;
}

const interactiveMeshes = [];
const floatingLabels = [];
const guideCharsList = [];
const guideObjsList = [];

function registerInteractive(obj, meta, isChar = false) {
  obj.traverse(ch => { if (ch.isMesh) ch.userData.meta = meta; });
  interactiveMeshes.push(obj);
  if (isChar) guideCharsList.push(meta); else guideObjsList.push(meta);

  if (meta.labelText && meta.labelOffset) {
    const el = document.createElement('div');
    el.className = 'floating-label';
    el.textContent = meta.labelText;
    el.addEventListener('click', (e) => { e.stopPropagation(); openInteraction(meta); });
    document.getElementById('labels-layer').appendChild(el);
    floatingLabels.push({ obj, offset: meta.labelOffset, el });
  }
}

const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5334, roughness: 0.84 });
const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b311d, roughness: 0.88 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0x364a3b, roughness: 0.78 });
const redRoofMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.68 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.35 });

/* =========================================================================
 * 5. 建構 14 大特色生態場景 + 中央森林之心
 * ========================================================================= */

// --- 【區 1：迎賓溪谷與水車古道】(0, 205) ---
const archGroup = new THREE.Group();
[-3.8, 3.8].forEach(x => {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 6.4, 8), darkWoodMat);
  p.position.set(x, 3.2, 0); p.castShadow = true; archGroup.add(p);
});
const beam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.78, 0.55), woodMat);
beam.position.set(0, 6.0, 0); beam.castShadow = true; archGroup.add(beam);
archGroup.position.set(0, getTerrainHeight(0, 217), 217);
scene.add(archGroup);

// 太陽能導覽亭 + 3D 實體螢幕 1
const kiosk1 = new THREE.Group();
[-1.6, 1.6].forEach(x => {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.2, 8), darkWoodMat);
  p.position.set(x, 1.6, 0); kiosk1.add(p);
});
const kRoof = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.18, 1.6), roofMat);
kRoof.position.set(0, 3.3, 0); kRoof.rotation.x = 0.2; kiosk1.add(kRoof);
const scr1 = createScreen3D(2.8, 1.65, (ctx, w, h) => {
  ctx.fillStyle = '#061a14'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#34d399'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#a7f3d0'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('🌲 680×680 森林保護區・迎賓導覽', 22, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '20px sans-serif';
  ctx.fillText(`天候時段：${WEATHER_CFG[state.weather].label}`, 22, 94);
  ctx.fillText(`環境音量：${state.db.toFixed(1)} dB(A)  所在：${state.currentZone}`, 22, 134);
  ctx.fillText(`旅人阿森：${state.walker.autoPlay ? '自動漫步中' : '步道駐足中'} (${Math.round(state.walker.t*100)}%)`, 22, 178);
  ctx.fillText('14 大生態區 × 22 種空間自然聲景', 22, 222);
  ctx.fillStyle = '#fbbf24'; ctx.fillText('● 支援自動播放 / 手動行走 / 三重視角', 22, 272);
});
scr1.position.set(0, 1.9, 0.1); kiosk1.add(scr1);
kiosk1.position.set(-8, getTerrainHeight(-8, 211), 211);
kiosk1.rotation.y = 0.35;
scene.add(kiosk1);

// 拱形原木小橋
const bridge1 = new THREE.Group();
for (let i = -5; i <= 5; i++) {
  const pl = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 3.0), woodMat);
  const ay = Math.cos((i/5)*Math.PI*0.48)*1.3;
  pl.position.set(i*0.88, ay, 0); pl.castShadow = true; bridge1.add(pl);
}
bridge1.position.set(0, 0.2, 205);
scene.add(bridge1);

// 轉動的木造水車磨坊
const waterWheel = new THREE.Group();
waterWheel.add(new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.13, 8, 24), darkWoodMat));
for (let i = 0; i < 8; i++) {
  const a = (i/8)*Math.PI*2;
  const sp = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.14, 0.14), woodMat);
  sp.rotation.z = a; waterWheel.add(sp);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.9), woodMat);
  pad.position.set(Math.cos(a)*2.2, Math.sin(a)*2.2, 0); pad.rotation.z = a + Math.PI/2; waterWheel.add(pad);
}
waterWheel.position.set(6, 1.3, 201);
scene.add(waterWheel);
registerInteractive(waterWheel, {
  id: 'waterwheel', icon: '⚙️', title: '木造水車磨坊', role: '動態水力設施',
  text: '清澈溪流推動大型木造水車規律運轉，發出溫潤的水花拍擊與木軸節奏聲。',
  soundId: 'waterwheel', camPos: new THREE.Vector3(13, 4.5, 208), camTarget: new THREE.Vector3(6, 1.5, 201)
});

// 飛翔的台灣藍鵲
const blueMagpie = new THREE.Group();
const magMat = new THREE.MeshStandardMaterial({ color: 0x2563eb });
const magBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.4, 4, 8), magMat);
magBody.rotation.x = Math.PI / 2;
blueMagpie.add(magBody);
const magTail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 1.2), magMat); magTail.position.z = -0.8; blueMagpie.add(magTail);
const magWL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.32), magMat); magWL.position.x = -0.5;
const magWR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.32), magMat); magWR.position.x = 0.5;
blueMagpie.add(magWL, magWR);
scene.add(blueMagpie);
registerInteractive(blueMagpie, {
  id: 'birds', icon: '🐦', title: '台灣藍鵲', role: '林間特有鳥類',
  text: '擁有亮麗寶藍色羽翼與修長尾羽的台灣藍鵲，常成群在迎賓溪谷樹梢間滑翔並發出清脆鳴叫。',
  soundId: 'birds', camPos: new THREE.Vector3(8, 13, 218), camTarget: new THREE.Vector3(0, 11, 202)
});

// --- 【區 2：🌸 櫻花風車坡】(-94, 193) ---
const sakuraY = getTerrainHeight(-94, 193);
const windmillGroup = new THREE.Group();
const wmTower = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.8, 10.5, 10), new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.78 }));
wmTower.position.y = 5.25; wmTower.castShadow = true; windmillGroup.add(wmTower);
const wmCap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.6, 10), redRoofMat);
wmCap.position.y = 11.6; wmCap.castShadow = true; windmillGroup.add(wmCap);
const windmillBlades = new THREE.Group();
windmillBlades.position.set(0, 9.6, 2.0);
const bladeMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 });
for (let i = 0; i < 4; i++) {
  const arm = new THREE.Group(); arm.rotation.z = (i/4)*Math.PI*2;
  const spar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.4, 0.14), darkWoodMat); spar.position.y = 2.7; arm.add(spar);
  const sail = new THREE.Mesh(new THREE.BoxGeometry(1.05, 4.1, 0.06), bladeMat); sail.position.set(0.58, 3.1, 0.02); sail.castShadow = true; arm.add(sail);
  windmillBlades.add(arm);
}
windmillGroup.add(windmillBlades);
windmillGroup.position.set(-94, sakuraY, 193);
windmillGroup.rotation.y = 0.45;
scene.add(windmillGroup);
registerInteractive(windmillGroup, {
  id: 'windmill', icon: '🌸', title: '櫻花坡木造風車', role: '動態風力設施',
  text: '屹立於粉櫻花海山坡上的四葉木造風車，隨山風運轉發出低沉呼嘯與四周採蜜群蜂的嗡鳴聲。',
  soundId: 'windmill', camPos: new THREE.Vector3(-76, sakuraY + 9, 210), camTarget: new THREE.Vector3(-94, sakuraY + 7, 193)
});

const sakuraMats = [
  new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.78 }),
  new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.78 })
];
for (let i = 0; i < 32; i++) {
  const a = Math.random()*Math.PI*2, r = 8 + Math.random()*26;
  const sx = -94 + Math.cos(a)*r, sz = 193 + Math.sin(a)*r;
  const sy = getTerrainHeight(sx, sz) - 0.1, s = 0.8 + Math.random()*0.85;
  addInstance(sharedGeo('sakuraTrunk', () => new THREE.CylinderGeometry(0.16, 0.28, 3.2, 6)), darkWoodMat, { x: sx, y: sy + 1.6*s, z: sz, s });
  addInstance(sharedGeo('sakuraCrown', () => new THREE.DodecahedronGeometry(2.3, 0)), sakuraMats[i % 2], { x: sx, y: sy + 4.2*s, z: sz, s });
}
const petalCount = 120;
const petalGeo = new THREE.BufferGeometry();
const petalPos = new Float32Array(petalCount * 3);
for (let i = 0; i < petalCount; i++) {
  petalPos[i*3] = -94 + (Math.random()-0.5)*54;
  petalPos[i*3+1] = sakuraY + 1 + Math.random()*12;
  petalPos[i*3+2] = 193 + (Math.random()-0.5)*54;
}
petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
const sakuraPetals = new THREE.Points(petalGeo, new THREE.PointsMaterial({ color: 0xf9a8d4, size: 0.52, transparent: true, opacity: 0.85 }));
scene.add(sakuraPetals);

// --- 【區 3：🗿 迷霧巨石陣】(-167, 135) ---
const monoY = getTerrainHeight(-167, 135);
const monolithGroup = new THREE.Group();
const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
for (let i = 0; i < 8; i++) {
  const a = (i/8)*Math.PI*2, sx = Math.cos(a)*10.5, sz = Math.sin(a)*10.5;
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 5.2 + (i%2)*1.4, 1.3), stoneMat);
  pillar.position.set(sx, 2.6, sz); pillar.rotation.y = -a; pillar.castShadow = true; monolithGroup.add(pillar);
  if (i % 2 === 0) {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.1, 1.5), stoneMat);
    lintel.position.set(sx*0.95, 5.8, sz*0.95); lintel.rotation.y = -a + Math.PI/2; lintel.castShadow = true; monolithGroup.add(lintel);
  }
}
const crystalMesh = new THREE.Mesh(
  new THREE.OctahedronGeometry(1.7, 0),
  new THREE.MeshStandardMaterial({ color: 0xa5b4fc, emissive: 0x6366f1, emissiveIntensity: 0.85, roughness: 0.15, metalness: 0.35 })
);
crystalMesh.position.set(0, 4.2, 0); monolithGroup.add(crystalMesh);
monolithGroup.position.set(-167, monoY, 135); scene.add(monolithGroup);
monolithLight.position.set(-167, monoY + 4.5, 135);
registerInteractive(monolithGroup, {
  id: 'monolith', icon: '🗿', title: '迷霧巨石陣・共鳴水晶', role: '遠古聲學遺址',
  text: '神秘的環狀遠古巨石遺跡，中央懸浮的聲學共鳴水晶隨氣流旋轉，激盪出空靈的泛音和弦共振。',
  soundId: 'monolith', camPos: new THREE.Vector3(-150, monoY + 8, 152), camTarget: new THREE.Vector3(-167, monoY + 4, 135)
});

// 3D 實體螢幕 6 (天文聲波)
const astroScreenGroup = new THREE.Group();
const scr6 = createScreen3D(2.7, 1.6, (ctx, w, h) => {
  ctx.fillStyle = '#0c0a24'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#818cf8'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#c7d2fe'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('🗿 迷霧巨石陣・泛音共鳴監測', 22, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '21px monospace';
  ctx.fillText(`基頻共振: 146.8 Hz (D3 泛音列)`, 22, 102);
  ctx.fillText(`磁場穩定度: 99.2%  共鳴強度: ${Math.round((state.spatialLevels.monolith||0.5)*100)}%`, 22, 154);
  ctx.fillStyle = '#a5b4fc'; ctx.fillText('● 水晶聲波陣列持續運作中', 22, 264);
});
scr6.position.y = 2.3; astroScreenGroup.add(scr6);
const asPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.3, 8), steelMat); asPost.position.y = 1.15; astroScreenGroup.add(asPost);
astroScreenGroup.position.set(-153, getTerrainHeight(-153, 123), 123); astroScreenGroup.rotation.y = 0.7; scene.add(astroScreenGroup);

// --- 【區 4：🌊 飛瀑秘境與高空吊橋】(-210, 48) ---
const wfGroup = new THREE.Group();
const wfMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.25, transparent: true, opacity: 0.78, roughness: 0.1 });
const wfMain = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.8, 28, 14), wfMat);
wfMain.position.set(-218, 13.0, 42); wfGroup.add(wfMain); scene.add(wfGroup);
registerInteractive(wfGroup, {
  id: 'waterfall', icon: '🌊', title: '飛瀑秘境大瀑布', role: '壯麗峽谷水景',
  text: '從層疊峭壁傾瀉而下的高山瀑布，激起大量水霧粒子與渾厚的低頻瀑布轟鳴聲。',
  soundId: 'waterfall', camPos: new THREE.Vector3(-188, 15, 64), camTarget: new THREE.Vector3(-218, 10, 42)
});

const mistCount = 180;
const mistGeo = new THREE.BufferGeometry();
const mistPos = new Float32Array(mistCount * 3);
for (let i = 0; i < mistCount; i++) {
  mistPos[i*3] = -218 + (Math.random()-0.5)*12; mistPos[i*3+1] = Math.random()*6.5; mistPos[i*3+2] = 42 + (Math.random()-0.5)*12;
}
mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
const mistPoints = new THREE.Points(mistGeo, new THREE.PointsMaterial({ color: 0xe0f2fe, size: 1.35, transparent: true, opacity: 0.55 }));
scene.add(mistPoints);

const suspBridge = new THREE.Group();
for (let i = -10; i <= 10; i++) {
  const pl = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 2.5), woodMat);
  pl.position.set(i*1.15, 6.2 - (i*i)*0.018, 0); pl.castShadow = true; suspBridge.add(pl);
}
[-11.5, 11.5].forEach(x => { [-1.35, 1.35].forEach(z => {
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 10.5, 8), darkWoodMat);
  tower.position.set(x, 5.2, z); suspBridge.add(tower);
}); });
suspBridge.position.set(-200, 0.6, 52); suspBridge.rotation.y = 0.55; scene.add(suspBridge);

// --- 【區 5：🍁 楓紅吊鐘谷】(-210, -48) ---
const mapleY = getTerrainHeight(-210, -48);
const bellPavilion = new THREE.Group();
const bpBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.6, 8), stoneMat); bpBase.position.y = 0.3; bellPavilion.add(bpBase);
for (let i = 0; i < 4; i++) {
  const a = (i/4)*Math.PI*2 + Math.PI/4;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.4, 8), redRoofMat);
  col.position.set(Math.cos(a)*2.6, 2.6, Math.sin(a)*2.6); col.castShadow = true; bellPavilion.add(col);
}
const bpRoof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.6, 4), redRoofMat);
bpRoof.position.y = 5.9; bpRoof.rotation.y = Math.PI/4; bpRoof.castShadow = true; bellPavilion.add(bpRoof);
const bellPivot = new THREE.Group(); bellPivot.position.set(0, 4.4, 0);
const bronzeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.88, 1.55, 14), new THREE.MeshStandardMaterial({ color: 0x3f6258, metalness: 0.7, roughness: 0.35 }));
bronzeBell.position.y = -1.1; bronzeBell.castShadow = true; bellPivot.add(bronzeBell);
bellPavilion.add(bellPivot); bellPavilion.position.set(-210, mapleY, -48); scene.add(bellPavilion);
registerInteractive(bellPavilion, {
  id: 'bell', icon: '🔔', title: '楓紅山林古鐘亭', role: '互動聲學古鐘',
  text: '矗立在秋楓丘陵上的朱紅鐘亭。點擊即可撞擊青銅古鐘，讓渾厚悠揚的泛音鐘聲迴盪整片楓紅山谷。',
  soundId: 'bell', camPos: new THREE.Vector3(-196, mapleY + 5.5, -36), camTarget: new THREE.Vector3(-210, mapleY + 3.2, -48)
});

const mapleLeafMats = [
  new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 }),
  new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.8 }),
  new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8 })
];
for (let i = 0; i < 36; i++) {
  const a = Math.random()*Math.PI*2, r = 8 + Math.random()*28;
  const mx = -210 + Math.cos(a)*r, mz = -48 + Math.sin(a)*r, my = getTerrainHeight(mx, mz) - 0.1, s = 0.85 + Math.random()*0.9;
  addInstance(sharedGeo('mapleTrunk', () => new THREE.CylinderGeometry(0.18, 0.32, 3.6, 6)), darkWoodMat, { x: mx, y: my + 1.8*s, z: mz, s });
  addInstance(sharedGeo('mapleCrown', () => new THREE.DodecahedronGeometry(2.5, 0)), mapleLeafMats[i % 3], { x: mx, y: my + 4.6*s, z: mz, s });
}
const leafCount = 130;
const leafGeo = new THREE.BufferGeometry();
const leafPos = new Float32Array(leafCount * 3);
for (let i = 0; i < leafCount; i++) {
  leafPos[i*3] = -210 + (Math.random()-0.5)*58; leafPos[i*3+1] = mapleY + 1 + Math.random()*12; leafPos[i*3+2] = -48 + (Math.random()-0.5)*58;
}
leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPos, 3));
const mapleLeaves = new THREE.Points(leafGeo, new THREE.PointsMaterial({ color: 0xf97316, size: 0.58, transparent: true, opacity: 0.85 }));
scene.add(mapleLeaves);

// --- 【區 6：🎋 靜謐竹林與禪意茶亭】(-167, -135) ---
const bambooMat = new THREE.MeshStandardMaterial({ color: 0x4d9e48, roughness: 0.55 });
for (let i = 0; i < 78; i++) {
  const a = Math.random()*Math.PI*2, r = 6 + Math.random()*22;
  const bx = -167 + Math.cos(a)*r, bz = -135 + Math.sin(a)*r, bh = 8.5 + Math.random()*6.5;
  addInstance(sharedGeo('bambooStalk', () => new THREE.CylinderGeometry(0.11, 0.15, 1, 6)), bambooMat,
    { x: bx, y: getTerrainHeight(bx, bz) + bh/2, z: bz, sx: 1, sy: bh, sz: 1 });
}
const teaPavilion = new THREE.Group();
const teaY = getTerrainHeight(-167, -135);
const teaBase = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 6.2), darkWoodMat); teaBase.position.y = 0.2; teaPavilion.add(teaBase);
[[-2.6,-2.6],[2.6,-2.6],[-2.6,2.6],[2.6,2.6]].forEach(([x,z]) => {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 3.6, 8), woodMat); p.position.set(x, 2.0, z); p.castShadow = true; teaPavilion.add(p);
});
const teaRoof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.4, 4), roofMat); teaRoof.position.y = 4.9; teaRoof.rotation.y = Math.PI/4; teaRoof.castShadow = true; teaPavilion.add(teaRoof);
const chimeGroup = new THREE.Group();
for (let i = 0; i < 5; i++) {
  const ang = (i/5)*Math.PI*2;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6 + i*0.12, 6), new THREE.MeshStandardMaterial({ color: 0xe6c782 }));
  tube.position.set(Math.cos(ang)*0.18, -0.4, Math.sin(ang)*0.18); chimeGroup.add(tube);
}
chimeGroup.position.set(2.4, 3.5, 2.4); teaPavilion.add(chimeGroup);
teaPavilion.position.set(-167, teaY, -135); scene.add(teaPavilion);
registerInteractive(chimeGroup, {
  id: 'chime', icon: '🎋', title: '茶亭竹風鈴', role: '聲學風鈴',
  text: '懸掛於禪意茶亭簷下的手工竹風鈴，隨微風輕擺發出清脆五聲音階木管共鳴。',
  soundId: 'chime', camPos: new THREE.Vector3(-156, teaY + 4, -126), camTarget: new THREE.Vector3(-164.6, teaY + 3.4, -132.6)
});

const shishiBase = new THREE.Group();
const shishiPivot = new THREE.Group();
const shishiTube = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), bambooMat); shishiTube.rotation.z = Math.PI / 2;
shishiPivot.add(shishiTube); shishiPivot.position.y = 0.85; shishiBase.add(shishiPivot);
const shishiStone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), stoneMat); shishiStone.position.set(-0.9, 0.25, 0); shishiBase.add(shishiStone);
const shishiY = getTerrainHeight(-162, -138); shishiBase.position.set(-162, shishiY, -138); scene.add(shishiBase);
registerInteractive(shishiBase, {
  id: 'shishi', icon: '🎍', title: '竹製驚鹿（鹿威し）', role: '動態日式水景',
  text: '清泉緩緩注入竹筒，蓄滿後傾倒並回彈敲擊石頭，發出極具禪意的清脆竹擊聲（與 Tone.js 動作精準同步）。',
  soundId: 'shishi', camPos: new THREE.Vector3(-157, shishiY + 2.6, -133), camTarget: new THREE.Vector3(-162, shishiY + 0.8, -138)
});

// --- 【區 7：❄️ 全新場景・雪松冰谷】(-94, -193) ---
const alpineY = getTerrainHeight(-94, -193);
const iceArchGroup = new THREE.Group();
const iceMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.32, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.86 });
for (let i = 0; i < 6; i++) {
  const a = (i/6)*Math.PI*2;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.1 + (i%2)*0.5, 5.5 + (i%3)*2.2, 6), iceMat);
  spire.position.set(Math.cos(a)*6.5, 2.8, Math.sin(a)*6.5); spire.castShadow = true; iceArchGroup.add(spire);
}
const centerCrystal = new THREE.Mesh(new THREE.ConeGeometry(2.0, 8.8, 7), iceMat);
centerCrystal.position.set(0, 4.4, 0); iceArchGroup.add(centerCrystal);
iceArchGroup.position.set(-94, alpineY, -193); scene.add(iceArchGroup);
registerInteractive(iceArchGroup, {
  id: 'alpine', icon: '❄️', title: '雪松冰瀑晶陣', role: '高山冰川奇景',
  text: '高海拔霜雪台地上的天然冰晶塔陣，山谷寒風穿過冰柱與冰晶風鈴，奏出剔透空靈的高頻共鳴。',
  soundId: 'alpine', camPos: new THREE.Vector3(-76, alpineY + 8, -175), camTarget: new THREE.Vector3(-94, alpineY + 4, -193)
});

// 霜雪雪松林 + 飄雪粒子
const snowPineMat = new THREE.MeshStandardMaterial({ color: 0x3b6e5c, roughness: 0.85 });
const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf0f9ff, roughness: 0.65 });
for (let i = 0; i < 28; i++) {
  const a = Math.random()*Math.PI*2, r = 9 + Math.random()*25;
  const ax = -94 + Math.cos(a)*r, az = -193 + Math.sin(a)*r, ay = getTerrainHeight(ax, az) - 0.1, s = 0.9 + Math.random()*0.9;
  addInstance(sharedGeo('snowTrunk', () => new THREE.CylinderGeometry(0.2, 0.32, 3.2, 6)), darkWoodMat, { x: ax, y: ay + 1.6*s, z: az, s, cast: false });
  addInstance(sharedGeo('snowCone1', () => new THREE.ConeGeometry(2.3, 4.2, 6)), snowPineMat, { x: ax, y: ay + 4.2*s, z: az, s });
  addInstance(sharedGeo('snowCone2', () => new THREE.ConeGeometry(1.7, 3.2, 6)), snowCapMat, { x: ax, y: ay + 6.2*s, z: az, s });
}
const snowCount = 160;
const snowGeo = new THREE.BufferGeometry();
const snowPos = new Float32Array(snowCount * 3);
for (let i = 0; i < snowCount; i++) {
  snowPos[i*3] = -94 + (Math.random()-0.5)*64; snowPos[i*3+1] = alpineY + Math.random()*18; snowPos[i*3+2] = -193 + (Math.random()-0.5)*64;
}
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowPoints = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.45, transparent: true, opacity: 0.88 }));
scene.add(snowPoints);

// 3D 實體螢幕 7 (高山雪松氣象站)
const alpineStation = new THREE.Group();
const scr7 = createScreen3D(2.7, 1.6, (ctx, w, h) => {
  ctx.fillStyle = '#081829'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('❄️ 雪松冰谷・高海拔氣象站', 22, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '21px monospace';
  ctx.fillText(`氣溫: -1.6°C   海拔: 2,480 m`, 22, 102);
  ctx.fillText(`寒風風速: ${(state.wind*1.4).toFixed(1)} m/s  降雪: 飄雪`, 22, 148);
  ctx.fillText(`冰晶風鈴強度: ${Math.round((state.spatialLevels.alpine||0.5)*100)}%`, 22, 194);
  ctx.fillStyle = '#7dd3fc'; ctx.fillText('● 高山聲學感測器正常運作', 22, 264);
});
scr7.position.y = 2.3; alpineStation.add(scr7);
const alPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.3, 8), steelMat); alPost.position.y = 1.15; alpineStation.add(alPost);
alpineStation.position.set(-82, getTerrainHeight(-82, -182), -182); alpineStation.rotation.y = 0.55; scene.add(alpineStation);

// --- 【區 8：🔥 星夜營火木屋與露營草坪】(0, -215) ---
const campY = getTerrainHeight(0, -215);
const cabin = new THREE.Group();
const cBody = new THREE.Mesh(new THREE.BoxGeometry(7.6, 4.2, 5.6), woodMat); cBody.position.y = 2.1; cBody.castShadow = true; cabin.add(cBody);
const cRoof = new THREE.Mesh(new THREE.ConeGeometry(6.1, 3.0, 4), roofMat); cRoof.position.y = 5.6; cRoof.rotation.y = Math.PI/4; cRoof.castShadow = true; cabin.add(cRoof);
const cWin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 0.14), new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xffb347, emissiveIntensity: 0.8 }));
cWin.position.set(-1.6, 2.2, 2.82); cabin.add(cWin);
const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.4, 0.8), new THREE.MeshStandardMaterial({ color: 0x57534e }));
chimney.position.set(2.0, 6.0, -0.8); cabin.add(chimney);
cabin.position.set(-7, campY, -219); scene.add(cabin);

const tent = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.6, 4), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 }));
tent.position.set(10.5, campY + 1.3, -216); tent.rotation.y = Math.PI/4; tent.castShadow = true; scene.add(tent);

const fireGroup = new THREE.Group();
for (let i = 0; i < 10; i++) {
  const a = (i/10)*Math.PI*2;
  const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), stoneMat);
  st.position.set(Math.cos(a)*1.1, 0.2, Math.sin(a)*1.1); fireGroup.add(st);
}
const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.7, 7), new THREE.MeshBasicMaterial({ color: 0xff7b29 }));
flameMesh.position.y = 0.85; fireGroup.add(flameMesh);
fireGroup.position.set(0, campY, -211); scene.add(fireGroup);
campfireLight.position.set(0, campY + 2.2, -211);
registerInteractive(fireGroup, {
  id: 'campfire', icon: '🔥', title: '星夜石圍營火', role: '動態營地設施',
  text: '燃燒著乾燥杉木柴火的石圍營火，跳躍的火光照亮周圍草坪並發出溫暖的木柴劈啪聲。',
  soundId: 'campfire', camPos: new THREE.Vector3(7, campY + 3.8, -202), camTarget: new THREE.Vector3(0, campY + 1, -211)
});

const scr4 = createScreen3D(2.6, 1.55, (ctx, w, h) => {
  ctx.fillStyle = '#140c08'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#fed7aa'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('🔥 營火木屋・夜間聲景氣象屏', 22, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '21px monospace';
  ctx.fillText(`目前時段: ${WEATHER_CFG[state.weather].label}`, 22, 102);
  ctx.fillText(`營火距離音量: ${Math.round((state.spatialLevels.campfire||0.5)*100)}%`, 22, 148);
  ctx.fillText(`環境總分貝: ${state.db.toFixed(1)} dB(A)`, 22, 194);
  ctx.fillStyle = '#fbbf24'; ctx.fillText('● 夜間領角鴞與蟋蟀監測中', 22, 264);
});
scr4.position.set(4.5, campY + 2.2, -217); scr4.rotation.y = -0.35; scene.add(scr4);

// --- 【區 9：🍄 全新場景・螢光蘑菇洞谷】(94, -193) ---
const mushY = getTerrainHeight(94, -193);
const mushGroup = new THREE.Group();
const mushStemMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
const mushCapCols = [0xe879f9, 0x38bdf8, 0xa78bfa, 0x34d399];
for (let i = 0; i < 16; i++) {
  const a = (i/16)*Math.PI*2 + Math.random()*0.3;
  const r = i === 0 ? 0 : 4.5 + Math.random()*13;
  const s = i === 0 ? 2.4 : 0.7 + Math.random()*1.2;
  const mg = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28*s, 0.42*s, 2.6*s, 8), mushStemMat);
  stem.position.y = 1.3*s; stem.castShadow = true; mg.add(stem);
  const col = mushCapCols[i % mushCapCols.length];
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(1.45*s, 14, 10, 0, Math.PI*2, 0, Math.PI*0.58),
    new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.65, roughness: 0.35 })
  );
  cap.position.y = 2.4*s; cap.castShadow = true; mg.add(cap);
  mg.position.set(Math.cos(a)*r, 0, Math.sin(a)*r);
  mushGroup.add(mg);
}
mushGroup.position.set(94, mushY, -193); scene.add(mushGroup);
mushroomLight.position.set(94, mushY + 5, -193);
registerInteractive(mushGroup, {
  id: 'mushroom', icon: '🍄', title: '螢光巨菇生態聚落', role: '奇幻發光菌林',
  text: '幽靜森林凹谷中生長著成片發光巨型蘑菇，微風拂過會飄散發光孢子，並迴盪著空靈的水滴共鳴聲。',
  soundId: 'mushroom', camPos: new THREE.Vector3(78, mushY + 7, -176), camTarget: new THREE.Vector3(94, mushY + 3, -193)
});

const sporeCount = 130;
const sporeGeo = new THREE.BufferGeometry();
const sporePos = new Float32Array(sporeCount * 3);
for (let i = 0; i < sporeCount; i++) {
  sporePos[i*3] = 94 + (Math.random()-0.5)*34; sporePos[i*3+1] = mushY + 0.8 + Math.random()*9; sporePos[i*3+2] = -193 + (Math.random()-0.5)*34;
}
sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePos, 3));
const sporePoints = new THREE.Points(sporeGeo, new THREE.PointsMaterial({ color: 0xf0abfc, size: 0.55, transparent: true, opacity: 0.88 }));
scene.add(sporePoints);

// --- 【區 10：🌳 古木樹冠觀測站與聲學雷達塔】(167, -135) ---
const canopyY = getTerrainHeight(167, -135);
const giantTree = new THREE.Group();
const gTrunk = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.2, 24, 12), new THREE.MeshStandardMaterial({ color: 0x6b3e26, roughness: 0.92 }));
gTrunk.position.y = 12; gTrunk.castShadow = true; giantTree.add(gTrunk);
const gCrown = new THREE.Mesh(new THREE.DodecahedronGeometry(10.5, 1), new THREE.MeshStandardMaterial({ color: 0x1b4d2e, roughness: 0.85 }));
gCrown.position.y = 24; gCrown.castShadow = true; giantTree.add(gCrown);
const deckRing = new THREE.Mesh(new THREE.CylinderGeometry(6.0, 6.0, 0.35, 16), woodMat); deckRing.position.y = 11.5; deckRing.castShadow = true; giantTree.add(deckRing);
giantTree.position.set(167, canopyY, -135); scene.add(giantTree);

const radarTower = new THREE.Group();
[[-1.6,-1.6],[1.6,-1.6],[-1.6,1.6],[1.6,1.6]].forEach(([x,z]) => {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 12.5, 8), steelMat); leg.position.set(x, 6.25, z); leg.castShadow = true; radarTower.add(leg);
});
const dishPivot = new THREE.Group(); dishPivot.position.set(0, 13.3, 0);
const dish = new THREE.Mesh(new THREE.SphereGeometry(1.7, 18, 12, 0, Math.PI*2, 0, Math.PI*0.42), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.45, roughness: 0.3, side: THREE.DoubleSide }));
dish.rotation.x = Math.PI * 0.55; dishPivot.add(dish); radarTower.add(dishPivot);

const anemometerHub = new THREE.Group(); anemometerHub.position.set(1.6, 13.3, 1.6);
for (let i = 0; i < 3; i++) {
  const a = (i/3)*Math.PI*2;
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
  cup.position.set(Math.cos(a)*0.75, 0, Math.sin(a)*0.75); anemometerHub.add(cup);
}
radarTower.add(anemometerHub);

const scr3 = createScreen3D(3.8, 2.2, (ctx, w, h) => {
  ctx.fillStyle = '#071422'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#7dd3fc'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('📡 樹冠聲學戰情中心 • 全區 22 頻段監測', 20, 42);
  const fft = audio.ready ? audio.fft.getValue() : null;
  for (let i = 0; i < 24; i++) {
    const v = fft ? Math.max(0.08, (fft[i]+100)/80) : 0.25;
    const bh = Math.min(130, v*125);
    ctx.fillStyle = i < 8 ? '#38bdf8' : i < 16 ? '#34d399' : '#fbbf24';
    ctx.fillRect(24 + i*19, 235 - bh, 13, bh);
  }
  ctx.fillStyle = '#e0f2fe'; ctx.font = '18px monospace';
  ctx.fillText(`雷達方位: ${Math.round(state.radarAzimuth)}°  風速: ${state.wind.toFixed(1)} m/s  音量: ${state.db.toFixed(1)} dB`, 22, 285);
});
scr3.position.set(0, 4.2, 2.0); radarTower.add(scr3);
radarTower.position.set(154, getTerrainHeight(154, -126), -126); radarTower.rotation.y = -0.5; scene.add(radarTower);

const eagleGroup = new THREE.Group();
const eagleMat = new THREE.MeshStandardMaterial({ color: 0x451a03 });
const eagleBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.7, 4, 8), eagleMat); eagleBody.rotation.x = Math.PI / 2; eagleGroup.add(eagleBody);
const eWL = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 0.55), eagleMat); eWL.position.x = -1.15;
const eWR = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 0.55), eagleMat); eWR.position.x = 1.15;
eagleGroup.add(eWL, eWR); scene.add(eagleGroup);
registerInteractive(eagleGroup, {
  id: 'eagle', icon: '🦅', title: '高空大冠鷲', role: '森林猛禽',
  text: '乘著山谷上升氣流在紅檜神木上方盤旋，發出悠揚響亮的「忽溜、忽溜」長嘯。',
  soundId: 'eagle', camPos: new THREE.Vector3(145, 28, -110), camTarget: new THREE.Vector3(167, 28, -135)
});

// --- 【區 11：♨️ 地熱溫泉谷】(210, -48) ---
const hotPool = new THREE.Group();
const hotWater = new THREE.Mesh(
  new THREE.CylinderGeometry(11.8, 11.8, 0.3, 28),
  new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.35, roughness: 0.15, transparent: true, opacity: 0.88 })
);
hotWater.position.set(210, -0.35, -48); hotPool.add(hotWater);
const hotRockMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 });
for (let i = 0; i < 18; i++) {
  const a = (i/18)*Math.PI*2, rx = 210 + Math.cos(a)*12, rz = -48 + Math.sin(a)*12;
  const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 + Math.random()*0.8, 0), hotRockMat);
  rk.position.set(rx, Math.max(-0.2, getTerrainHeight(rx, rz) + 0.4), rz); rk.castShadow = true; hotPool.add(rk);
}
scene.add(hotPool);
registerInteractive(hotPool, {
  id: 'hotspring', icon: '♨️', title: '天然地熱溫泉池', role: '地質蒸氣水景',
  text: '碧藍溫泉水不斷冒出溫熱氣泡與白色蒸氣，伴隨天然地熱孔的嘶鳴聲與療癒冒泡聲。',
  soundId: 'hotspring', camPos: new THREE.Vector3(192, 8.5, -34), camTarget: new THREE.Vector3(210, 0.5, -48)
});

const hsScreenGroup = new THREE.Group();
const scr5 = createScreen3D(2.7, 1.6, (ctx, w, h) => {
  ctx.fillStyle = '#061a24'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#a5f3fc'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('♨️ 地熱溫泉谷・水文蒸氣遙測', 22, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '21px monospace';
  ctx.fillText(`泉溫: 42.8°C   酸鹼值: pH 6.4`, 22, 102);
  ctx.fillText(`地熱音量: ${Math.round((state.spatialLevels.hotspring||0.5)*100)}%`, 22, 154);
  ctx.fillStyle = '#38bdf8'; ctx.fillText('● 地熱間歇孔聲學感測正常', 22, 264);
});
scr5.position.y = 2.3; hsScreenGroup.add(scr5);
const hsPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.3, 8), steelMat); hsPost.position.y = 1.15; hsScreenGroup.add(hsPost);
hsScreenGroup.position.set(196, getTerrainHeight(196, -36), -36); hsScreenGroup.rotation.y = -0.8; scene.add(hsScreenGroup);

const steamCount = 150;
const steamGeo = new THREE.BufferGeometry();
const steamPos = new Float32Array(steamCount * 3);
for (let i = 0; i < steamCount; i++) {
  const a = Math.random()*Math.PI*2, r = Math.random()*10.5;
  steamPos[i*3] = 210 + Math.cos(a)*r; steamPos[i*3+1] = Math.random()*7.5; steamPos[i*3+2] = -48 + Math.sin(a)*r;
}
steamGeo.setAttribute('position', new THREE.BufferAttribute(steamPos, 3));
const steamPoints = new THREE.Points(steamGeo, new THREE.PointsMaterial({ color: 0xf0f9ff, size: 1.7, transparent: true, opacity: 0.45 }));
scene.add(steamPoints);

// --- 【區 12：🌻 全新場景・陽光向日葵花田牧場】(210, 48) ---
const meadowY = getTerrainHeight(210, 48);
const barnGroup = new THREE.Group();
const barnBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.4, 5.4), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.82 }));
barnBody.position.y = 2.2; barnBody.castShadow = true; barnGroup.add(barnBody);
const barnRoof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.8, 4), darkWoodMat);
barnRoof.position.y = 5.6; barnRoof.rotation.y = Math.PI/4; barnRoof.castShadow = true; barnGroup.add(barnRoof);
barnGroup.position.set(220, getTerrainHeight(220, 44), 44); barnGroup.rotation.y = -0.6; scene.add(barnGroup);

// 成片向日葵花海
const sfStemMat = new THREE.MeshStandardMaterial({ color: 0x16a34a });
const sfPetalMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.15 });
const sfCoreMat = new THREE.MeshStandardMaterial({ color: 0x451a03 });
for (let i = 0; i < 42; i++) {
  const fx = 208 + (Math.random()-0.5)*30, fz = 52 + (Math.random()-0.5)*28;
  if (Math.hypot(fx - 220, fz - 44) < 7) continue;
  const fy = getTerrainHeight(fx, fz);
  addInstance(sharedGeo('sfStem', () => new THREE.CylinderGeometry(0.06, 0.08, 1.8, 5)), sfStemMat, { x: fx, y: fy + 0.9, z: fz, cast: false });
  addInstance(sharedGeo('sfDisc', () => new THREE.CylinderGeometry(0.55, 0.55, 0.12, 10)), sfPetalMat, { x: fx, y: fy + 1.85, z: fz, rx: Math.PI/2.6, cast: false });
  addInstance(sharedGeo('sfCore', () => new THREE.CylinderGeometry(0.28, 0.28, 0.15, 8)), sfCoreMat, { x: fx, y: fy + 1.86, z: fz + 0.05, rx: Math.PI/2.6, cast: false });
}

// 漫步吃草的森林梅花鹿群
const meadowDeer = [];
const deerMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 });
for (let i = 0; i < 3; i++) {
  const dg = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.95, 5, 8), deerMat); body.rotation.x = Math.PI/2; body.position.y = 1.05; body.castShadow = true; dg.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.75, 6), deerMat); neck.position.set(0, 1.48, 0.52); neck.rotation.x = 0.35; dg.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), deerMat); head.position.set(0, 1.82, 0.68); dg.add(head);
  [[-0.2, 0.4],[0.2, 0.4],[-0.2, -0.4],[0.2, -0.4]].forEach(([lx,lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 1.0, 5), deerMat); leg.position.set(lx, 0.5, lz); dg.add(leg);
  });
  const baseAngle = (i/3)*Math.PI*2;
  dg.position.set(208 + Math.cos(baseAngle)*8, meadowY, 48 + Math.sin(baseAngle)*8);
  scene.add(dg);
  meadowDeer.push({ group: dg, angle: baseAngle, r: 6 + i*3 });
}
registerInteractive(meadowDeer[0].group, {
  id: 'meadow', icon: '🦌', title: '花田梅花鹿與牧場', role: '草原生態動物',
  text: '在金黃向日葵花田間悠閒漫步的梅花鹿群，伴隨清脆的木屋牧鈴與花間鳴禽，充滿田園氣息。',
  soundId: 'meadow', camPos: new THREE.Vector3(192, meadowY + 6, 62), camTarget: new THREE.Vector3(208, meadowY + 1.5, 48)
});

// --- 【區 13：🪷 鏡面蓮池與濕地木棧道】(167, 135) ---
const boardGeo = new THREE.BoxGeometry(2.6, 0.16, 1.35);
for (let i = -9; i <= 9; i++) {
  addInstance(boardGeo, woodMat, { x: 152 + Math.sin(i*0.3)*2.5, y: 0.25, z: 135 + i*1.5, cast: false, receive: true });
}
const padMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 });
const padGeo = new THREE.CylinderGeometry(0.8, 0.8, 0.04, 12);
const lotusGeo = new THREE.ConeGeometry(0.34, 0.36, 7);
for (let i = 0; i < 30; i++) {
  const a = Math.random()*Math.PI*2, r = 2.5 + Math.random()*17;
  const lx = 167 + Math.cos(a)*r, lz = 135 + Math.sin(a)*r;
  addInstance(padGeo, padMat, { x: lx, y: -0.52, z: lz, cast: false });
  if (i % 3 === 0) addInstance(lotusGeo, lotusMat, { x: lx, y: -0.34, z: lz, rx: Math.PI, cast: false });
}
const frogGroup = new THREE.Group();
const frogBody = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), new THREE.MeshStandardMaterial({ color: 0x22c55e }));
frogBody.scale.set(1.1, 0.75, 1.3); frogGroup.add(frogBody);
frogGroup.position.set(164, -0.25, 136); scene.add(frogGroup);
registerInteractive(frogGroup, {
  id: 'frog', icon: '🐸', title: '鏡面蓮池樹蛙', role: '濕地兩棲生物',
  text: '棲息於睡蓮葉上的樹蛙，會在池畔跳躍並合唱清亮的「呱呱」蛙鳴。',
  soundId: 'frog', camPos: new THREE.Vector3(156, 2.8, 142), camTarget: new THREE.Vector3(164, 0, 136)
});

const wetStation = new THREE.Group();
const scr2 = createScreen3D(2.6, 1.55, (ctx, w, h) => {
  ctx.fillStyle = '#071c22'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#99f6e4'; ctx.font = 'bold 25px sans-serif';
  ctx.fillText('🪷 鏡面蓮池・濕地水文與蛙鳴監測', 20, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '21px monospace';
  ctx.fillText(`水溫: 21.4°C  溶氧量: 8.6 mg/L`, 22, 102);
  ctx.fillText(`蛙鳴活躍度: ${Math.round((state.spatialLevels.frog || 0.4)*100)}%`, 22, 148);
  ctx.fillStyle = '#34d399'; ctx.fillText('● 太陽能水文浮標遙測正常', 22, 264);
});
scr2.position.set(0, 2.2, 0); wetStation.add(scr2);
const wsPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.2, 8), steelMat); wsPost.position.y = 1.1; wetStation.add(wsPost);
wetStation.position.set(146, getTerrainHeight(146, 142), 142); wetStation.rotation.y = -0.7; scene.add(wetStation);

// --- 【區 14：⛵ 全新場景・靜湖燈塔碼頭】(94, 193) ---
const lighthouseGroup = new THREE.Group();
const lhIsland = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 9.0, 2.2, 12), stoneMat);
lhIsland.position.y = 0.2; lighthouseGroup.add(lhIsland);
const lhTower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 14.5, 14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 }));
lhTower.position.y = 8.4; lhTower.castShadow = true; lighthouseGroup.add(lhTower);
const lhStripe = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.88, 3.2, 14), redRoofMat);
lhStripe.position.y = 8.4; lighthouseGroup.add(lhStripe);
const lhGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 12), new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.2, transparent: true, opacity: 0.9 }));
lhGlass.position.y = 16.6; lighthouseGroup.add(lhGlass);
const lhTop = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.2, 12), redRoofMat);
lhTop.position.y = 18.8; lighthouseGroup.add(lhTop);

// 旋轉燈塔光束
const beaconBeam = new THREE.Group();
beaconBeam.position.set(0, 16.6, 0);
const beamMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.24, side: THREE.DoubleSide });
const beamCone1 = new THREE.Mesh(new THREE.ConeGeometry(4.5, 24, 12, 1, true), beamMat);
beamCone1.rotation.z = Math.PI / 2; beamCone1.position.x = 12; beaconBeam.add(beamCone1);
const beamCone2 = beamCone1.clone(); beamCone2.rotation.z = -Math.PI / 2; beamCone2.position.x = -12; beaconBeam.add(beamCone2);
lighthouseGroup.add(beaconBeam);
lighthouseGroup.position.set(100, -0.8, 198); scene.add(lighthouseGroup);
beaconSpot.position.set(100, 16.2, 198);

// 木造碼頭與隨波搖曳的小木船
const dockGeo = new THREE.BoxGeometry(2.8, 0.18, 1.2);
for (let i = 0; i < 12; i++) {
  addInstance(dockGeo, woodMat, { x: 82 + i*1.1, y: 0.2, z: 178 + i*1.0, ry: 0.72 });
}
const rowBoat = new THREE.Group();
const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 3.8), woodMat); hull.castShadow = true; rowBoat.add(hull);
const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 6), darkWoodMat); mast.position.y = 1.9; rowBoat.add(mast);
const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.4), new THREE.MeshStandardMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
sail.position.set(0.6, 2.1, 0); sail.rotation.y = 0.4; rowBoat.add(sail);
rowBoat.position.set(88, -0.35, 196); scene.add(rowBoat);
registerInteractive(lighthouseGroup, {
  id: 'lake', icon: '⛵', title: '靜湖燈塔與木造碼頭', role: '湖畔導航地標',
  text: '矗立在森林碧湖中央的紅白燈塔，旋轉光束照耀湖面，搭配輕柔湖浪拍岸與悠遠的霧號低鳴。',
  soundId: 'lake', camPos: new THREE.Vector3(72, 15, 214), camTarget: new THREE.Vector3(100, 9, 198)
});

// 3D 實體螢幕 8 (靜湖航運聲學屏)
const lakeScreen = new THREE.Group();
const scr8 = createScreen3D(2.7, 1.6, (ctx, w, h) => {
  ctx.fillStyle = '#061c1d'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w-16, h-16);
  ctx.fillStyle = '#99f6e4'; ctx.font = 'bold 24px sans-serif';
  ctx.fillText('⛵ 靜湖燈塔・湖泊波浪與霧號監測', 20, 46);
  ctx.fillStyle = '#ffffff'; ctx.font = '21px monospace';
  ctx.fillText(`浪高: 0.18 m   光束週期: 6.2 秒`, 22, 102);
  ctx.fillText(`靜湖音量: ${Math.round((state.spatialLevels.lake||0.5)*100)}%`, 22, 154);
  ctx.fillStyle = '#5eead4'; ctx.fillText('● 湖面聲學浮標與燈塔同步運作中', 22, 264);
});
scr8.position.y = 2.3; lakeScreen.add(scr8);
const lkPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.3, 8), steelMat); lkPost.position.y = 1.15; lakeScreen.add(lkPost);
lakeScreen.position.set(76, getTerrainHeight(76, 174), 174); lakeScreen.rotation.y = -0.35; scene.add(lakeScreen);

// --- 【中央森林之心：古老神木展望台】(0, 0) ---
const centerY = getTerrainHeight(0, 0);
const heartTree = new THREE.Group();
const hTrunk = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.8, 32, 12), new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.95 }));
hTrunk.position.y = 16; hTrunk.castShadow = true; heartTree.add(hTrunk);
const hCrown = new THREE.Mesh(new THREE.DodecahedronGeometry(16, 1), new THREE.MeshStandardMaterial({ color: 0x16532e, roughness: 0.85 }));
hCrown.position.y = 33; hCrown.castShadow = true; heartTree.add(hCrown);
heartTree.position.set(0, centerY, 0); scene.add(heartTree);

/* =========================================================================
 * 6. 廣闊 680×680 森林樹木分布 (~420 棵多層次林木)
 * ========================================================================= */
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3f28, roughness: 0.92 });
const pineMat1 = new THREE.MeshStandardMaterial({ color: 0x1d4d2a, roughness: 0.85 });
const pineMat2 = new THREE.MeshStandardMaterial({ color: 0x265e34, roughness: 0.85 });
const broadMat = new THREE.MeshStandardMaterial({ color: 0x3b7a3e, roughness: 0.82 });

const clearZones = [
  [0, 205, 22], [-94, 193, 34], [-167, 135, 26], [-210, 48, 28], [-210, -48, 36],
  [-167, -135, 28], [-94, -193, 34], [0, -215, 26], [94, -193, 28], [167, -135, 26],
  [210, -48, 30], [210, 48, 34], [167, 135, 30], [94, 193, 40], [0, 0, 22]
];

const treeTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.0, 6);
const treeBroadGeo = new THREE.DodecahedronGeometry(2.6, 0);
const treePineGeos = [0, 1, 2].map(k => new THREE.ConeGeometry(2.6 - k*0.56, 3.8 - k*0.38, 6));
for (let i = 0; i < QUALITY.trees; i++) {
  const x = (Math.random() - 0.5) * 610;
  const z = (Math.random() - 0.5) * 610;
  let blocked = false;
  for (const [cx, cz, r] of clearZones) {
    if (Math.hypot(x - cx, z - cz) < r) { blocked = true; break; }
  }
  if (blocked) continue;
  const y = getTerrainHeight(x, z);
  if (y < 0.1 || y > 24) continue;

  const s = 1.0 + Math.random() * 1.35;
  const by = y - 0.15;
  addInstance(treeTrunkGeo, trunkMat, { x, y: by + 2.0*s, z, s });
  if (i % 3 === 0) {
    addInstance(treeBroadGeo, broadMat, { x, y: by + 5.3*s, z, s });
  } else {
    const pm = i % 2 === 0 ? pineMat1 : pineMat2;
    for (let k = 0; k < 3; k++) addInstance(treePineGeos[k], pm, { x, y: by + (4.0 + k*2.1)*s, z, s });
  }
}
flushInstances(); // 一次建立全部 InstancedMesh

/* =========================================================================
 * 7. 可於環山步道行走之 3D 動態旅人「阿森」 + 14 位定點互動人物
 * ========================================================================= */
const walkerGroup = new THREE.Group();
const wkSkin = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
const wkJacket = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.72 });
const wkPants = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
const wkPackMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.8 });

// 可擺動左／右腿關節
const wkLegL = new THREE.Group(); wkLegL.position.set(-0.18, 0.9, 0);
const wkLegLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.62, 4, 8), wkPants); wkLegLMesh.position.y = -0.42; wkLegLMesh.castShadow = true; wkLegL.add(wkLegLMesh);
const wkLegR = new THREE.Group(); wkLegR.position.set(0.18, 0.9, 0);
const wkLegRMesh = wkLegLMesh.clone(); wkLegR.add(wkLegRMesh);

const wkBodyGroup = new THREE.Group();
const wkTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.56, 6, 8), wkJacket); wkTorso.position.y = 1.28; wkTorso.castShadow = true; wkBodyGroup.add(wkTorso);
const wkPack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.28), wkPackMat); wkPack.position.set(0, 1.32, -0.3); wkPack.castShadow = true; wkBodyGroup.add(wkPack);

const wkHead = new THREE.Group(); wkHead.position.y = 1.92;
wkHead.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), wkSkin));
const wkHatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0x78350f }));
wkHatBrim.position.y = 0.14; wkHead.add(wkHatBrim);
const wkHatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.22, 10), new THREE.MeshStandardMaterial({ color: 0x92400e }));
wkHatTop.position.y = 0.25; wkHead.add(wkHatTop);
wkBodyGroup.add(wkHead);

// 可擺動左／右手臂關節 + 登山杖 + 夜間提燈
const wkArmL = new THREE.Group(); wkArmL.position.set(-0.38, 1.54, 0);
const wkArmLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.48, 4, 6), wkJacket); wkArmLMesh.position.y = -0.28; wkArmLMesh.castShadow = true; wkArmL.add(wkArmLMesh);
const wkLantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.2 }));
wkLantern.position.set(0, -0.62, 0.12); wkArmL.add(wkLantern);
const wkLanternLight = new THREE.PointLight(0xfbbf24, 0.6, 18); wkLanternLight.position.set(0, -0.6, 0.2); wkArmL.add(wkLanternLight);

const wkArmR = new THREE.Group(); wkArmR.position.set(0.38, 1.54, 0);
const wkArmRMesh = wkArmLMesh.clone(); wkArmR.add(wkArmRMesh);
const wkPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 1.65, 6), steelMat);
wkPole.position.set(0.04, -0.78, 0.26); wkPole.rotation.x = 0.25; wkArmR.add(wkPole);

wkBodyGroup.add(wkArmL, wkArmR);
walkerGroup.add(wkLegL, wkLegR, wkBodyGroup);
const initWkPos = trailCurve.getPointAt(0);
walkerGroup.position.set(initWkPos.x, Math.max(0.2, getTerrainHeight(initWkPos.x, initWkPos.z)), initWkPos.z);
state.walker.prevPos.copy(walkerGroup.position);
scene.add(walkerGroup);

registerInteractive(walkerGroup, {
  id: 'walker_asen', icon: '🥾', title: '旅人阿森（步道漫遊者）', role: '可操控 3D 探險旅人',
  text: '你好！我可以沿著這條串聯 14 大場景的森林步道自動漫步，也可以由你手動控制前進、後退或拖曳進度條，隨時切換「跟隨視角」或「第一人稱」與我同行！',
  soundId: 'birds',
  labelText: '🥾 旅人阿森',
  labelOffset: new THREE.Vector3(0, 2.75, 0),
  actions: [
    { label: '🎥 切換第三人稱跟隨', onClick: () => setCameraMode('follow') },
    { label: '👁️ 切換第一人稱視角', onClick: () => setCameraMode('fpv') },
    { label: '⏯️ 切換自動播放 / 暫停', onClick: () => toggleWalkerAutoPlay() }
  ]
}, true);

// 14 位定點互動人物
const characters = [];
// 人物共用幾何與材質（原版每位人物各自建立 7 組幾何 + 4 組材質）
const CHAR_GEO = {
  leg: new THREE.CylinderGeometry(0.12, 0.1, 0.85, 7),
  torso: new THREE.CapsuleGeometry(0.25, 0.5, 6, 8),
  head: new THREE.SphereGeometry(0.22, 12, 12),
  hat: new THREE.CylinderGeometry(0.26, 0.28, 0.12, 10),
  arm: new THREE.CapsuleGeometry(0.085, 0.44, 4, 6)
};
const charSkinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
const charPantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
function createChar({ id, name, role, icon, x, z, yOverride, rotY, shirt, hat, text, soundId, zoneKey }) {
  const g = new THREE.Group();
  const shM = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.78 });
  const legL = new THREE.Mesh(CHAR_GEO.leg, charPantsMat); legL.position.set(-0.16, 0.42, 0);
  const legR = legL.clone(); legR.position.x = 0.16;
  const torso = new THREE.Mesh(CHAR_GEO.torso, shM); torso.position.y = 1.18; torso.castShadow = true;
  const headG = new THREE.Group(); headG.position.y = 1.78;
  headG.add(new THREE.Mesh(CHAR_GEO.head, charSkinMat));
  const hatM = new THREE.Mesh(CHAR_GEO.hat, new THREE.MeshStandardMaterial({ color: hat }));
  hatM.position.y = 0.15; headG.add(hatM);
  const armL = new THREE.Mesh(CHAR_GEO.arm, shM); armL.position.set(-0.36, 1.2, 0); armL.rotation.z = 0.16;
  const armR = new THREE.Mesh(CHAR_GEO.arm, shM); armR.position.set(0.36, 1.2, 0); armR.rotation.z = -0.16;
  g.add(legL, legR, torso, headG, armL, armR);
  const y = yOverride !== undefined ? yOverride : getTerrainHeight(x, z);
  g.position.set(x, y, z); g.rotation.y = rotY; scene.add(g);

  const meta = {
    id, icon, title: name, role, text, soundId,
    labelText: `${icon} ${name}`,
    labelOffset: new THREE.Vector3(0, 2.45, 0),
    camPos: new THREE.Vector3(x + Math.sin(rotY)*6.5, y + 2.9, z + Math.cos(rotY)*6.5),
    camTarget: new THREE.Vector3(x, y + 1.4, z),
    actions: [
      { label: '🔊 示範專屬自然音效', onClick: () => audio.trigger(soundId) },
      { label: '📍 俯瞰所在區域', onClick: () => flyToZone(zoneKey) }
    ]
  };
  registerInteractive(g, meta, true);
  characters.push({ group: g, headG, armR, phase: Math.random()*Math.PI*2 });
}

createChar({ id:'xiaoyu',  name:'小宇',     role:'賞鳥生態攝影師', icon:'📷', x:-4,   z:209,  rotY:0.35, shirt:0x2563eb, hat:0xef4444, soundId:'birds',     zoneKey:'valley',
  text:'迎賓溪谷是拍攝台灣藍鵲的最佳地點！看著旅人阿森走過拱橋，搭配潺潺溪水與木造水車聲，展開一場環山自然交響曲！' });
createChar({ id:'xiaohua', name:'小花',     role:'花海與蜂類專家', icon:'🌸', x:-84,  z:196,  rotY:0.5,  shirt:0xdb2777, hat:0xfce7f3, soundId:'windmill',  zoneKey:'sakura',
  text:'櫻花風車坡四季花開不斷！高大的荷蘭木風車隨風切出柔和節奏，搭配粉紅花瓣飄舞與蜜蜂採蜜嗡鳴，宛如童話秘境。' });
createChar({ id:'prof_st', name:'星辰教授', role:'古蹟聲學天文師', icon:'🔭', x:-156, z:128,  rotY:0.7,  shirt:0x4338ca, hat:0xc7d2fe, soundId:'monolith',  zoneKey:'monolith',
  text:'這座迷霧巨石陣擁有奇特的環形聲場結構！微風穿過石柱時會激發中央水晶的 D3 泛音列共鳴，夜晚仰望星空更是震撼人心。' });
createChar({ id:'xiaoyun', name:'小芸',     role:'自然田野錄音師', icon:'🎙️', x:-194, z:56,   rotY:0.6,  shirt:0xd97706, hat:0xfef08a, soundId:'waterfall', zoneKey:'waterfall',
  text:'這裡是飛瀑秘境吊橋！我正用指向性麥克風錄製瀑布的渾厚低頻水聲與峽谷微風，站近一點還能感受到空間立體音量變化喔！' });
createChar({ id:'uncle_m', name:'紅葉阿伯', role:'楓紅古道守鐘人', icon:'🍁', x:-203, z:-42,  rotY:0.8,  shirt:0xb91c1c, hat:0xfde68a, soundId:'bell',      zoneKey:'maple',
  text:'歡迎來到楓紅吊鐘谷！每當秋風吹起滿山紅葉飄落，我都會敲響這座青銅古鐘，聽著悠揚鐘聲與林間啄木鳥敲木聲互相呼應。' });
createChar({ id:'yazhu',   name:'雅筑',     role:'竹林茶藝師',     icon:'🍵', x:-162, z:-130, rotY:0.5,  shirt:0x059669, hat:0xd9f99d, soundId:'shishi',    zoneKey:'bamboo',
  text:'請在禪意茶亭小憩片刻。聆聽微風拂過竹林的沙沙聲、屋簷竹風鈴的五聲音階，以及身旁「驚鹿」竹筒規律敲石的清響。' });
createChar({ id:'yuki',    name:'雪子',     role:'高山冰川氣象員', icon:'❄️', x:-84,  z:-186, rotY:0.4,  shirt:0x0284c7, hat:0xe0f2fe, soundId:'alpine',    zoneKey:'alpine',
  text:'歡迎登上保護區最高處「雪松冰谷」！這裡終年飄雪，寒風穿過晶瑩剔透的冰柱陣時會發出清澈如水晶般的冰鈴共鳴！' });
createChar({ id:'aming',   name:'阿明',     role:'森林巡守員',     icon:'🤠', x:4,    z:-208, rotY:-0.4, shirt:0x15803d, hat:0x78350f, soundId:'campfire',  zoneKey:'campfire',
  text:'辛苦了！晚上在營火木屋旁聽著木柴劈啪聲、遠方領角鴞與草叢蟋蟀合唱，是森林裡最平靜的時刻。試著切換到「星夜」看看吧！' });
createChar({ id:'luna',    name:'露娜',     role:'發光真菌生態家', icon:'🍄', x:84,   z:-186, rotY:-0.5, shirt:0x9333ea, hat:0xf5d0fe, soundId:'mushroom',  zoneKey:'mushroom',
  text:'噓——聽聽這座螢光蘑菇洞谷的聲音！當星夜降臨時，發光孢子會漫天飛舞，岩壁回音將每一滴露水放大成奇幻的音樂。' });
createChar({ id:'dr_lin',  name:'林博士',   role:'聲景生態學家',   icon:'🧑‍🔬', x:158,  z:-122, rotY:-0.5, shirt:0x0f766e, hat:0x1e293b, soundId:'eagle',     zoneKey:'canopy',
  text:'歡迎來到樹冠觀測站！拋物面雷達正持續追蹤 680×680 全保護區 22 種聲源與高空大冠鷲長嘯，透過即時頻譜掌握森林脈動。' });
createChar({ id:'haruka',  name:'晴香',     role:'地質溫泉研究員', icon:'♨️', x:198,  z:-40,  rotY:-0.8, shirt:0x0891b2, hat:0xe0f2fe, soundId:'hotspring', zoneKey:'hotspring',
  text:'你聞到微微的硫磺氣息了嗎？這裡是天然地熱溫泉谷，泉底不斷冒出的氣泡與白煙蒸氣聲，在微涼的清晨與星夜聽起來格外療癒！' });
createChar({ id:'azhe',    name:'阿哲',     role:'花田牧場守護者', icon:'🌻', x:200,  z:54,   rotY:-0.7, shirt:0xca8a04, hat:0xfef08a, soundId:'meadow',    zoneKey:'meadow',
  text:'陽光花田的向日葵全都面向太陽呢！這裡的梅花鹿群非常溫馴，伴隨著清脆牧鈴與溫暖山風，走累了不妨停下來欣賞。' });
createChar({ id:'haoran',  name:'浩然',     role:'濕地生物研究員', icon:'🧪', x:152,  z:135,  yOverride:0.35, rotY:1.2, shirt:0x0284c7, hat:0xe0f2fe, soundId:'frog', zoneKey:'lotus',
  text:'鏡面蓮池孕育了豐富的兩棲與水生昆蟲！除了白天的蛙鳴合唱，切換到星夜時還能看見滿池飛舞的發光螢火蟲。' });
createChar({ id:'capt_k',  name:'老海船長', role:'靜湖燈塔守塔人', icon:'⛵', x:80,   z:177,  rotY:-0.4, shirt:0x0f766e, hat:0xfef3c7, soundId:'lake',      zoneKey:'lighthouse',
  text:'這座森林靜湖燈塔已經守護山谷百年了！聽那溫柔拍打碼頭的湖浪聲，偶爾還會吹響渾厚的遠方霧號，替旅人指引歸途。' });

/* =========================================================================
 * 8. 天候粒子：雨絲、星空與夜間螢火蟲
 * ========================================================================= */
const rainCount = QUALITY.rain;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(rainCount * 3);
for (let i = 0; i < rainCount; i++) {
  rainPos[i*3] = (Math.random()-0.5)*520; rainPos[i*3+1] = Math.random()*75; rainPos[i*3+2] = (Math.random()-0.5)*520;
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainPoints = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.3, transparent: true, opacity: 0.6 }));
rainPoints.visible = false; scene.add(rainPoints);

const ffCount = QUALITY.fireflies;
const ffGeo = new THREE.BufferGeometry();
const ffPos = new Float32Array(ffCount * 3);
const ffBase = [];
for (let i = 0; i < ffCount; i++) {
  const x = (Math.random()-0.5)*460, z = (Math.random()-0.5)*460;
  const y = Math.max(0.5, getTerrainHeight(x, z) + 1.2 + Math.random()*4.5);
  ffPos[i*3]=x; ffPos[i*3+1]=y; ffPos[i*3+2]=z;
  ffBase.push({ x, y, z, p: Math.random()*Math.PI*2 });
}
ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xd9f99d, size: 0.55, transparent: true, opacity: 0.92 }));
fireflies.visible = false; scene.add(fireflies);

const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(QUALITY.stars * 3);
for (let i = 0; i < QUALITY.stars; i++) {
  const r = 560, th = Math.random()*Math.PI*2, ph = Math.random()*Math.PI*0.44;
  starPos[i*3] = r*Math.sin(ph)*Math.cos(th); starPos[i*3+1] = r*Math.cos(ph)+30; starPos[i*3+2] = r*Math.sin(ph)*Math.sin(th);
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.35, fog: false }));
stars.visible = false; scene.add(stars);

/* =========================================================================
 * 9. HUD 控制、旅人步道操控、3 分頁儀表板與大尺度空間雷達
 * ========================================================================= */
function showToast(msg) {
  const el = document.getElementById('toast-bar');
  el.textContent = msg; el.classList.remove('opacity-0');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.add('opacity-0'), 2400);
}

function getNearestZoneName(pos) {
  let bestName = '中央林區', bestD = Infinity;
  Object.entries(ZONES).forEach(([k, z]) => {
    if (k === 'panorama') return;
    const d = Math.hypot(pos.x - z.center.x, pos.z - z.center.z);
    if (d < bestD) { bestD = d; bestName = z.name; }
  });
  return bestName;
}

function updateWalkerUI() {
  const wk = state.walker;
  const playBtn = document.getElementById('btn-walk-play');
  const topStroll = document.getElementById('btn-stroll');
  const pill = document.getElementById('walker-status-pill');
  const camBtn = document.getElementById('btn-cam-mode');

  playBtn.textContent = wk.autoPlay ? '⏸ 暫停播放' : '▶ 自動播放';
  playBtn.classList.toggle('active', wk.autoPlay);
  topStroll.classList.toggle('active', wk.autoPlay && wk.followMode !== 'free');
  pill.textContent = wk.manualDir !== 0 ? (wk.manualDir > 0 ? '手動前進' : '手動後退') : (wk.autoPlay ? `自動漫步 ${wk.speedMult}x` : '步道駐足');

  const modeMap = { free: '🎥 自由視角', follow: '🎥 跟隨旅人', fpv: '👁️ 第一人稱' };
  camBtn.textContent = modeMap[wk.followMode];
  camBtn.classList.toggle('active', wk.followMode !== 'free');
  document.getElementById('btn-walk-speed').textContent = `${wk.speedMult}x`;
}

function setCameraMode(mode) {
  state.walker.followMode = mode;
  state.camLerp = null;
  if (mode === 'follow') {
    const pt = walkerGroup.position;
    const tan = trailCurve.getTangentAt(state.walker.t);
    camera.position.set(pt.x - tan.x * 11, pt.y + 6.2, pt.z - tan.z * 11);
    controls.target.set(pt.x, pt.y + 1.8, pt.z);
    showToast('🎥 已切換為「第三人稱跟隨旅人」（仍可自由拖曳旋轉與縮放）');
  } else if (mode === 'fpv') {
    showToast('👁️ 已切換為「旅人第一人稱視角」漫遊森林步道');
  } else {
    showToast('🎥 已切換為「自由探索視角」');
  }
  updateWalkerUI();
}

function toggleWalkerAutoPlay() {
  state.walker.autoPlay = !state.walker.autoPlay;
  updateWalkerUI();
  showToast(state.walker.autoPlay ? '▶️ 旅人阿森開始沿 14 區步道自動漫步' : '⏸️ 旅人阿森已暫停步行（可手動前進／後退）');
}

function flyToZone(key) {
  const z = ZONES[key]; if (!z) return;
  state.walker.followMode = 'free';
  updateWalkerUI();
  state.camLerp = { pos: z.camPos.clone(), target: z.target.clone() };
  document.querySelectorAll('.zone-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.zone === key));
  showToast(`📍 前往場景：${z.name}`);
}

function setWeather(w) {
  const cfg = WEATHER_CFG[w]; if (!cfg) return;
  state.weather = w; state.wind = cfg.wind;
  scene.background.setHex(cfg.sky);
  scene.fog.color.setHex(cfg.fog); scene.fog.density = cfg.fogDensity;
  sunLight.color.setHex(cfg.sunCol); sunLight.intensity = cfg.sunInt; sunLight.position.copy(cfg.sunPos);
  hemiLight.color.setHex(cfg.hemiSky); hemiLight.groundColor.setHex(cfg.hemiGnd); hemiLight.intensity = cfg.hemiInt;
  rainPoints.visible = (w === 'rain');
  fireflies.visible = (w === 'night');
  stars.visible = (w === 'night');
  campfireLight.intensity = (w === 'night') ? 4.0 : 1.6;
  mushroomLight.intensity = (w === 'night') ? 4.4 : 2.2;
  wkLanternLight.intensity = (w === 'night' || w === 'rain') ? 2.4 : 0.4;
  document.querySelectorAll('.weather-btn').forEach(b => b.classList.toggle('active', b.dataset.weather === w));
  document.getElementById('weather-label').textContent = cfg.label;
  document.getElementById('stat-wind').textContent = `${cfg.wind.toFixed(1)} m/s`;
  showToast(`🌦️ 切換天候：${cfg.label}`);
}

function openInteraction(meta) {
  if (meta.camPos && meta.camTarget) {
    state.walker.followMode = 'free';
    updateWalkerUI();
    state.camLerp = { pos: meta.camPos.clone(), target: meta.camTarget.clone() };
  }
  if (meta.soundId) audio.trigger(meta.soundId);
  document.getElementById('dlg-icon').textContent = meta.icon || '🌲';
  document.getElementById('dlg-title').textContent = meta.title;
  document.getElementById('dlg-role').textContent = meta.role;
  document.getElementById('dlg-text').textContent = meta.text;
  const actEl = document.getElementById('dlg-actions');
  actEl.innerHTML = '';
  (meta.actions || []).forEach(a => {
    const b = document.createElement('button');
    b.className = 'glass-btn px-3 py-1.5 rounded-xl text-xs font-medium text-emerald-100 cursor-pointer';
    b.textContent = a.label; b.addEventListener('click', a.onClick);
    actEl.appendChild(b);
  });
  document.getElementById('dialogue-card').classList.remove('hidden');
}

// 建立分頁二：22 種聲源混音試聽列表
const mixerEl = document.getElementById('mixer-list');
SOUND_DEFS.forEach(s => {
  const div = document.createElement('div');
  div.className = 'bg-black/25 rounded-xl p-2 border border-emerald-500/15 space-y-1';
  div.innerHTML = `
    <div class="flex items-center justify-between gap-1">
      <div class="text-xs font-semibold text-emerald-100 truncate">${s.icon} ${s.name}</div>
      <button data-trig="${s.id}" class="glass-btn px-2 py-0.5 rounded-lg text-[11px] cursor-pointer">🔊 試聽</button>
    </div>
    <div class="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
      <div data-meter="${s.id}" class="h-full transition-all duration-150" style="width:20%;background:${s.color}"></div>
    </div>
    <div class="flex items-center gap-2">
      <input data-sl="${s.id}" type="range" min="0" max="1" step="0.01" value="${s.vol}" class="forest-slider w-full" />
      <span data-pct="${s.id}" class="text-[10px] font-mono text-emerald-300 w-7 text-right">${Math.round(s.vol*100)}%</span>
    </div>`;
  mixerEl.appendChild(div);
});
mixerEl.addEventListener('click', e => {
  const t = e.target.closest('[data-trig]');
  if (t) { audio.trigger(t.dataset.trig); showToast(`🔊 試聽：${SOUND_DEFS.find(x=>x.id===t.dataset.trig).name}`); }
});
mixerEl.addEventListener('input', e => {
  const sl = e.target.closest('[data-sl]');
  if (sl) {
    const id = sl.dataset.sl, v = parseFloat(sl.value);
    state.vols[id] = v;
    const p = mixerEl.querySelector(`[data-pct="${id}"]`);
    if (p) p.textContent = `${Math.round(v*100)}%`;
  }
});

// 建立分頁三：人物與設施圖鑑快速定位
const gCharsEl = document.getElementById('guide-chars');
guideCharsList.forEach(m => {
  const b = document.createElement('button');
  b.className = 'glass-btn p-2 rounded-xl text-left text-xs cursor-pointer';
  b.innerHTML = `<div class="font-bold text-white">${m.icon} ${m.title}</div><div class="text-[10px] text-emerald-300/80">${m.role}</div>`;
  b.addEventListener('click', () => {
    if (m.id === 'walker_asen') setCameraMode('follow');
    openInteraction(m);
  });
  gCharsEl.appendChild(b);
});
const gObjsEl = document.getElementById('guide-objs');
guideObjsList.forEach(m => {
  const b = document.createElement('button');
  b.className = 'glass-btn p-2 rounded-xl text-left text-xs cursor-pointer';
  b.innerHTML = `<div class="font-bold text-amber-200">${m.icon} ${m.title}</div><div class="text-[10px] text-emerald-300/80">${m.role}</div>`;
  b.addEventListener('click', () => openInteraction(m));
  gObjsEl.appendChild(b);
});

// 綁定 UI 與旅人控制器事件
document.getElementById('btn-start-experience').addEventListener('click', async () => {
  await audio.init(); state.started = true;
  if (window.innerWidth < 640) setHudOpen(false);
  const ov = document.getElementById('start-overlay');
  ov.classList.add('opacity-0', 'pointer-events-none');
  setTimeout(() => ov.remove(), 500);
  audio.trigger('birds');
  // 進入體驗後自動切到第三人稱跟隨旅人阿森，並開啟自動漫步！
  state.walker.autoPlay = true;
  setCameraMode('follow');
  showToast('🎧 22 種自然聲景已啟動！旅人阿森正沿環山步道漫遊中');
});

document.querySelectorAll('.weather-btn').forEach(b => b.addEventListener('click', () => setWeather(b.dataset.weather)));
document.querySelectorAll('.zone-nav-btn').forEach(b => b.addEventListener('click', () => flyToZone(b.dataset.zone)));
document.getElementById('btn-panorama').addEventListener('click', () => flyToZone('panorama'));

// 頂部「自動播放」按鈕：一鍵開啟/暫停自動漫步並自動切入跟隨模式
document.getElementById('btn-stroll').addEventListener('click', () => {
  if (state.walker.autoPlay && state.walker.followMode !== 'free') {
    state.walker.autoPlay = false;
    showToast('⏸️ 已暫停自動播放');
  } else {
    state.walker.autoPlay = true;
    if (state.walker.followMode === 'free') setCameraMode('follow');
    else showToast('▶️ 旅人自動播放已啟動');
  }
  updateWalkerUI();
});

// 旅人控制器按鈕
document.getElementById('btn-walk-play').addEventListener('click', toggleWalkerAutoPlay);
document.getElementById('btn-cam-mode').addEventListener('click', () => {
  const order = ['follow', 'fpv', 'free'];
  const next = order[(order.indexOf(state.walker.followMode) + 1) % order.length];
  setCameraMode(next);
});
document.getElementById('btn-walk-speed').addEventListener('click', () => {
  const speeds = [1, 2, 3, 0.5];
  state.walker.speedMult = speeds[(speeds.indexOf(state.walker.speedMult) + 1) % speeds.length];
  updateWalkerUI();
  showToast(`🥾 旅人步行速度：${state.walker.speedMult}x`);
});

const bindHold = (btnId, dir) => {
  const btn = document.getElementById(btnId);
  const start = (e) => { e.preventDefault(); state.walker.autoPlay = false; state.walker.manualDir = dir; updateWalkerUI(); };
  const stop = () => { if (state.walker.manualDir === dir) { state.walker.manualDir = 0; updateWalkerUI(); } };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
};
bindHold('btn-walk-fwd', 1);
bindHold('btn-walk-back', -1);

const progressSlider = document.getElementById('walker-progress');
progressSlider.addEventListener('input', (e) => {
  state.walker.t = (parseFloat(e.target.value) / 1000) % 1;
  const pt = trailCurve.getPointAt(state.walker.t);
  const y = Math.max(0.2, getTerrainHeight(pt.x, pt.z));
  const newPos = new THREE.Vector3(pt.x, y, pt.z);
  if (state.walker.followMode === 'follow') {
    const delta = new THREE.Vector3().subVectors(newPos, walkerGroup.position);
    camera.position.add(delta);
    controls.target.add(delta);
  }
  walkerGroup.position.copy(newPos);
  state.walker.prevPos.copy(newPos);
});

document.getElementById('btn-mute').addEventListener('click', (e) => {
  state.muted = !state.muted; e.currentTarget.textContent = state.muted ? '🔇' : '🔊';
});
document.getElementById('master-vol').addEventListener('input', e => { state.masterVol = parseFloat(e.target.value); });
// 儀表板收合：原版 hidden + sm:flex 互相衝突，桌機無法真正收合；改用獨立狀態類別
function setHudOpen(open) {
  $('hud-drawer').classList.toggle('hud-closed', !open);
  const btn = $('btn-toggle-hud');
  btn.classList.toggle('active', open);
  btn.setAttribute('aria-expanded', String(open));
  // 手機上儀表板與旅人面板共用下半部空間，開啟儀表板時自動收合旅人面板
  if (open && window.innerWidth < 640) setWalkerCollapsed(true);
}
function setWalkerCollapsed(collapsed) {
  $('walker-panel').classList.toggle('collapsed', collapsed);
  const b = $('btn-walker-collapse');
  b.textContent = collapsed ? '▴' : '▾';
  b.setAttribute('aria-expanded', String(!collapsed));
}
$('btn-toggle-hud').addEventListener('click', () => setHudOpen($('hud-drawer').classList.contains('hud-closed')));
$('btn-walker-collapse').addEventListener('click', () => setWalkerCollapsed(!$('walker-panel').classList.contains('collapsed')));
setHudOpen(window.innerWidth >= 640); // 手機預設收合，桌機預設展開
document.querySelectorAll('.hud-tab').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.hud-tab').forEach(x => x.classList.toggle('active', x === b));
  ['monitor','mixer','guide'].forEach(t => document.getElementById(`tab-${t}`).classList.toggle('hidden', b.dataset.tab !== t));
}));
document.getElementById('dlg-close').addEventListener('click', () => document.getElementById('dialogue-card').classList.add('hidden'));

// 空間雷達小地圖點擊直接傳送 (對應 680×680 版圖 -300..300)
const radarCanvas = document.getElementById('radar-map');
radarCanvas.addEventListener('click', (e) => {
  const rect = radarCanvas.getBoundingClientRect();
  const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
  const nz = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
  const tx = nx * 280, tz = nz * 280;
  const ty = Math.max(0.5, getTerrainHeight(tx, tz));
  state.walker.followMode = 'free';
  updateWalkerUI();
  state.camLerp = { pos: new THREE.Vector3(tx + 16, ty + 15, tz + 18), target: new THREE.Vector3(tx, ty + 2, tz) };
  showToast(`📡 已傳送至座標 (${Math.round(tx)}, ${Math.round(tz)})`);
});

// 鍵盤與 Raycaster 點擊
window.addEventListener('keydown', e => {
  if (e.code === 'Space' && state.started) { e.preventDefault(); toggleWalkerAutoPlay(); return; }
  if (e.key in state.keys) state.keys[e.key] = true;
});
window.addEventListener('keyup', e => { if (e.key in state.keys) state.keys[e.key] = false; });

const raycaster = new THREE.Raycaster(), ptr = new THREE.Vector2();
let downPos = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', e => { downPos = { x: e.clientX, y: e.clientY }; state.camLerp = null; });
renderer.domElement.addEventListener('pointerup', e => {
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 8) return;
  ptr.x = (e.clientX / window.innerWidth) * 2 - 1;
  ptr.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ptr, camera);
  const hits = raycaster.intersectObjects(interactiveMeshes, true);
  if (hits.length && hits[0].object.userData.meta) openInteraction(hits[0].object.userData.meta);
});

// 2D 儀表板繪製：dB 分貝計 + FFT/波形圖 + 680×680 空間雷達
// 依裝置 DPR 放大 canvas 背板，讓高解析手機螢幕上的儀表依然銳利
function setupHiDpiCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
const dbCtx = setupHiDpiCanvas($('db-gauge'), 124, 70);
const fftCtx = setupHiDpiCanvas($('fft-wave'), 290, 86);
const radarCtx = setupHiDpiCanvas(radarCanvas, 230, 230);

// 雷達靜態底圖（同心圓 + 步道 + 14 區標點）只繪製一次，之後每幀直接貼圖
const RADAR_S = 230, RADAR_HALF = RADAR_S / 2, MAP_R = 295;
const radarBg = document.createElement('canvas');
(() => {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  radarBg.width = RADAR_S * dpr; radarBg.height = RADAR_S * dpr;
  const c = radarBg.getContext('2d');
  c.scale(dpr, dpr);
  c.strokeStyle = 'rgba(52, 211, 153, 0.2)'; c.lineWidth = 1;
  [36, 72, 108].forEach(rad => { c.beginPath(); c.arc(RADAR_HALF, RADAR_HALF, rad, 0, Math.PI*2); c.stroke(); });
  c.strokeStyle = 'rgba(167, 243, 208, 0.34)'; c.lineWidth = 1.4; c.beginPath();
  for (let i = 0; i <= 84; i++) {
    const pt = trailCurve.getPointAt(i / 84);
    const px = RADAR_HALF + (pt.x / MAP_R) * RADAR_HALF, py = RADAR_HALF + (pt.z / MAP_R) * RADAR_HALF;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath(); c.stroke();
  Object.entries(ZONES).forEach(([k, z]) => {
    if (k === 'panorama') return;
    const px = RADAR_HALF + (z.center.x / MAP_R) * RADAR_HALF, py = RADAR_HALF + (z.center.z / MAP_R) * RADAR_HALF;
    c.fillStyle = z.color;
    c.beginPath(); c.arc(px, py, 3.6, 0, Math.PI*2); c.fill();
    c.fillStyle = 'rgba(236,253,245,0.88)'; c.font = '8.5px sans-serif'; c.textAlign = 'center';
    c.fillText(z.name, px, py - 5.5);
  });
})();

// 快取 DOM 節點，並只在文字真的改變時才寫入（避免每次觸發 layout）
const UI = {
  zoneBadge: $('zone-badge'), statZone: $('stat-zone'), walkerPct: $('walker-pct'),
  walkerZone: $('walker-zone-text'), topDb: $('top-db-val'), statAci: $('stat-aci'),
  radarCoord: $('radar-coord'), hud: $('hud-drawer'), tabMonitor: $('tab-monitor'), tabMixer: $('tab-mixer')
};
const meterEls = {};
SOUND_DEFS.forEach(s => { meterEls[s.id] = mixerEl.querySelector(`[data-meter="${s.id}"]`); });
function setText(el, txt) { if (el && el.textContent !== txt) el.textContent = txt; }

function updateTelemetryUI() {
  const refPos = state.walker.followMode !== 'free' ? walkerGroup.position : camera.position;
  state.currentZone = getNearestZoneName(refPos);
  setText(UI.zoneBadge, state.currentZone);
  setText(UI.statZone, state.currentZone);

  // 更新旅人所在位置與進度條
  const pct = Math.round(state.walker.t * 100);
  setText(UI.walkerPct, `${pct}%`);
  setText(UI.walkerZone, `步道位置：${getNearestZoneName(walkerGroup.position)} (${pct}%)`);
  if (document.activeElement !== progressSlider) progressSlider.value = Math.round(state.walker.t * 1000);

  // 估算即時總音量 dB(A) 與聲景複雜度 ACI
  let sumLevel = 0;
  for (const s of SOUND_DEFS) sumLevel += (state.spatialLevels[s.id] || 0);
  const targetDb = state.muted ? 24 : Math.min(82, 32 + sumLevel * 7.8 + Math.random() * 1.4);
  state.db = THREE.MathUtils.lerp(state.db, targetDb, 0.35);
  setText(UI.topDb, state.db.toFixed(1));
  setText(UI.statAci, (135 + sumLevel * 12.5).toFixed(1));

  // 儀表板收合時不繪製任何 2D 圖表，省下 CPU
  const hudVisible = !UI.hud.classList.contains('hud-closed');
  if (!hudVisible) return;

  if (!UI.tabMonitor.classList.contains('hidden')) {
    // 1. 繪製半圓分貝計
    dbCtx.clearRect(0, 0, 124, 70);
    const gx = 62, gy = 60, gr = 46;
    dbCtx.lineWidth = 8; dbCtx.lineCap = 'round';
    dbCtx.strokeStyle = 'rgba(255,255,255,0.12)';
    dbCtx.beginPath(); dbCtx.arc(gx, gy, gr, Math.PI, 0); dbCtx.stroke();
    const normDb = Math.max(0, Math.min(1, (state.db - 25) / 60));
    const grad = dbCtx.createLinearGradient(16, 60, 108, 60);
    grad.addColorStop(0, '#34d399'); grad.addColorStop(0.6, '#fbbf24'); grad.addColorStop(1, '#f87171');
    dbCtx.strokeStyle = grad;
    dbCtx.beginPath(); dbCtx.arc(gx, gy, gr, Math.PI, Math.PI + normDb * Math.PI); dbCtx.stroke();
    dbCtx.fillStyle = '#ffffff'; dbCtx.font = 'bold 17px monospace'; dbCtx.textAlign = 'center';
    dbCtx.fillText(state.db.toFixed(1), gx, gy - 8);

    // 2. 繪製 FFT 頻譜柱 + Waveform 波形線
    fftCtx.clearRect(0, 0, 290, 86);
    const fftVals = audio.ready ? audio.fft.getValue() : null;
    const waveVals = audio.ready ? audio.wave.getValue() : null;
    const now = performance.now();
    for (let i = 0; i < 32; i++) {
      const v = fftVals ? Math.max(0.06, (fftVals[i] + 100) / 78) : (0.12 + Math.sin(now*0.004 + i*0.4)*0.08);
      const h = Math.min(76, v * 72);
      fftCtx.fillStyle = i < 10 ? 'rgba(56,189,248,0.75)' : i < 22 ? 'rgba(52,211,153,0.75)' : 'rgba(251,191,36,0.75)';
      fftCtx.fillRect(4 + i * 8.9, 82 - h, 6.2, h);
    }
    fftCtx.strokeStyle = '#ecfdf5'; fftCtx.lineWidth = 1.6; fftCtx.beginPath();
    for (let i = 0; i < 64; i++) {
      const wv = waveVals ? waveVals[i] : Math.sin(now*0.006 + i*0.25) * 0.08;
      const x = (i / 63) * 290, y = 43 + wv * 34;
      if (i === 0) fftCtx.moveTo(x, y); else fftCtx.lineTo(x, y);
    }
    fftCtx.stroke();

    // 3. 空間雷達：貼上靜態底圖，再畫動態的旅人與鏡頭
    radarCtx.clearRect(0, 0, RADAR_S, RADAR_S);
    radarCtx.drawImage(radarBg, 0, 0, RADAR_S, RADAR_S);
    const clampR = (v) => Math.max(8, Math.min(RADAR_S - 8, RADAR_HALF + (v / MAP_R) * RADAR_HALF));
    const wx = clampR(walkerGroup.position.x), wy = clampR(walkerGroup.position.z);
    radarCtx.fillStyle = 'rgba(52, 211, 153, 0.35)';
    radarCtx.beginPath(); radarCtx.arc(wx, wy, 7.5, 0, Math.PI*2); radarCtx.fill();
    radarCtx.fillStyle = '#34d399';
    radarCtx.beginPath(); radarCtx.arc(wx, wy, 4.2, 0, Math.PI*2); radarCtx.fill();
    const cx = clampR(camera.position.x), cy = clampR(camera.position.z);
    radarCtx.fillStyle = '#ffffff';
    radarCtx.beginPath(); radarCtx.arc(cx, cy, 3.5, 0, Math.PI*2); radarCtx.fill();
    setText(UI.radarCoord, `X:${Math.round(refPos.x)} Z:${Math.round(refPos.z)}`);
  }

  // 更新 22 種聲源即時空間音量條（僅於混音分頁開啟時）
  if (!UI.tabMixer.classList.contains('hidden')) {
    for (const s of SOUND_DEFS) {
      const bar = meterEls[s.id];
      if (bar) bar.style.width = `${Math.min(100, Math.round((state.spatialLevels[s.id] || 0) * 100))}%`;
    }
  }
}

/* =========================================================================
 * 10. 主動畫迴圈 (旅人步道步行 + 14 區生態動態 + 空間聲景)
 * ========================================================================= */
const clock = new THREE.Clock();
let uiAcc = 0, frameNo = 0;
let viewW = window.innerWidth, viewH = window.innerHeight;
const followTarget = new THREE.Vector3();
const motionScale = REDUCED_MOTION ? 0.35 : 1; // 尊重「減少動態效果」系統設定

// 動態解析度：每 2 秒檢查平均 FPS，過低就降低像素比、充裕時再慢慢調回
const perf = { acc: 0, frames: 0 };
function adaptResolution(dt) {
  perf.acc += dt; perf.frames++;
  if (perf.acc < 2) return;
  const fps = perf.frames / perf.acc;
  perf.acc = 0; perf.frames = 0;
  const maxDpr = Math.min(window.devicePixelRatio, QUALITY.maxDpr);
  let next = currentDpr;
  if (fps < 40) next = Math.max(QUALITY.minDpr, currentDpr - 0.25);
  else if (fps > 57) next = Math.min(maxDpr, currentDpr + 0.125);
  if (Math.abs(next - currentDpr) > 0.01) {
    currentDpr = next;
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(viewW, viewH, false);
  }
}

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();
  frameNo++;
  adaptResolution(dt);

  // 1. 更新旅人「阿森」於環山步道上的行走 (支援自動播放與手動前後走)
  const wk = state.walker;
  let moveDir = 0;
  if (wk.manualDir !== 0) {
    moveDir = wk.manualDir;
  } else if (wk.followMode !== 'free' && (state.keys.w || state.keys.ArrowUp)) {
    moveDir = 1;
  } else if (wk.followMode !== 'free' && (state.keys.s || state.keys.ArrowDown)) {
    moveDir = -1;
  } else if (wk.autoPlay) {
    moveDir = 1;
  }

  if (moveDir !== 0) {
    const baseStepRate = 0.0052; // 約 3 分鐘完整漫步一圈 14 大場景
    wk.t = (wk.t + moveDir * dt * baseStepRate * wk.speedMult + 1) % 1;
    wk.walkCycle += dt * 7.8 * wk.speedMult;

    // 擺動四肢與身體輕微起伏
    const swing = Math.sin(wk.walkCycle);
    wkLegL.rotation.x = swing * 0.58;
    wkLegR.rotation.x = -swing * 0.58;
    wkArmL.rotation.x = -swing * 0.45;
    wkArmR.rotation.x = swing * 0.48;
    wkBodyGroup.position.y = Math.abs(Math.cos(wk.walkCycle)) * 0.08;

    // 偵測跨步觸發輕柔腳步聲
    if ((wk.lastStepSin <= 0 && swing > 0) || (wk.lastStepSin >= 0 && swing < 0)) {
      audio.playFootstep();
    }
    wk.lastStepSin = swing;
  } else {
    // 駐足待機姿勢平滑復位
    wkLegL.rotation.x = THREE.MathUtils.lerp(wkLegL.rotation.x, 0, 0.14);
    wkLegR.rotation.x = THREE.MathUtils.lerp(wkLegR.rotation.x, 0, 0.14);
    wkArmL.rotation.x = THREE.MathUtils.lerp(wkArmL.rotation.x, 0, 0.14);
    wkArmR.rotation.x = THREE.MathUtils.lerp(wkArmR.rotation.x, 0, 0.14);
    wkBodyGroup.position.y = THREE.MathUtils.lerp(wkBodyGroup.position.y, 0, 0.14);
    wkHead.rotation.y = Math.sin(t * 0.9) * 0.35;
  }

  const wkPt = trailCurve.getPointAt(wk.t, _v1);
  const wkTan = trailCurve.getTangentAt(wk.t, _v2);
  const wkY = Math.max(0.2, getTerrainHeight(wkPt.x, wkPt.z));
  walkerGroup.position.set(wkPt.x, wkY, wkPt.z);
  const faceDir = moveDir < 0 ? -1 : 1;
  walkerGroup.rotation.y = Math.atan2(wkTan.x * faceDir, wkTan.z * faceDir);

  // 2. 鏡頭模式處理：平滑飛行 / 跟隨旅人 / 第一人稱 / 自由探索
  if (state.camLerp) {
    camera.position.lerp(state.camLerp.pos, 0.06);
    controls.target.lerp(state.camLerp.target, 0.06);
    if (camera.position.distanceTo(state.camLerp.pos) < 0.3) state.camLerp = null;
  } else if (wk.followMode === 'follow') {
    _v3.subVectors(walkerGroup.position, wk.prevPos);
    camera.position.add(_v3);
    followTarget.set(walkerGroup.position.x, walkerGroup.position.y + 1.8, walkerGroup.position.z);
    controls.target.lerp(followTarget, 0.16);
  } else if (wk.followMode === 'fpv') {
    const eyeY = walkerGroup.position.y + 1.9 + (moveDir !== 0 ? Math.abs(Math.cos(wk.walkCycle)) * 0.09 : 0);
    camera.position.set(walkerGroup.position.x, eyeY, walkerGroup.position.z);
    const lookAhead = trailCurve.getPointAt((wk.t + 0.012 * faceDir + 1) % 1, _v3);
    const ly = Math.max(0.2, getTerrainHeight(lookAhead.x, lookAhead.z)) + 1.8;
    controls.target.set(lookAhead.x, ly, lookAhead.z);
  } else if (state.keys.w || state.keys.s || state.keys.a || state.keys.d ||
             state.keys.ArrowUp || state.keys.ArrowDown || state.keys.ArrowLeft || state.keys.ArrowRight) {
    // 自由視角 WASD / 方向鍵漫步
    const sp = 36 * dt;
    const fwd = camera.getWorldDirection(_v1); fwd.y = 0; fwd.normalize();
    const rgt = _v2.crossVectors(fwd, UP).normalize();
    if (state.keys.w || state.keys.ArrowUp)    { camera.position.addScaledVector(fwd, sp); controls.target.addScaledVector(fwd, sp); }
    if (state.keys.s || state.keys.ArrowDown)  { camera.position.addScaledVector(fwd, -sp); controls.target.addScaledVector(fwd, -sp); }
    if (state.keys.a || state.keys.ArrowLeft)  { camera.position.addScaledVector(rgt, -sp); controls.target.addScaledVector(rgt, -sp); }
    if (state.keys.d || state.keys.ArrowRight) { camera.position.addScaledVector(rgt, sp); controls.target.addScaledVector(rgt, sp); }
  }
  wk.prevPos.copy(walkerGroup.position);
  walkerGroup.visible = (wk.followMode !== 'fpv');
  controls.update();

  // 3. 動態設施運轉
  const mdt = dt * motionScale;
  waterWheel.rotation.z -= mdt * 1.1;
  windmillBlades.rotation.z -= mdt * (0.45 + state.wind * 0.16);
  dishPivot.rotation.y = Math.sin(t * 0.42) * 1.35;
  state.radarAzimuth = ((dishPivot.rotation.y * 180 / Math.PI) + 360) % 360;
  anemometerHub.rotation.y += mdt * (state.wind * 1.8);
  chimeGroup.rotation.z = Math.sin(t * 2.0) * (0.06 + state.wind * 0.015);
  beaconBeam.rotation.y += mdt * 1.02;
  rowBoat.position.y = -0.35 + Math.sin(t * 1.6) * 0.14;
  rowBoat.rotation.z = Math.sin(t * 1.2) * 0.05;

  if (state.bellSwing > 0.01) {
    state.bellSwing = Math.max(0, state.bellSwing - dt * 0.35);
    bellPivot.rotation.z = Math.sin(t * 7.5) * state.bellSwing * 0.32;
  } else {
    bellPivot.rotation.z = Math.sin(t * 1.2) * 0.02;
  }

  crystalMesh.rotation.y += mdt * 0.65;
  crystalMesh.position.y = 4.2 + Math.sin(t * 1.8) * 0.42;

  // 驚鹿動作與 Tone.js 同步
  state.shishiPhase = (state.shishiPhase + dt * 0.22) % 1;
  if (state.shishiPhase < 0.72) {
    shishiPivot.rotation.z = -0.35 + (state.shishiPhase / 0.72) * 0.12;
    state.shishiStruck = false;
  } else if (state.shishiPhase < 0.86) {
    shishiPivot.rotation.z = -0.23 + ((state.shishiPhase - 0.72) / 0.14) * 0.65;
  } else {
    shishiPivot.rotation.z = -0.35;
    if (!state.shishiStruck) {
      state.shishiStruck = true;
      if (state.started && !state.muted) audio.trigger('shishi');
    }
  }

  // 營火跳動
  flameMesh.scale.set(1 + Math.sin(t * 14) * 0.12, 1 + Math.cos(t * 18) * 0.18, 1 + Math.sin(t * 12) * 0.12);
  if (state.weather === 'night') campfireLight.intensity = 4.0 + Math.sin(t * 15) * 0.65;

  // 4. 各生態區粒子動畫 —— 只更新鏡頭附近 (<180) 的粒子群，遠處的不必計算
  const near = (x, z, r = 180) => Math.hypot(camera.position.x - x, camera.position.z - z) < r;

  if (near(-218, 42)) {
    const mp = mistGeo.attributes.position.array;
    for (let i = 0; i < mistCount; i++) { mp[i*3+1] += mdt * 1.8; if (mp[i*3+1] > 7.2) mp[i*3+1] = 0.2; }
    mistGeo.attributes.position.needsUpdate = true;
  }
  if (near(210, -48)) {
    const spArr = steamGeo.attributes.position.array;
    for (let i = 0; i < steamCount; i++) { spArr[i*3+1] += mdt * 1.25; if (spArr[i*3+1] > 8.5) spArr[i*3+1] = 0.1; }
    steamGeo.attributes.position.needsUpdate = true;
  }
  if (near(-210, -48)) {
    const lp = leafGeo.attributes.position.array;
    for (let i = 0; i < leafCount; i++) { lp[i*3] += Math.sin(t + i) * mdt * 0.8; lp[i*3+1] -= mdt * 1.1; if (lp[i*3+1] < mapleY) lp[i*3+1] = mapleY + 12; }
    leafGeo.attributes.position.needsUpdate = true;
  }
  if (near(-94, 193)) {
    const pp = petalGeo.attributes.position.array;
    for (let i = 0; i < petalCount; i++) { pp[i*3] += Math.cos(t * 0.9 + i) * mdt * 0.95; pp[i*3+1] -= mdt * 0.85; if (pp[i*3+1] < sakuraY) pp[i*3+1] = sakuraY + 12; }
    petalGeo.attributes.position.needsUpdate = true;
  }
  if (near(-94, -193)) {
    const snp = snowGeo.attributes.position.array;
    for (let i = 0; i < snowCount; i++) { snp[i*3] += Math.sin(t * 0.7 + i) * mdt * 0.6; snp[i*3+1] -= mdt * 1.45; if (snp[i*3+1] < alpineY) snp[i*3+1] = alpineY + 17; }
    snowGeo.attributes.position.needsUpdate = true;
  }
  if (near(94, -193)) {
    const spp = sporeGeo.attributes.position.array;
    for (let i = 0; i < sporeCount; i++) { spp[i*3+1] += mdt * 0.65; spp[i*3] += Math.sin(t + i) * mdt * 0.35; if (spp[i*3+1] > mushY + 11) spp[i*3+1] = mushY + 0.6; }
    sporeGeo.attributes.position.needsUpdate = true;
  }

  // 5. 動物與人物動畫
  const ma = t * 0.45;
  blueMagpie.position.set(Math.cos(ma)*18, 12 + Math.sin(t*1.5)*1.2, 204 + Math.sin(ma)*15);
  blueMagpie.rotation.y = -ma;
  magWL.rotation.z = Math.sin(t*12)*0.55; magWR.rotation.z = -Math.sin(t*12)*0.55;

  const ea = t * 0.24;
  eagleGroup.position.set(167 + Math.cos(ea)*28, 29 + Math.sin(t*0.8)*2.2, -135 + Math.sin(ea)*28);
  eagleGroup.rotation.y = -ea;
  eWL.rotation.z = Math.sin(t*4)*0.18; eWR.rotation.z = -Math.sin(t*4)*0.18;

  meadowDeer.forEach((d, idx) => {
    const a = d.angle + t * (0.14 + idx*0.03);
    const dx = 208 + Math.cos(a) * d.r, dz = 48 + Math.sin(a) * d.r;
    d.group.position.set(dx, getTerrainHeight(dx, dz), dz);
    d.group.rotation.y = -a;
  });

  frogGroup.position.y = -0.25 + Math.max(0, Math.sin(t * 3.5)) * 0.35;

  for (const c of characters) {
    c.headG.rotation.y = Math.sin(t * 0.9 + c.phase) * 0.28;
    c.armR.rotation.z = -0.16 + Math.sin(t * 2.2 + c.phase) * 0.12;
  }

  // 雨絲與螢火蟲
  if (rainPoints.visible) {
    // 雨區跟著鏡頭移動，用較少粒子即可覆蓋視野
    rainPoints.position.set(camera.position.x, 0, camera.position.z);
    const rp = rainGeo.attributes.position.array;
    for (let i = 0; i < rainCount; i++) { rp[i*3+1] -= dt * 30; if (rp[i*3+1] < 0) rp[i*3+1] = 72; }
    rainGeo.attributes.position.needsUpdate = true;
  }
  if (state.lightning > 0) { state.lightning = Math.max(0, state.lightning - dt * 2.5); lightningLight.intensity = state.lightning * 4.5; }
  if (fireflies.visible) {
    const fp = ffGeo.attributes.position.array;
    for (let i = 0; i < ffCount; i++) {
      const b = ffBase[i];
      fp[i*3] = b.x + Math.sin(t*0.7 + b.p)*1.8; fp[i*3+1] = b.y + Math.sin(t*1.3 + b.p)*0.7; fp[i*3+2] = b.z + Math.cos(t*0.6 + b.p)*1.8;
    }
    ffGeo.attributes.position.needsUpdate = true;
  }

  // 6. 更新 3D 空間音量衰減（每 2 幀一次即足夠平滑；跟隨模式以旅人為中心）
  if (state.started && (frameNo & 1) === 0) {
    const listenerPos = wk.followMode !== 'free' ? walkerGroup.position : camera.position;
    audio.updateSpatial(listenerPos);
  }

  // 7. 更新 3D 人物懸浮標籤：改用 transform（GPU 合成），且僅在狀態改變時切換 display
  for (const it of floatingLabels) {
    let show = it.obj.visible;
    if (show) {
      it.obj.getWorldPosition(_v1);
      if (_v1.distanceTo(camera.position) > 165) show = false;
      else {
        _v1.add(it.offset).project(camera);
        if (_v1.z > 1) show = false;
      }
    }
    if (show !== it.shown) { it.el.style.display = show ? 'block' : 'none'; it.shown = show; }
    if (show) {
      const x = (_v1.x * 0.5 + 0.5) * viewW, y = (-_v1.y * 0.5 + 0.5) * viewH;
      it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  // 8. 每 0.14 秒更新 2D 儀表板；3D 實體螢幕只重繪鏡頭附近的
  uiAcc += dt;
  if (uiAcc > 0.14) {
    uiAcc = 0;
    updateTelemetryUI();
    for (const s of dynamicScreens) {
      s.mesh.getWorldPosition(_v1);
      if (_v1.distanceTo(camera.position) > QUALITY.screenDist) continue;
      s.drawFn(s.ctx, s.c.width, s.c.height); s.tex.needsUpdate = true;
    }
  }

  // 陰影依效能分級節流更新（低階裝置每 3 幀一次）
  if (frameNo % QUALITY.shadowEvery === 0) renderer.shadowMap.needsUpdate = true;

  renderer.render(scene, camera);
}

/* =========================================================================
 * 11. RWD：視窗 / 旋轉 / 動態視口變化處理 + 版面高度變數
 * ========================================================================= */
function onResize() {
  viewW = window.innerWidth; viewH = window.innerHeight;
  camera.aspect = viewW / viewH;
  // 直式手機畫面較窄，放大垂直視角避免左右被裁切太多
  camera.fov = camera.aspect < 0.8 ? 64 : 52;
  camera.updateProjectionMatrix();
  renderer.setSize(viewW, viewH);
}
let resizeRaf = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(onResize); });
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
onResize();

// 量測頂部列、旅人面板、底部導覽列的實際高度，寫入 CSS 變數讓浮動面板自動避開彼此
const rootStyle = document.documentElement.style;
const layoutObserver = new ResizeObserver(() => {
  const hdr = document.querySelector('header');
  const nav = document.querySelector('#zone-nav');
  const wkp = $('walker-panel');
  if (hdr) rootStyle.setProperty('--hdr-h', `${hdr.offsetHeight}px`);
  if (nav) rootStyle.setProperty('--nav-h', `${nav.offsetHeight}px`);
  if (wkp) rootStyle.setProperty('--walker-h', `${wkp.offsetHeight}px`);
});
['header', '#zone-nav', '#walker-panel'].forEach(sel => { const el = document.querySelector(sel); if (el) layoutObserver.observe(el); });

// 頁面切到背景時暫停渲染與音訊，回到前景再恢復（省電、避免手機發燙）
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    renderer.setAnimationLoop(null);
    if (audio.ready && Tone.context.state === 'running') Tone.context.rawContext.suspend();
  } else {
    clock.getDelta(); // 丟棄背景期間累積的時間差
    renderer.setAnimationLoop(animate);
    if (audio.ready) Tone.context.rawContext.resume();
  }
});

updateWalkerUI();
renderer.setAnimationLoop(animate);

// 場景建構完成：解除啟動按鈕的載入狀態
const startBtn = $('btn-start-experience');
startBtn.disabled = false;
startBtn.onclick = null; // 清除 pwa.js 逾時偵測可能掛上的「重新整理」處理器
startBtn.textContent = startBtn.dataset.label;
window.__forestReady = true;
