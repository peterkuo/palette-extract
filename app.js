'use strict';

const el = id => document.getElementById(id);
const LANG_KEY = 'palette-extract.language';
const STATE_KEY = 'palette-extract.state';
const SAVED_KEY = 'palette-extract.saved';
const MAX_HISTORY = 40;
const MAX_SAVED = 48;

const language = el('language');
const helpDialog = el('helpDialog');
const exportDialog = el('exportDialog');
const toast = el('toast');
let toastTimer = 0;

function showToast(message, durationMs = 1800) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = String(message ?? '');
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, durationMs);
}

// Release header: v001 · Beta · by TaiOne (plain text, non-clickable)
el('version').textContent = RELEASE + ' · Beta · by TaiOne';

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function t(key) {
  const lang = currentLang();
  return messages[lang]?.[key] ?? messages.en[key] ?? '';
}

function colorLabel(hex) {
  const key = ColorLab.colorNameKey(hex);
  const lang = currentLang();
  const table = COLOR_FAMILY_NAMES[lang] || COLOR_FAMILY_NAMES.en;
  return table[key] || COLOR_FAMILY_NAMES.en[key] || key;
}

// Safe JSON storage helpers (self-heal on corrupt saved data)
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    try { localStorage.removeItem(key); } catch {}
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// App State
let state = {
  colors: [],       // [{ hex, locked, ratio, x, y }]
  activeIdx: 0,
  harmony: 'auto',
  format: 'hex',
  cvd: 'none',
  fgIdx: 0,
  bgIdx: 4,
  presetId: 'kyoto',
  hasCustomImage: false,
  photoHidden: false,
  exportFmt: 'css'
};

let savedPalettes = [];
let historyPast = [];
let historyFuture = [];
let sessionModified = false;
let sampleBuffer = null; // { data: Uint8ClampedArray, width, height } of downsampled image (<= 320px)
let draggingPinIdx = -1;

// Required by site.js update guard
function hasSessionEdits() {
  return sessionModified;
}

function cloneColors(list) {
  return list.map(c => ({
    hex: ColorLab.normalizeHex(c.hex) || '#243430',
    locked: Boolean(c.locked),
    ratio: Number.isFinite(c.ratio) ? c.ratio : null,
    x: Number.isFinite(c.x) ? ColorLab.clamp(c.x, 0.02, 0.98) : null,
    y: Number.isFinite(c.y) ? ColorLab.clamp(c.y, 0.02, 0.98) : null
  }));
}

function sanitizeColors(list) {
  if (!Array.isArray(list)) return null;
  const cleaned = list
    .map(item => {
      if (typeof item === 'string') {
        const hex = ColorLab.normalizeHex(item);
        return hex ? { hex, locked: false, ratio: null, x: null, y: null } : null;
      }
      const hex = ColorLab.normalizeHex(item?.hex);
      if (!hex) return null;
      return {
        hex,
        locked: Boolean(item.locked),
        ratio: Number.isFinite(item.ratio) ? ColorLab.clamp(Math.round(item.ratio), 0, 100) : null,
        x: Number.isFinite(item.x) ? ColorLab.clamp(item.x, 0.02, 0.98) : null,
        y: Number.isFinite(item.y) ? ColorLab.clamp(item.y, 0.02, 0.98) : null
      };
    })
    .filter(Boolean)
    .slice(0, 8);
  return cleaned.length >= 3 ? cleaned : null;
}

function sanitizeSaved(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(item => {
      const colors = sanitizeColors(item?.colors);
      if (!colors) return null;
      const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 60) : t('defaultPaletteName');
      return {
        id: typeof item.id === 'string' && item.id ? item.id : ('p-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
        name,
        colors: colors.map(c => c.hex),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString()
      };
    })
    .filter(Boolean)
    .slice(0, MAX_SAVED);
}

function pushUndo() {
  historyPast.push(cloneColors(state.colors));
  if (historyPast.length > MAX_HISTORY) historyPast.shift();
  historyFuture = [];
  sessionModified = true;
}

function persistState() {
  writeJson(STATE_KEY, {
    colors: state.colors,
    harmony: state.harmony,
    format: state.format,
    cvd: state.cvd,
    fgIdx: state.fgIdx,
    bgIdx: state.bgIdx,
    presetId: state.presetId,
    photoHidden: state.photoHidden
  });
}

function parseHashPalette() {
  if (typeof location === 'undefined' || !location.hash) return null;
  const match = location.hash.match(/#c=([0-9a-fA-F-]{11,})/);
  if (!match) return null;
  const parts = match[1].split('-').map(p => ColorLab.normalizeHex(p)).filter(Boolean).slice(0, 8);
  return parts.length >= 3 ? parts.map(hex => ({ hex, locked: false, ratio: null, x: null, y: null })) : null;
}

function pickBestPairIndices(colors) {
  let bestFg = 0, bestBg = colors.length - 1, bestRatio = 0;
  for (let i = 0; i < colors.length; i++) {
    for (let j = 0; j < colors.length; j++) {
      if (i === j) continue;
      const r = ColorLab.contrastRatio(colors[i].hex, colors[j].hex);
      if (r > bestRatio) { bestRatio = r; bestFg = i; bestBg = j; }
    }
  }
  return [bestFg, bestBg];
}

// Inline SVG icon helper (1.75px rounded strokes, zero emojis)
function makeSvg(pathD) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', pathD);
  svg.append(p);
  return svg;
}

