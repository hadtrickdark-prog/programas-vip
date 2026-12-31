/**
 * HOLOFORGE - Hologram Generator
 * - Hologram preview with real-time animation
 * - "Same size" file tool (pad with 0x00 or trim)
 */
(() => {
  'use strict';

  // --------------------------------------------------
  // Utilities
  // --------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function hexToRgb(hex) {
    const clean = hex.replace('#', '').trim();
    const full = clean.length === 3
      ? clean.split('').map((c) => c + c).join('')
      : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 124, g: 247, b: 255 };
    return {
      r: (num >> 16) & 255,
      g: (num >> 8) & 255,
      b: num & 255
    };
  }
  function rgba(hex, a) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  function mixHex(hex, whiteAmount) {
    // blend toward white for highlights
    const { r, g, b } = hexToRgb(hex);
    const t = clamp(whiteAmount, 0, 1);
    const nr = Math.round(r + (255 - r) * t);
    const ng = Math.round(g + (255 - g) * t);
    const nb = Math.round(b + (255 - b) * t);
    return `rgb(${nr}, ${ng}, ${nb})`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes === 0) return '0 B';
    const k = 1024;
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
    const v = bytes / Math.pow(k, i);
    const decimals = i === 0 ? 0 : (v >= 100 ? 1 : 2);
    return v.toFixed(decimals) + ' ' + units[i];
  }

  function formatBytesExact(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    return bytes.toLocaleString('pt-BR') + ' bytes';
  }

  function showToast(msg, type = '') {
    const wrap = $('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.remove(); }, 3400);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // --------------------------------------------------
  // Tabs
  // --------------------------------------------------
  const tabs = $$('.tab[data-tab]');
  const panels = $$('.tab-panel');

  function setActiveTab(name) {
    tabs.forEach((t) => {
      const isActive = t.dataset.tab === name;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    panels.forEach((p) => {
      p.classList.toggle('active', p.id === 'panel-' + name);
    });
    // Re-render on show to ensure canvas is crisp
    if (name === 'hologram') requestAnimationFrame(() => resizeCanvas());
  }

  tabs.forEach((t) => {
    t.addEventListener('click', () => setActiveTab(t.dataset.tab));
  });

  // --------------------------------------------------
  // State
  // --------------------------------------------------
  const DEFAULTS = {
    color: '#7CF7FF',
    anim: 'scan',
    scanlines: true,
    grid: true,
    glow: true,
    flicker: true,
    noise: true,
    chromatic: true,
    antenna: true,
    base: true,
    particles: true,
    intensity: 75,
    speed: 50,
    scanDensity: 55,
    opacity: 85,
    scale: 100
  };

  const state = { ...DEFAULTS };
  let userImage = null; // HTMLImageElement
  let userImageName = '';

  // --------------------------------------------------
  // DOM refs
  // --------------------------------------------------
  const canvas = $('holoCanvas');
  const ctx = canvas.getContext('2d');
  const imageInput = $('imageInput');
  const colorPicker = $('colorPicker');
  const swatches = $$('.swatch[data-color]');
  const animCards = $$('.anim-card[data-anim]');

  const optScanlines = $('opt-scanlines');
  const optGrid = $('opt-grid');
  const optGlow = $('opt-glow');
  const optFlicker = $('opt-flicker');
  const optNoise = $('opt-noise');
  const optChromatic = $('opt-chromatic');
  const optAntenna = $('opt-antenna');
  const optBase = $('opt-base');
  const optParticles = $('opt-particles');

  const rngIntensity = $('rng-intensity');
  const rngSpeed = $('rng-speed');
  const rngScan = $('rng-scan');
  const rngOpacity = $('rng-opacity');
  const rngScale = $('rng-scale');

  const valIntensity = $('val-intensity');
  const valSpeed = $('val-speed');
  const valScan = $('val-scan');
  const valOpacity = $('val-opacity');
  const valScale = $('val-scale');

  const hudMode = $('hud-mode');
  const hudColor = $('hud-color');
  const hudFps = $('hud-fps');

  // --------------------------------------------------
  // Canvas sizing
  // --------------------------------------------------
  function resizeCanvas() {
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    const rect = canvas.getBoundingClientRect();
    const size = Math.floor(Math.max(300, rect.width));
    const target = Math.floor(size * dpr);
    if (canvas.width !== target || canvas.height !== target) {
      canvas.width = target;
      canvas.height = target;
    }
  }
  window.addEventListener('resize', () => {
    resizeCanvas();
  });

  // --------------------------------------------------
  // Controls wiring
  // --------------------------------------------------
  function syncUI() {
    colorPicker.value = state.color;
    swatches.forEach((s) => s.classList.toggle('active', s.dataset.color.toLowerCase() === state.color.toLowerCase()));
    animCards.forEach((c) => c.classList.toggle('active', c.dataset.anim === state.anim));

    optScanlines.checked = state.scanlines;
    optGrid.checked = state.grid;
    optGlow.checked = state.glow;
    optFlicker.checked = state.flicker;
    optNoise.checked = state.noise;
    optChromatic.checked = state.chromatic;
    optAntenna.checked = state.antenna;
    optBase.checked = state.base;
    optParticles.checked = state.particles;

    rngIntensity.value = state.intensity;
    rngSpeed.value = state.speed;
    rngScan.value = state.scanDensity;
    rngOpacity.value = state.opacity;
    rngScale.value = state.scale;

    valIntensity.textContent = String(state.intensity);
    valSpeed.textContent = String(state.speed);
    valScan.textContent = String(state.scanDensity);
    valOpacity.textContent = String(state.opacity);
    valScale.textContent = String(state.scale);

    // slider fill
    paintRange(rngIntensity);
    paintRange(rngSpeed);
    paintRange(rngScan);
    paintRange(rngOpacity);
    paintRange(rngScale);

    hudMode.textContent = 'MODO: ' + animLabel(state.anim).toUpperCase();
    hudColor.textContent = state.color.toUpperCase();
  }

  function paintRange(input) {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const val = Number(input.value);
    const pct = ((val - min) / (max - min)) * 100;
    input.style.setProperty('--pct', pct + '%');
  }

  function animLabel(a) {
    const map = { scan: 'Scan', glitch: 'Glitch', pulse: 'Pulso', wave: 'Onda', float: 'Flutuar' };
    return map[a] || a;
  }

  swatches.forEach((s) => {
    s.addEventListener('click', () => {
      state.color = s.dataset.color;
      syncUI();
    });
  });
  colorPicker.addEventListener('input', (e) => {
    state.color = e.target.value;
    syncUI();
  });

  animCards.forEach((c) => {
    c.addEventListener('click', () => {
      state.anim = c.dataset.anim;
      syncUI();
    });
  });

  optScanlines.addEventListener('change', (e) => { state.scanlines = e.target.checked; });
  optGrid.addEventListener('change', (e) => { state.grid = e.target.checked; });
  optGlow.addEventListener('change', (e) => { state.glow = e.target.checked; });
  optFlicker.addEventListener('change', (e) => { state.flicker = e.target.checked; });
  optNoise.addEventListener('change', (e) => { state.noise = e.target.checked; });
  optChromatic.addEventListener('change', (e) => { state.chromatic = e.target.checked; });
  optAntenna.addEventListener('change', (e) => { state.antenna = e.target.checked; });
  optBase.addEventListener('change', (e) => { state.base = e.target.checked; });
  optParticles.addEventListener('change', (e) => { state.particles = e.target.checked; });

  function bindRange(input, key, labelEl) {
    input.addEventListener('input', () => {
      state[key] = Number(input.value);
      labelEl.textContent = String(state[key]);
      paintRange(input);
    });
  }
  bindRange(rngIntensity, 'intensity', valIntensity);
  bindRange(rngSpeed, 'speed', valSpeed);
  bindRange(rngScan, 'scanDensity', valScan);
  bindRange(rngOpacity, 'opacity', valOpacity);
  bindRange(rngScale, 'scale', valScale);

  $('btn-reset-settings').addEventListener('click', () => {
    Object.assign(state, DEFAULTS);
    syncUI();
    showToast('Configurações restauradas.', 'ok');
  });

  $('btn-reset-view').addEventListener('click', () => {
    // gentle reset: just re-sync and nudge
    syncUI();
    showToast('Visualização atualizada.', 'ok');
  });
