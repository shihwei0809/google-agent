// 萌車學霸大冒險 背景音樂引擎 (4 首內建 Web Audio 遊戲配樂 + 自選 MP3 + 唸題自動降音)
window.BGMEngine = (() => {
  'use strict';

  const TRACKS = {
    race: {
      name: '🏎️ 萌車衝刺曲',
      tempoMs: 190,
      wave: 'triangle',
      bassWave: 'sine',
      melody: [523, 659, 784, 659, 880, 784, 659, 587, 523, 587, 659, 784, 659, 587, 523, 0],
      bass:   [262, 0,   392, 0,   349, 0,   392, 0,   262, 0,   330, 0,   392, 0,   262, 0]
    },
    musicbox: {
      name: '🎵 星星八音盒',
      tempoMs: 320,
      wave: 'sine',
      bassWave: 'sine',
      melody: [523, 523, 784, 784, 880, 880, 784, 0, 698, 698, 659, 659, 587, 587, 523, 0],
      bass:   [262, 0,   392, 0,   349, 0,   392, 0, 349, 0,   330, 0,   294, 0,   262, 0]
    },
    carnival: {
      name: '🎡 樂園嘉年華',
      tempoMs: 210,
      wave: 'square',
      bassWave: 'triangle',
      melody: [587, 659, 784, 880, 784, 659, 784, 0, 659, 587, 523, 587, 659, 784, 523, 0],
      bass:   [294, 0,   392, 0,   330, 0,   392, 0, 262, 0,   294, 0,   330, 0,   262, 0]
    },
    space: {
      name: '🚀 太空冒險曲',
      tempoMs: 230,
      wave: 'sawtooth',
      bassWave: 'triangle',
      melody: [440, 523, 659, 880, 784, 659, 587, 523, 440, 523, 659, 784, 659, 523, 440, 0],
      bass:   [220, 0,   330, 0,   294, 0,   330, 0, 220, 0,   262, 0,   330, 0,   220, 0]
    }
  };

  let ctx = null;
  let timer = null;
  let step = 0;
  let playing = false;
  let trackId = 'race';
  let baseVolume = 0.16;
  let ducked = false;

  let customAudio = null;
  let customUrl = '';
  let customName = '';

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function currentGain() {
    return ducked ? baseVolume * 0.25 : baseVolume;
  }

  function playNote(freq, durSec, wave, vol) {
    if (!freq || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, vol), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  function startSynthLoop() {
    stopSynthLoop();
    ensureCtx();
    const t = TRACKS[trackId] || TRACKS.race;
    step = 0;
    timer = setInterval(() => {
      if (!playing || trackId === 'custom') return;
      const idx = step % t.melody.length;
      const vol = currentGain();
      const dur = (t.tempoMs / 1000) * 0.85;
      playNote(t.melody[idx], dur, t.wave, vol * 0.55);
      playNote(t.bass[idx], dur, t.bassWave, vol * 0.35);
      step++;
    }, t.tempoMs);
  }

  function stopSynthLoop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function start() {
    playing = true;
    if (trackId === 'custom' && customAudio) {
      stopSynthLoop();
      customAudio.volume = Math.min(1, currentGain() * 2.5);
      customAudio.play().catch(() => {});
    } else {
      if (customAudio) customAudio.pause();
      startSynthLoop();
    }
  }

  function stop() {
    playing = false;
    stopSynthLoop();
    if (customAudio) customAudio.pause();
  }

  function toggle() {
    if (playing) stop();
    else start();
    return playing;
  }

  function setTrack(id) {
    trackId = id || 'race';
    if (playing) start();
  }

  function loadCustomFile(file) {
    if (!file) return '';
    if (customUrl) URL.revokeObjectURL(customUrl);
    customUrl = URL.createObjectURL(file);
    customName = file.name.replace(/\.[^.]+$/, '').slice(0, 18);
    if (!customAudio) {
      customAudio = new Audio();
      customAudio.loop = true;
    }
    customAudio.src = customUrl;
    trackId = 'custom';
    start();
    return customName;
  }

  function duck(isDucked) {
    ducked = !!isDucked;
    if (customAudio && trackId === 'custom') {
      customAudio.volume = Math.min(1, currentGain() * 2.5);
    }
  }

  return {
    TRACKS,
    start,
    stop,
    toggle,
    setTrack,
    loadCustomFile,
    duck,
    isPlaying: () => playing,
    getTrack: () => trackId
  };
})();