const ICONS = {
  lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z',
  unlock: 'M7 11V7a5 5 0 0 1 9.9-1M5 11h14v10H5z',
  copy: 'M9 9h11v11H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  prev: 'M15 18l-6-6 6-6',
  next: 'M9 18l6-6-6-6',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  picker: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z'
};

// Copy helper with graceful fallback
async function copyText(text, successMsg) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      showToast(successMsg || (t('copied') + ': ' + text));
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    showToast(ok ? (successMsg || (t('copied') + ': ' + text)) : t('copyFailed'));
    return ok;
  } catch {
    showToast(t('copyFailed'));
    return false;
  }
}

// Downsample canvas pixel buffer (iOS Safari safe: max 320px for extraction)
function captureSampleBuffer(sourceCanvas) {
  const maxDim = 320;
  const sw = sourceCanvas.width, sh = sourceCanvas.height;
  if (!sw || !sh) return null;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));
  const off = document.createElement('canvas');
  off.width = dw;
  off.height = dh;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0, dw, dh);
  try {
    const img = ctx.getImageData(0, 0, dw, dh);
    return { data: img.data, width: dw, height: dh };
  } catch {
    return null;
  }
}

function sampleHexAt(normX, normY) {
  if (!sampleBuffer) return null;
  const x = ColorLab.clamp(Math.round(normX * (sampleBuffer.width - 1)), 0, sampleBuffer.width - 1);
  const y = ColorLab.clamp(Math.round(normY * (sampleBuffer.height - 1)), 0, sampleBuffer.height - 1);
  const i = (y * sampleBuffer.width + x) * 4;
  return ColorLab.rgbToHex(sampleBuffer.data[i], sampleBuffer.data[i + 1], sampleBuffer.data[i + 2]);
}

function extractPaletteFromBuffer(recordUndo = true) {
  if (!sampleBuffer) return;
  const targetCount = Number(el('colorCount').value) || state.colors.length || 5;
  const lockedHexes = state.colors.slice(0, targetCount).filter(c => c.locked).map(c => c.hex);
  const extracted = ColorLab.extractFromPixels(sampleBuffer.data, sampleBuffer.width, sampleBuffer.height, targetCount, lockedHexes);

  if (recordUndo && state.colors.length) pushUndo();
  const next = [];
  let eIdx = 0;
  for (let i = 0; i < targetCount; i++) {
    const existing = state.colors[i];
    if (existing && existing.locked) {
      next.push({ ...existing });
    } else if (eIdx < extracted.length) {
      const p = extracted[eIdx++];
      next.push({ hex: p.hex, locked: false, ratio: p.ratio, x: p.x, y: p.y });
    } else {
      next.push({ hex: ColorLab.generateHarmony(state.harmony, 1)[0], locked: false, ratio: null, x: 0.5, y: 0.5 });
    }
  }
  state.colors = next;
  state.activeIdx = Math.min(state.activeIdx, next.length - 1);
  const [fg, bg] = pickBestPairIndices(next);
  state.fgIdx = fg;
  state.bgIdx = bg;
  persistState();
  renderAll();
}

function loadPreset(presetId, extract = true, recordUndo = true) {
  const preset = ColorLab.PRESET_SCENES.find(p => p.id === presetId) || ColorLab.PRESET_SCENES[0];
  state.presetId = preset.id;
  state.hasCustomImage = false;
  const canvas = el('sourceCanvas');
  canvas.width = 640;
  canvas.height = 360;
  ColorLab.drawPresetScene(canvas, preset.id);
  sampleBuffer = captureSampleBuffer(canvas);
  if (extract && sampleBuffer) {
    extractPaletteFromBuffer(recordUndo);
  } else {
    renderPresets();
    renderPins();
  }
}

function loadImageFile(file) {
  if (!file || !/^image\//i.test(file.type || '')) {
    showToast(t('imageFailed'));
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    try {
      // iOS Safari memory guard: cap visible preview canvas at 960px max edge
      const maxPreview = 960;
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;
      if (!nw || !nh) throw Error('empty');
      const scale = Math.min(1, maxPreview / Math.max(nw, nh));
      const canvas = el('sourceCanvas');
      canvas.width = Math.max(1, Math.round(nw * scale));
      canvas.height = Math.max(1, Math.round(nh * scale));
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      sampleBuffer = captureSampleBuffer(canvas);
      state.hasCustomImage = true;
      state.photoHidden = false;
      extractPaletteFromBuffer(true);
    } catch {
      showToast(t('imageFailed'));
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    showToast(t('imageFailed'));
  };
  img.setAttribute('src', url);
}

// Harmony generation
function regeneratePalette() {
  const lockedSlots = state.colors.filter(c => c.locked);
  if (lockedSlots.length === state.colors.length) {
    showToast(t('allLocked'));
    return;
  }
  pushUndo();
  const anchor = lockedSlots.length ? lockedSlots[0].hex : null;
  const fresh = ColorLab.generateHarmony(state.harmony, state.colors.length, anchor);
  let fi = 0;
  state.colors = state.colors.map(c => {
    if (c.locked) return { ...c };
    const hex = fresh[fi++] || ColorLab.generateHarmony('auto', 1)[0];
    return { hex, locked: false, ratio: null, x: null, y: null };
  });
  const [fg, bg] = pickBestPairIndices(state.colors);
  state.fgIdx = fg;
  state.bgIdx = bg;
  persistState();
  renderAll();
}

function resizePalette(newCount) {
  const target = ColorLab.clamp(Number(newCount) || 5, 3, 8);
  if (target === state.colors.length) return;
  pushUndo();
  if (target < state.colors.length) {
    state.colors = state.colors.slice(0, target);
  } else {
    const anchor = state.colors[0]?.hex || null;
    const extra = ColorLab.generateHarmony(state.harmony, target, anchor);
    while (state.colors.length < target) {
      const idx = state.colors.length;
      state.colors.push({ hex: extra[idx] || '#7B8C82', locked: false, ratio: null, x: null, y: null });
    }
  }
  state.activeIdx = Math.min(state.activeIdx, state.colors.length - 1);
  state.fgIdx = Math.min(state.fgIdx, state.colors.length - 1);
  state.bgIdx = Math.min(state.bgIdx, state.colors.length - 1);
  if (state.fgIdx === state.bgIdx) state.bgIdx = (state.fgIdx + 1) % state.colors.length;
  persistState();
  renderAll();
}

function swapSwatches(i, j) {
  if (i < 0 || j < 0 || i >= state.colors.length || j >= state.colors.length || i === j) return;
  pushUndo();
  const tmp = state.colors[i];
  state.colors[i] = state.colors[j];
  state.colors[j] = tmp;
  state.activeIdx = j;
  persistState();
  renderAll();
}

function removeSwatch(idx) {
  if (state.colors.length <= 3) return;
  pushUndo();
  state.colors.splice(idx, 1);
  state.activeIdx = Math.min(state.activeIdx, state.colors.length - 1);
  state.fgIdx = Math.min(state.fgIdx, state.colors.length - 1);
  state.bgIdx = Math.min(state.bgIdx, state.colors.length - 1);
  if (state.fgIdx === state.bgIdx) state.bgIdx = (state.fgIdx + 1) % state.colors.length;
  persistState();
  renderAll();
}

// Rendering
function renderPalette() {
  const stage = el('paletteStage');
  stage.style.setProperty('--swatch-count', String(state.colors.length));
  stage.replaceChildren();

  const ratioStrip = el('ratioStrip');
  const hasRatios = state.colors.every(c => Number.isFinite(c.ratio) && c.ratio > 0);
  ratioStrip.hidden = !hasRatios;
  ratioStrip.replaceChildren();

  state.colors.forEach((swatch, idx) => {
    const shownHex = ColorLab.simulateCvd(swatch.hex, state.cvd);
    const ink = ColorLab.bestTextColor(shownHex);
    const card = document.createElement('div');
    card.className = 'swatch' + (idx === state.activeIdx ? ' is-active' : '');
    card.style.backgroundColor = shownHex;
    card.style.color = ink;
    card.setAttribute('data-idx', String(idx));
    card.onclick = e => {
      if (e.target.closest('button, input')) return;
      state.activeIdx = idx;
      renderPalette();
      renderPins();
    };

    const top = document.createElement('div');
    top.className = 'swatch-top';

    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'swatch-btn' + (swatch.locked ? ' locked' : '');
    lockBtn.setAttribute('aria-label', swatch.locked ? t('unlock') : t('lock'));
    lockBtn.setAttribute('aria-pressed', String(swatch.locked));
    lockBtn.title = swatch.locked ? t('unlock') : t('lock');
    lockBtn.append(makeSvg(swatch.locked ? ICONS.lock : ICONS.unlock));
    lockBtn.onclick = () => {
      pushUndo();
      state.colors[idx].locked = !state.colors[idx].locked;
      persistState();
      renderPalette();
    };

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'swatch-btn';
    copyBtn.setAttribute('aria-label', t('copy'));
    copyBtn.title = t('copy');
    copyBtn.append(makeSvg(ICONS.copy));
    copyBtn.onclick = () => copyText(ColorLab.formatColor(swatch.hex, state.format));

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'swatch-btn';
    prevBtn.setAttribute('aria-label', t('movePrev'));
    prevBtn.title = t('movePrev');
    prevBtn.disabled = idx === 0;
    prevBtn.append(makeSvg(ICONS.prev));
    prevBtn.onclick = () => swapSwatches(idx, idx - 1);

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'swatch-btn';
    nextBtn.setAttribute('aria-label', t('moveNext'));
    nextBtn.title = t('moveNext');
    nextBtn.disabled = idx === state.colors.length - 1;
    nextBtn.append(makeSvg(ICONS.next));
    nextBtn.onclick = () => swapSwatches(idx, idx + 1);

    top.append(lockBtn, copyBtn, prevBtn, nextBtn);
    if (state.colors.length > 3) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'swatch-btn';
      rmBtn.setAttribute('aria-label', t('removeColor'));
      rmBtn.title = t('removeColor');
      rmBtn.append(makeSvg(ICONS.trash));
      rmBtn.onclick = () => removeSwatch(idx);
      top.append(rmBtn);
    }

    const center = document.createElement('div');
    center.className = 'swatch-center';

    const badge = document.createElement('span');
    badge.className = 'swatch-index';
    badge.textContent = String(idx + 1);

    const formatted = ColorLab.formatColor(swatch.hex, state.format);
    const codeBtn = document.createElement('button');
    codeBtn.type = 'button';
    codeBtn.className = 'swatch-code-btn';
    codeBtn.dir = 'ltr';
    codeBtn.textContent = formatted;
    codeBtn.title = t('copy');
    codeBtn.onclick = () => copyText(formatted);

    const name = document.createElement('span');
    name.className = 'swatch-name';
    name.textContent = colorLabel(swatch.hex);

    const meta = document.createElement('span');
    meta.className = 'swatch-meta';
    meta.dir = 'ltr';
    const metaParts = [];
    if (Number.isFinite(swatch.ratio) && swatch.ratio > 0) metaParts.push(swatch.ratio + '%');
    if (state.cvd !== 'none') metaParts.push('→ ' + shownHex);
    meta.textContent = metaParts.join(' · ');

    center.append(badge, codeBtn, name);
    if (metaParts.length) center.append(meta);

    const bottom = document.createElement('div');
    bottom.className = 'swatch-bottom';

    const pickerWrap = document.createElement('span');
    pickerWrap.className = 'swatch-picker-wrap';
    const pickerLabel = document.createElement('label');
    pickerLabel.className = 'swatch-btn swatch-picker-label';
    pickerLabel.setAttribute('aria-label', t('editColor'));
    pickerLabel.title = t('editColor');
    pickerLabel.onclick = e => e.stopPropagation();
    pickerLabel.append(makeSvg(ICONS.picker));
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'swatch-color-input';
    colorInput.value = swatch.hex.toLowerCase();
    colorInput.setAttribute('aria-label', t('editColor') + ' ' + (idx + 1));
    colorInput.onclick = e => e.stopPropagation();
    let pushedForDrag = false;
    colorInput.oninput = () => {
      if (!pushedForDrag) { pushUndo(); pushedForDrag = true; }
      const hex = ColorLab.normalizeHex(colorInput.value);
      if (!hex) return;
      state.colors[idx].hex = hex;
      state.colors[idx].ratio = null;
      state.activeIdx = idx;
      card.style.backgroundColor = ColorLab.simulateCvd(hex, state.cvd);
      card.style.color = ColorLab.bestTextColor(ColorLab.simulateCvd(hex, state.cvd));
      codeBtn.textContent = ColorLab.formatColor(hex, state.format);
      hexEdit.value = hex;
      name.textContent = colorLabel(hex);
      renderContrast();
      renderPins();
    };
    colorInput.onchange = () => {
      pushedForDrag = false;
      persistState();
      renderAll();
    };
    pickerLabel.append(colorInput);
    pickerWrap.append(pickerLabel);

    const hexEdit = document.createElement('input');
    hexEdit.type = 'text';
    hexEdit.className = 'swatch-hex-edit';
    hexEdit.dir = 'ltr';
    hexEdit.maxLength = 7;
    hexEdit.value = swatch.hex;
    hexEdit.setAttribute('aria-label', 'HEX ' + (idx + 1));
    hexEdit.onchange = () => {
      const valid = ColorLab.normalizeHex(hexEdit.value);
      if (valid) {
        pushUndo();
        state.colors[idx].hex = valid;
        state.colors[idx].ratio = null;
        state.activeIdx = idx;
        persistState();
        renderAll();
      } else {
        hexEdit.value = swatch.hex;
      }
    };

    bottom.append(pickerWrap, hexEdit);
    card.append(top, center, bottom);
    stage.append(card);

    if (hasRatios) {
      const seg = document.createElement('div');
      seg.className = 'ratio-seg';
      seg.style.width = swatch.ratio + '%';
      seg.style.backgroundColor = shownHex;
      ratioStrip.append(seg);
    }
  });

  el('colorCount').value = String(state.colors.length);
  el('harmony').value = state.harmony;
  el('colorFormat').value = state.format;
  el('cvdMode').value = state.cvd;
  el('undoBtn').disabled = historyPast.length === 0;
  el('redoBtn').disabled = historyFuture.length === 0;
}

function renderPresets() {
  const list = el('presetList');
  list.replaceChildren();
  const titleMap = {
    kyoto: 'presetKyoto',
    amalfi: 'presetAmalfi',
    nordic: 'presetNordic',
    terracotta: 'presetTerracotta'
  };
  for (const preset of ColorLab.PRESET_SCENES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn' + (!state.hasCustomImage && state.presetId === preset.id ? ' active' : '');
    const bar = document.createElement('div');
    bar.className = 'preset-mini-bar';
    for (const hex of preset.defaultPalette) {
      const sp = document.createElement('span');
      sp.style.backgroundColor = hex;
      bar.append(sp);
    }
    const label = document.createElement('small');
    label.textContent = t(titleMap[preset.id]);
    btn.append(bar, label);
    btn.onclick = () => loadPreset(preset.id, true, true);
    list.append(btn);
  }
}

function placePins(){
  const layer = el('pinLayer');
  const width = layer.clientWidth, height = layer.clientHeight;
  if (!width || !height || draggingPinIdx !== -1) return;
  // Keep sampling coordinates intact. Only move the numbered handles.
  const taken = [];
  for (const pin of layer.querySelectorAll('.pin')) {
    const color = state.colors[Number(pin.textContent) - 1];
    const x = color.x * width, y = color.y * height;
    let best = null;
    const consider = (u, v) => {
      const px = Math.max(24, Math.min(width - 24, u));
      const py = Math.max(24, Math.min(height - 24, v));
      if (taken.some(p => Math.abs(px - p.x) < 49 && Math.abs(py - p.y) < 49)) return;
      const dist = Math.hypot(px - x, py - y);
      if (!best || dist < best.dist) best = { x: px, y: py, dist };
    };
    consider(x, y);
    if (!best) {
      for (let v = 24; v <= height - 24; v += 8) {
        for (let u = 24; u <= width - 24; u += 8) consider(u, v);
      }
    }
    const p = best || { x, y };
    taken.push(p);
    pin.style.left = p.x + 'px';
    pin.style.top = p.y + 'px';
    const line = pin.previousElementSibling;
    line.style.left = x + 'px';
    line.style.top = y + 'px';
    line.style.width = (best?.dist || 0) + 'px';
    line.style.transform = 'rotate(' + Math.atan2(p.y - y, p.x - x) + 'rad)';
  }
}

function renderPins() {
  const layer = el('pinLayer');
  layer.replaceChildren();
  const photoArea = el('photoArea');
  photoArea.hidden = state.photoHidden;
  el('togglePhotoBtn').textContent = state.photoHidden ? t('sourceTitle') : t('removePhoto');
  if (state.photoHidden || !sampleBuffer) return;

  state.colors.forEach((swatch, idx) => {
    if (!Number.isFinite(swatch.x) || !Number.isFinite(swatch.y)) return;
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'pin' + (idx === state.activeIdx ? ' is-active' : '');
    pin.style.left = (swatch.x * 100) + '%';
    pin.style.top = (swatch.y * 100) + '%';
    pin.style.backgroundColor = swatch.hex;
    pin.style.color = ColorLab.bestTextColor(swatch.hex);
    pin.textContent = String(idx + 1);
    pin.setAttribute('aria-label', t('colorPrefix') + ' ' + (idx + 1) + ' ' + swatch.hex);
    let offsetX, offsetY;
    pin.onpointerdown = e => {
      e.preventDefault();
      e.stopPropagation();
      pushUndo();
      draggingPinIdx = idx;
      state.activeIdx = idx;
      pin.setPointerCapture?.(e.pointerId);
      const rect = layer.getBoundingClientRect();
      offsetX = e.clientX - rect.left - swatch.x * rect.width;
      offsetY = e.clientY - rect.top - swatch.y * rect.height;
    };
    pin.onpointermove = e => {
      if (draggingPinIdx !== idx) return;
      updatePinFromClient(e.clientX - offsetX, e.clientY - offsetY, idx);
      pin.style.left = (swatch.x * 100) + '%';
      pin.style.top = (swatch.y * 100) + '%';
      pin.style.backgroundColor = swatch.hex;
      pin.previousElementSibling.style.width = '0px';
    };
    pin.onpointerup = () => {
      if (draggingPinIdx === idx) {
        draggingPinIdx = -1;
        persistState();
        renderAll();
      }
    };
    pin.onpointercancel = () => { draggingPinIdx = -1; renderAll(); };
    const line = document.createElement('span');
    line.className = 'pin-leader';
    line.setAttribute('aria-hidden', 'true');
    layer.append(line, pin);
  });
  placePins();
}
new ResizeObserver(placePins).observe(el('pinLayer'));

function updatePinFromClient(clientX, clientY, idx) {
  const rect = el('sourceCanvas').getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const nx = ColorLab.clamp((clientX - rect.left) / rect.width, 0.01, 0.99);
  const ny = ColorLab.clamp((clientY - rect.top) / rect.height, 0.01, 0.99);
  const hex = sampleHexAt(nx, ny);
  if (!hex) return;
  state.colors[idx].x = nx;
  state.colors[idx].y = ny;
  state.colors[idx].hex = hex;
  renderPalette();
  renderContrast();
  if (draggingPinIdx === -1) renderPins();
}

function renderContrast() {
  const fgSel = el('fgSelect');
  const bgSel = el('bgSelect');
  fgSel.replaceChildren();
  bgSel.replaceChildren();
  state.colors.forEach((c, i) => {
    const label = `${i + 1}. ${c.hex}`;
    fgSel.add(new Option(label, String(i)));
    bgSel.add(new Option(label, String(i)));
  });
  state.fgIdx = ColorLab.clamp(state.fgIdx, 0, state.colors.length - 1);
  state.bgIdx = ColorLab.clamp(state.bgIdx, 0, state.colors.length - 1);
  fgSel.value = String(state.fgIdx);
  bgSel.value = String(state.bgIdx);

  const fgHex = ColorLab.simulateCvd(state.colors[state.fgIdx].hex, state.cvd);
  const bgHex = ColorLab.simulateCvd(state.colors[state.bgIdx].hex, state.cvd);
  const ratio = ColorLab.contrastRatio(fgHex, bgHex);
  const grade = ColorLab.wcagGrade(ratio);

  const preview = el('contrastPreview');
  preview.style.backgroundColor = bgHex;
  preview.style.color = fgHex;
  el('contrastRatio').textContent = ratio.toFixed(2) + ' : 1';
  el('contrastSummary').textContent = grade === 'Fail' ? t('fail') : grade;

  const badges = el('wcagBadges');
  badges.replaceChildren();
  const checks = [
    [t('aaNormal'), ratio >= 4.5],
    [t('aaLarge'), ratio >= 3.0],
    [t('aaaNormal'), ratio >= 7.0],
    [t('aaaLarge'), ratio >= 4.5]
  ];
  for (const [label, ok] of checks) {
    const box = document.createElement('div');
    box.className = 'wcag-badge ' + (ok ? 'ok' : 'bad');
    const sm = document.createElement('small');
    sm.textContent = label;
    const st = document.createElement('strong');
    st.textContent = ok ? t('pass') : t('fail');
    box.append(sm, st);
    badges.append(box);
  }

  // Matrix (colors x colors)
  const matrix = el('contrastMatrix');
  const n = state.colors.length;
  matrix.style.gridTemplateColumns = `28px repeat(${n}, minmax(34px, 1fr))`;
  matrix.replaceChildren();
  const corner = document.createElement('span');
  matrix.append(corner);
  state.colors.forEach(c => {
    const head = document.createElement('span');
    head.className = 'matrix-head';
    head.style.backgroundColor = ColorLab.simulateCvd(c.hex, state.cvd);
    head.title = c.hex;
    matrix.append(head);
  });
  state.colors.forEach((rowC, rIdx) => {
    const rh = document.createElement('span');
    rh.className = 'matrix-head';
    rh.style.backgroundColor = ColorLab.simulateCvd(rowC.hex, state.cvd);
    rh.title = rowC.hex;
    matrix.append(rh);
    state.colors.forEach((colC, cIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const rHex = ColorLab.simulateCvd(rowC.hex, state.cvd);
      const cHex = ColorLab.simulateCvd(colC.hex, state.cvd);
      const rt = ColorLab.contrastRatio(rHex, cHex);
      const g = ColorLab.wcagGrade(rt);
      btn.className = 'matrix-cell' + (rIdx === cIdx ? ' diag' : '');
      btn.style.backgroundColor = cHex;
      btn.style.color = rHex;
      btn.textContent = rIdx === cIdx ? '·' : (g === 'Fail' ? rt.toFixed(1) : g);
      btn.title = `${rowC.hex} / ${colC.hex}: ${rt.toFixed(2)}:1`;
      btn.disabled = rIdx === cIdx;
      btn.onclick = () => {
        state.fgIdx = rIdx;
        state.bgIdx = cIdx;
        persistState();
        renderContrast();
      };
      matrix.append(btn);
    });
  });
}

function renderSaved() {
  const list = el('savedList');
  list.replaceChildren();
  if (!savedPalettes.length) {
    const empty = document.createElement('p');
    empty.className = 'saved-empty';
    empty.textContent = t('savedEmpty');
    list.append(empty);
    return;
  }
  savedPalettes.forEach(item => {
    const card = document.createElement('div');
    card.className = 'saved-item';
    const bar = document.createElement('div');
    bar.className = 'saved-bar';
    item.colors.forEach(hex => {
      const sp = document.createElement('span');
      sp.style.backgroundColor = hex;
      bar.append(sp);
    });
    const foot = document.createElement('div');
    foot.className = 'saved-item-foot';
    const title = document.createElement('strong');
    title.textContent = item.name;
    const btns = document.createElement('div');
    btns.className = 'saved-item-btns';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'btn-small';
    loadBtn.textContent = t('loadSaved');
    loadBtn.onclick = () => {
      pushUndo();
      state.colors = item.colors.map(hex => ({ hex, locked: false, ratio: null, x: null, y: null }));
      const [fg, bg] = pickBestPairIndices(state.colors);
      state.fgIdx = fg;
      state.bgIdx = bg;
      state.activeIdx = 0;
      persistState();
      renderAll();
    };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-small';
    delBtn.textContent = t('deleteSaved');
    delBtn.onclick = () => {
      savedPalettes = savedPalettes.filter(p => p.id !== item.id);
      writeJson(SAVED_KEY, savedPalettes);
      renderSaved();
      showToast(t('deletedToast'));
    };

    btns.append(loadBtn, delBtn);
    foot.append(title, btns);
    card.append(bar, foot);
    list.append(card);
  });
}

function getExportCode() {
  const bundle = ColorLab.buildExports(state.colors, 'palette');
  if (state.exportFmt === 'tailwind') return bundle.tailwindV4;
  if (state.exportFmt === 'scss') return bundle.scss;
  if (state.exportFmt === 'json') return bundle.json;
  if (state.exportFmt === 'svg') return bundle.svg;
  return bundle.css;
}

function renderExportDialog() {
  for (const btn of document.querySelectorAll('#exportTabs .tab-btn')) {
    const active = btn.dataset.fmt === state.exportFmt;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  }
  el('exportCode').textContent = getExportCode();
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPngCard() {
  const w = 1600, h = 900;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fffef9';
  ctx.fillRect(0, 0, w, h);

  const pad = 64;
  const topY = 124;
  const barH = 560;
  const gap = 16;
  const n = state.colors.length;
  const sw = (w - pad * 2 - gap * (n - 1)) / n;

  ctx.fillStyle = '#1f2421';
  ctx.font = '700 36px system-ui, sans-serif';
  ctx.fillText(t('appTitle'), pad, 82);
  ctx.fillStyle = '#656c67';
  ctx.font = '400 22px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(RELEASE + ' · by TaiOne', w - pad, 82);
  ctx.textAlign = 'left';

  state.colors.forEach((s, i) => {
    const x = pad + i * (sw + gap);
    ctx.fillStyle = s.hex;
    ctx.beginPath();
    ctx.roundRect(x, topY, sw, barH, 18);
    ctx.fill();

    ctx.fillStyle = '#1f2421';
    ctx.font = '700 26px ui-monospace, monospace';
    ctx.fillText(s.hex, x + 6, topY + barH + 54);
    ctx.fillStyle = '#5a615c';
    ctx.font = '500 20px system-ui, sans-serif';
    ctx.fillText(colorLabel(s.hex) + (Number.isFinite(s.ratio) ? ` · ${s.ratio}%` : ''), x + 6, topY + barH + 90);
  });

  c.toBlob(blob => {
    if (blob) downloadBlob(blob, 'palette-studio.png');
  }, 'image/png');
}

function renderAll() {
  renderPalette();
  renderPresets();
  renderPins();
  renderContrast();
  renderSaved();
  if (exportDialog.open) renderExportDialog();
}

function translate() {
  const code = currentLang();
  const words = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = words.appTitle;
  language.options[0].textContent = words.auto;
  language.value = choice || 'auto';
  for (const [id, key] of [
    ['language', 'language'], ['help', 'help'], ['close', 'close'],
    ['closeExport', 'close'], ['undoBtn', 'undo'], ['redoBtn', 'redo'],
    ['swapBtn', 'swapColors']
  ]) {
    const node = el(id);
    if (node) {
      node.setAttribute('aria-label', words[key]);
      if (node.hasAttribute('title')) node.title = words[key];
    }
  }
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = words[node.dataset.text] || messages.en[node.dataset.text] || '';
  }
  const fb = el('feedback');
  if (fb) {
    const params = new URLSearchParams({ app: 'palette-extract', v: RELEASE, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }
  if (state.colors.length) renderAll();
}

// Wire controls
language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};
window.addEventListener('languagechange', () => { if (!choice) translate(); });

el('help').onclick = () => helpDialog.showModal();
el('generate').onclick = regeneratePalette;
el('uploadBtn').onclick = () => el('fileInput').click();
el('fileInput').onchange = e => {
  const file = e.target.files?.[0];
  if (file) loadImageFile(file);
  e.target.value = '';
};

el('harmony').onchange = e => {
  state.harmony = e.target.value;
  persistState();
  regeneratePalette();
};
el('colorCount').onchange = e => {
  const next = Number(e.target.value);
  if (sampleBuffer && !state.photoHidden) {
    extractPaletteFromBuffer(true);
  } else {
    resizePalette(next);
  }
};
el('colorFormat').onchange = e => {
  state.format = e.target.value;
  persistState();
  renderPalette();
};
el('cvdMode').onchange = e => {
  state.cvd = e.target.value;
  persistState();
  renderPalette();
  renderContrast();
};

el('undoBtn').onclick = () => {
  if (!historyPast.length) return;
  historyFuture.push(cloneColors(state.colors));
  state.colors = historyPast.pop();
  state.activeIdx = Math.min(state.activeIdx, state.colors.length - 1);
  persistState();
  renderAll();
};
el('redoBtn').onclick = () => {
  if (!historyFuture.length) return;
  historyPast.push(cloneColors(state.colors));
  state.colors = historyFuture.pop();
  state.activeIdx = Math.min(state.activeIdx, state.colors.length - 1);
  persistState();
  renderAll();
};

el('saveBtn').onclick = () => {
  const label = state.hasCustomImage
    ? t('defaultPaletteName') + ' #' + (savedPalettes.length + 1)
    : t({ kyoto: 'presetKyoto', amalfi: 'presetAmalfi', nordic: 'presetNordic', terracotta: 'presetTerracotta' }[state.presetId] || 'defaultPaletteName') + ' · ' + (savedPalettes.length + 1);
  savedPalettes.unshift({
    id: 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name: label,
    colors: state.colors.map(c => c.hex),
    createdAt: new Date().toISOString()
  });
  savedPalettes = savedPalettes.slice(0, MAX_SAVED);
  writeJson(SAVED_KEY, savedPalettes);
  renderSaved();
  showToast(t('savedToast'));
};

el('shareBtn').onclick = () => {
  const hexes = state.colors.map(c => c.hex.slice(1).toLowerCase()).join('-');
  const shareUrl = location.origin !== 'null'
    ? location.origin + location.pathname + '#c=' + hexes
    : '#c=' + hexes;
  if (location.protocol !== 'file:') {
    try { history.replaceState(null, '', location.pathname + location.search + '#c=' + hexes); } catch {}
  }
  copyText(shareUrl, t('shareCopied'));
};

el('exportBtn').onclick = () => {
  renderExportDialog();
  exportDialog.showModal();
};
for (const btn of document.querySelectorAll('#exportTabs .tab-btn')) {
  btn.onclick = () => {
    state.exportFmt = btn.dataset.fmt;
    persistState();
    renderExportDialog();
  };
}
el('copyExportBtn').onclick = () => copyText(getExportCode());
el('downloadSvgBtn').onclick = () => {
  const svg = ColorLab.buildExports(state.colors, 'palette').svg;
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), 'palette-studio.svg');
};
el('downloadPngBtn').onclick = downloadPngCard;

el('fgSelect').onchange = e => {
  state.fgIdx = Number(e.target.value) || 0;
  persistState();
  renderContrast();
};
el('bgSelect').onchange = e => {
  state.bgIdx = Number(e.target.value) || 0;
  persistState();
  renderContrast();
};
el('swapBtn').onclick = () => {
  const tmp = state.fgIdx;
  state.fgIdx = state.bgIdx;
  state.bgIdx = tmp;
  persistState();
  renderContrast();
};

el('reextractBtn').onclick = () => {
  if (!sampleBuffer) loadPreset(state.presetId, true, true);
  else extractPaletteFromBuffer(true);
};
el('togglePhotoBtn').onclick = () => {
  state.photoHidden = !state.photoHidden;
  persistState();
  renderPins();
};
el('resetPresetBtn').onclick = () => {
  state.colors.forEach(c => { c.locked = false; });
  el('colorCount').value = '5';
  state.harmony = 'auto';
  state.cvd = 'none';
  state.photoHidden = false;
  loadPreset('kyoto', true, true);
};

// Direct click/drag on canvas updates the active swatch
el('dropZone').addEventListener('pointerdown', e => {
  if (e.target.closest('.pin')) return;
  if (!sampleBuffer) return;
  pushUndo();
  const idx = ColorLab.clamp(state.activeIdx, 0, state.colors.length - 1);
  updatePinFromClient(e.clientX, e.clientY, idx);
  persistState();
});

// Drag & Drop image files onto dropZone
const dropZone = el('dropZone');
dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file) loadImageFile(file);
});

// Paste image anywhere
document.addEventListener('paste', e => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) { loadImageFile(file); e.preventDefault(); return; }
    }
  }
});

// Saved JSON backup & restore
el('backupExportBtn').onclick = () => {
  const payload = {
    app: 'palette-extract',
    version: RELEASE,
    exportedAt: new Date().toISOString(),
    active: state.colors,
    saved: savedPalettes
  };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'palette-studio-backup.json');
};
el('backupImportBtn').onclick = () => el('backupInput').click();
el('backupInput').onchange = async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : parsed?.saved;
    const restored = sanitizeSaved(list);
    if (!restored.length && !Array.isArray(list)) throw Error('invalid');
    savedPalettes = restored;
    writeJson(SAVED_KEY, savedPalettes);
    const active = sanitizeColors(parsed?.active);
    if (active) {
      pushUndo();
      state.colors = active;
      const [fg, bg] = pickBestPairIndices(active);
      state.fgIdx = fg;
      state.bgIdx = bg;
      persistState();
    }
    renderAll();
    showToast(t('importedToast'));
  } catch {
    showToast(t('importFailed'));
  }
};

// Keyboard shortcuts: Space (generate), Ctrl/Cmd+Z (undo), Ctrl/Cmd+Shift+Z (redo)
document.addEventListener('keydown', e => {
  if (helpDialog.open || exportDialog.open) return;
  const tag = e.target?.tagName;
  const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inField) {
    e.preventDefault();
    if (e.shiftKey) el('redoBtn').click();
    else el('undoBtn').click();
    return;
  }
  if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey && !inField && tag !== 'BUTTON' && tag !== 'A') {
    e.preventDefault();
    regeneratePalette();
  }
});

// Boot
function init() {
  savedPalettes = sanitizeSaved(readJson(SAVED_KEY, []));
  const stored = readJson(STATE_KEY, null);
  if (stored && typeof stored === 'object') {
    if (['auto', 'analogous', 'complementary', 'split', 'triadic', 'mono'].includes(stored.harmony)) state.harmony = stored.harmony;
    if (['hex', 'rgb', 'hsl', 'oklch'].includes(stored.format)) state.format = stored.format;
    if (['none', 'protanopia', 'deuteranopia', 'tritanopia', 'grayscale'].includes(stored.cvd)) state.cvd = stored.cvd;
    if (typeof stored.presetId === 'string' && ColorLab.PRESET_SCENES.some(p => p.id === stored.presetId)) state.presetId = stored.presetId;
    state.photoHidden = Boolean(stored.photoHidden);
  }
  const hashColors = parseHashPalette();
  const storedColors = sanitizeColors(stored?.colors);

  translate();
  loadPreset(state.presetId, false, false);

  if (hashColors) {
    state.colors = hashColors;
    const [fg, bg] = pickBestPairIndices(hashColors);
    state.fgIdx = fg;
    state.bgIdx = bg;
    renderAll();
  } else if (storedColors) {
    state.colors = storedColors;
    state.fgIdx = Number.isInteger(stored?.fgIdx) ? stored.fgIdx : 0;
    state.bgIdx = Number.isInteger(stored?.bgIdx) ? stored.bgIdx : storedColors.length - 1;
    renderAll();
  } else {
    el('colorCount').value = '5';
    extractPaletteFromBuffer(false);
  }
}

init();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
