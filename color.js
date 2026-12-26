'use strict';

// Pure front-end color science, image palette extraction (Modified Median-Cut + K-Means),
// WCAG 2.1 contrast calculation, color harmony generation, color-blindness simulation,
// procedural sample photographs, and code/SVG exporters.

const ColorLab = (() => {
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const mod = (n, m) => ((n % m) + m) % m;

  function rgbToHex(r, g, b) {
    const c = x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0');
    return ('#' + c(r) + c(g) + c(b)).toUpperCase();
  }

  function parseHex(input) {
    if (typeof input !== 'string') return null;
    const raw = input.trim().replace(/^#/, '');
    let hex = raw;
    if (/^[0-9a-f]{3}$/i.test(raw)) {
      hex = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
    } else if (!/^[0-9a-f]{6}$/i.test(raw)) {
      return null;
    }
    const n = parseInt(hex, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function normalizeHex(input) {
    const rgb = parseHex(input);
    return rgb ? rgbToHex(rgb.r, rgb.g, rgb.b) : null;
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
        case gn: h = (bn - rn) / d + 2; break;
        default: h = (rn - gn) / d + 4; break;
      }
      h *= 60;
    }
    return { h: mod(Math.round(h), 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function hslToRgb(h, s, l) {
    const hn = mod(h, 360) / 360;
    const sn = clamp(s, 0, 100) / 100;
    const ln = clamp(l, 0, 100) / 100;
    if (sn === 0) {
      const v = Math.round(ln * 255);
      return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
      let tn = t;
      if (tn < 0) tn += 1;
      if (tn > 1) tn -= 1;
      if (tn < 1 / 6) return p + (q - p) * 6 * tn;
      if (tn < 1 / 2) return q;
      if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
      return p;
    };
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    const p = 2 * ln - q;
    return {
      r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, hn) * 255),
      b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
    };
  }

  function hslToHex(h, s, l) {
    const { r, g, b } = hslToRgb(h, s, l);
    return rgbToHex(r, g, b);
  }

  function srgbToLinear(c) {
    const v = clamp(c, 0, 255) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(v) {
    const c = clamp(v, 0, 1);
    return c <= 0.0031308 ? c * 12.92 * 255 : (1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;
  }

  // Perceptually uniform OKLab for clustering and color distance.
  function rgbToOklab(r, g, b) {
    const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b);
    const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
    const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
    const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;
    const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
    return {
      L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
      a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
      b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
    };
  }

  function rgbToOklch(r, g, b) {
    const { L, a, b: bb } = rgbToOklab(r, g, b);
    const C = Math.sqrt(a * a + bb * bb);
    const H = mod(Math.atan2(bb, a) * (180 / Math.PI), 360);
    return {
      l: Math.round(L * 1000) / 10,
      c: Math.round(C * 1000) / 1000,
      h: C < 0.004 ? 0 : Math.round(H)
    };
  }

  function labDistSq(p, q) {
    const dL = p.L - q.L, da = p.a - q.a, db = p.b - q.b;
    return dL * dL + da * da + db * db;
  }

  function relativeLuminance(r, g, b) {
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  }

  function contrastRatio(hexA, hexB) {
    const a = parseHex(hexA), b = parseHex(hexB);
    if (!a || !b) return 1;
    const la = relativeLuminance(a.r, a.g, a.b);
    const lb = relativeLuminance(b.r, b.g, b.b);
    const hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  function bestTextColor(hex) {
    const dark = '#161A18';
    const light = '#FAF9F5';
    return contrastRatio(hex, light) >= contrastRatio(hex, dark) ? light : dark;
  }

  function wcagGrade(ratio) {
    if (ratio >= 7) return 'AAA';
    if (ratio >= 4.5) return 'AA';
    if (ratio >= 3) return 'AA+';
    return 'Fail';
  }

  // Approximate color-vision deficiency simulation in linear RGB (Viénot/Brettel-inspired matrices).
  const CVD_MATRICES = {
    none: null,
    protanopia: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998]
    ],
    deuteranopia: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.011820, 0.042940, 0.968881]
    ],
    tritanopia: [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.303900]
    ]
  };

  function simulateCvd(hex, mode) {
    if (!mode || mode === 'none') return normalizeHex(hex) || '#000000';
    const rgb = parseHex(hex);
    if (!rgb) return '#000000';
    if (mode === 'grayscale') {
      const y = linearToSrgb(relativeLuminance(rgb.r, rgb.g, rgb.b));
      return rgbToHex(y, y, y);
    }
    const m = CVD_MATRICES[mode];
    if (!m) return rgbToHex(rgb.r, rgb.g, rgb.b);
    const lr = srgbToLinear(rgb.r), lg = srgbToLinear(rgb.g), lb = srgbToLinear(rgb.b);
    const nr = m[0][0] * lr + m[0][1] * lg + m[0][2] * lb;
    const ng = m[1][0] * lr + m[1][1] * lg + m[1][2] * lb;
    const nb = m[2][0] * lr + m[2][1] * lg + m[2][2] * lb;
    return rgbToHex(linearToSrgb(nr), linearToSrgb(ng), linearToSrgb(nb));
  }

  function formatColor(hex, fmt) {
    const rgb = parseHex(hex);
    if (!rgb) return hex;
    if (fmt === 'rgb') return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
    if (fmt === 'hsl') {
      const h = rgbToHsl(rgb.r, rgb.g, rgb.b);
      return `hsl(${h.h}, ${h.s}%, ${h.l}%)`;
    }
    if (fmt === 'oklch') {
      const o = rgbToOklch(rgb.r, rgb.g, rgb.b);
      return `oklch(${o.l}% ${o.c} ${o.h})`;
    }
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }

  // Human-readable color family key (translated in locales.js or used as clean CSS token name).
  function colorNameKey(hex) {
    const rgb = parseHex(hex);
    if (!rgb) return 'neutral';
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (l >= 93) return 'ivory';
    if (l <= 13) return 'charcoal';
    if (s <= 11) {
      if (l > 72) return 'mist';
      if (l > 42) return 'stone';
      return 'slate';
    }
    if (h < 18 || h >= 342) return l > 72 ? 'blush' : l < 35 ? 'burgundy' : s > 42 ? 'terracotta' : 'rose';
    if (h < 42) return l > 72 ? 'sand' : l < 38 ? 'espresso' : 'amber';
    if (h < 68) return l > 72 ? 'cream' : l < 42 ? 'olive' : 'ochre';
    if (h < 150) return l > 74 ? 'mint' : l < 35 ? 'pine' : 'sage';
    if (h < 195) return l > 74 ? 'frost' : l < 36 ? 'teal' : 'lagoon';
    if (h < 252) return l > 74 ? 'sky' : l < 35 ? 'navy' : 'cobalt';
    if (h < 292) return l > 74 ? 'lavender' : l < 36 ? 'plum' : 'indigo';
    return l > 74 ? 'petal' : l < 36 ? 'wine' : 'mauve';
  }

  // Extract k representative colors from RGBA pixel buffer (already downsampled <= 320px).
  // Returns [{ hex, ratio, x, y }] where x, y are normalized [0..1] pin coordinates in the source image.
  function extractFromPixels(data, width, height, count, lockedHexes = []) {
    const k = clamp(Math.round(count), 3, 8);
    const totalPixels = width * height;
    const stride = Math.max(1, Math.floor(Math.sqrt(totalPixels / 3200)));
    const samples = [];
    for (let y = 0; y < height; y += stride) {
      for (let x = 0; x < width; x += stride) {
        const i = (y * width + x) * 4;
        const a = data[i + 3];
        if (a < 180) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const lab = rgbToOklab(r, g, b);
        const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
        // Gentle weight boost for chromatic pixels so subtle accents aren't drowned by white walls.
        const weight = 1 + Math.min(chroma * 4.2, 1.35);
        samples.push({ r, g, b, L: lab.L, a: lab.a, bb: lab.b, w: weight, x: (x + 0.5) / width, y: (y + 0.5) / height });
      }
    }
    if (!samples.length) {
      return generateHarmony('auto', k).map((hex, i) => ({
        hex, ratio: Math.round(100 / k), x: (i + 0.5) / k, y: 0.5
      }));
    }

    const needCount = Math.max(1, k - lockedHexes.length);
    const lockedLabs = lockedHexes.map(h => parseHex(h)).filter(Boolean).map(c => rgbToOklab(c.r, c.g, c.b));
    // Over-sample candidate clusters so we can deduplicate near-locked colors and pick the best spread.
    const poolSize = Math.min(Math.max(needCount + lockedLabs.length + 3, 6), 12);

    // Modified Median-Cut initialization on RGB/OKLab spread
    let buckets = [samples];
    while (buckets.length < poolSize) {
      let splitIdx = -1, bestScore = -1, bestAxis = 'r';
      for (let bi = 0; bi < buckets.length; bi++) {
        const box = buckets[bi];
        if (box.length < 4) continue;
        let minL = 1, maxL = 0, minA = 1, maxA = -1, minB = 1, maxB = -1;
        for (const p of box) {
          if (p.L < minL) minL = p.L; if (p.L > maxL) maxL = p.L;
          if (p.a < minA) minA = p.a; if (p.a > maxA) maxA = p.a;
          if (p.bb < minB) minB = p.bb; if (p.bb > maxB) maxB = p.bb;
        }
        const dL = (maxL - minL) * 1.15;
        const dA = (maxA - minA) * 1.6;
        const dB = (maxB - minB) * 1.6;
        const range = Math.max(dL, dA, dB);
        const score = range * Math.sqrt(box.length);
        if (score > bestScore) {
          bestScore = score;
          splitIdx = bi;
          bestAxis = dL >= dA && dL >= dB ? 'L' : dA >= dB ? 'a' : 'bb';
        }
      }
      if (splitIdx === -1) break;
      const box = buckets.splice(splitIdx, 1)[0];
      box.sort((p, q) => p[bestAxis] - q[bestAxis]);
      const mid = box.length >> 1;
      buckets.push(box.slice(0, mid), box.slice(mid));
    }

    let centers = buckets.map(box => {
      let sL = 0, sA = 0, sB = 0, sW = 0;
      for (const p of box) {
        sL += p.L * p.w; sA += p.a * p.w; sB += p.bb * p.w; sW += p.w;
      }
      return { L: sL / sW, a: sA / sW, b: sB / sW };
    });

    // 6 iterations of weighted K-Means in OKLab
    const assign = new Int32Array(samples.length);
    for (let iter = 0; iter < 6; iter++) {
      const sums = centers.map(() => ({ L: 0, a: 0, b: 0, w: 0 }));
      for (let si = 0; si < samples.length; si++) {
        const p = samples[si];
        let best = 0, bestD = Infinity;
        for (let ci = 0; ci < centers.length; ci++) {
          const c = centers[ci];
          const dL = p.L - c.L, da = p.a - c.a, db = p.bb - c.b;
          const d = dL * dL + da * da + db * db;
          if (d < bestD) { bestD = d; best = ci; }
        }
        assign[si] = best;
        const s = sums[best];
        s.L += p.L * p.w; s.a += p.a * p.w; s.b += p.bb * p.w; s.w += p.w;
      }
      for (let ci = 0; ci < centers.length; ci++) {
        if (sums[ci].w > 0) {
          centers[ci] = { L: sums[ci].L / sums[ci].w, a: sums[ci].a / sums[ci].w, b: sums[ci].b / sums[ci].w };
        }
      }
    }

    // Aggregate RGB, unweighted area, and closest representative pixel coordinate per cluster
    const stats = centers.map(() => ({ r: 0, g: 0, b: 0, count: 0, weight: 0, bestD: Infinity, px: 0.5, py: 0.5, pr: 0, pg: 0, pb: 0 }));
    for (let si = 0; si < samples.length; si++) {
      const ci = assign[si];
      const p = samples[si];
      const c = centers[ci];
      const st = stats[ci];
      st.r += p.r; st.g += p.g; st.b += p.b;
      st.count += 1;
      st.weight += p.w;
      const d = (p.L - c.L) ** 2 + (p.a - c.a) ** 2 + (p.bb - c.b) ** 2;
      if (d < st.bestD) {
        st.bestD = d; st.px = p.x; st.py = p.y; st.pr = p.r; st.pg = p.g; st.pb = p.b;
      }
    }

    const candidates = stats
      .filter(st => st.count > 0)
      .map(st => {
        const r = st.r / st.count, g = st.g / st.count, b = st.b / st.count;
        const lab = rgbToOklab(r, g, b);
        const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
        return {
          r, g, b, lab,
          hex: rgbToHex(r, g, b),
          count: st.count,
          score: (st.count / samples.length) * (0.7 + Math.min(chroma * 5, 1.4)),
          x: clamp(st.px, 0.04, 0.96),
          y: clamp(st.py, 0.04, 0.96)
        };
      })
      .sort((a, b) => b.score - a.score);

    // Greedily pick distinct colors avoiding already chosen and locked colors
    const chosen = [];
    for (const minDistSq of [0.016, 0.008, 0.003, 0]) {
      for (const cand of candidates) {
        if (chosen.length >= needCount) break;
        if (chosen.includes(cand)) continue;
        const tooCloseLocked = lockedLabs.some(l => labDistSq(cand.lab, l) < minDistSq);
        const tooCloseChosen = chosen.some(c => labDistSq(cand.lab, c.lab) < minDistSq);
        if (!tooCloseLocked && !tooCloseChosen) chosen.push(cand);
      }
      if (chosen.length >= needCount) break;
    }

    // Pad with slight tonal variations if image is nearly solid color
    while (chosen.length < needCount) {
      const base = chosen[chosen.length % Math.max(1, chosen.length)] || candidates[0];
      const hsl = rgbToHsl(base.r, base.g, base.b);
      const shift = chosen.length % 2 === 0 ? 18 : -18;
      const l = clamp(hsl.l + shift * (1 + Math.floor(chosen.length / 2) * 0.4), 12, 92);
      const hex = hslToHex(hsl.h, Math.max(8, hsl.s - 6), l);
      const rgb = parseHex(hex);
      chosen.push({
        r: rgb.r, g: rgb.g, b: rgb.b, lab: rgbToOklab(rgb.r, rgb.g, rgb.b),
        hex, count: 1, x: clamp(0.15 + chosen.length * 0.14, 0.08, 0.92), y: 0.5
      });
    }

    // Sort extracted palette by lightness (deep anchor -> airy highlight) for a refined studio presentation
    chosen.sort((a, b) => a.lab.L - b.lab.L);
    const totalCount = chosen.reduce((s, c) => s + c.count, 0) || 1;
    let remainingPct = 100;
    return chosen.map((c, idx) => {
      const pct = idx === chosen.length - 1 ? remainingPct : Math.max(1, Math.round((c.count / totalCount) * 100));
      remainingPct = Math.max(0, remainingPct - pct);
      return { hex: c.hex, ratio: pct, x: c.x, y: c.y };
    });
  }

  // Generate harmonious palette of length k using anchor color (if provided) and harmony rule.
  function generateHarmony(mode, count, anchorHex = null) {
    const k = clamp(Math.round(count), 3, 8);
    let baseH, baseS, baseL;
    if (anchorHex) {
      const rgb = parseHex(anchorHex);
      if (rgb) {
        const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
        baseH = hsl.h; baseS = hsl.s; baseL = hsl.l;
      }
    }
    if (baseH === undefined) {
      baseH = Math.floor(Math.random() * 360);
      baseS = 38 + Math.floor(Math.random() * 34); // tasteful, realistic saturation
      baseL = 36 + Math.floor(Math.random() * 22);
    }

    const activeMode = mode === 'auto'
      ? ['analogous', 'split', 'triadic', 'complementary', 'mono'][Math.floor(Math.random() * 5)]
      : mode;

    const hues = [];
    const sats = [];
    const lums = [];

    // Spread lightness tastefully so the palette always includes dark ink + mid accent + airy surface
    const spreadL = (idx, total) => {
      if (total === 1) return baseL;
      const minL = 18 + Math.floor(Math.random() * 7);
      const maxL = 86 + Math.floor(Math.random() * 7);
      const t = idx / (total - 1);
      return clamp(Math.round(minL + t * (maxL - minL) + (Math.random() - 0.5) * 6), 12, 94);
    };

    for (let i = 0; i < k; i++) {
      const offset = i - Math.floor(k / 2);
      if (activeMode === 'mono') {
        hues.push(mod(baseH + (Math.random() - 0.5) * 8, 360));
        sats.push(clamp(baseS - Math.abs(offset) * 5 + (i === 0 ? 6 : 0), 8, 76));
        lums.push(spreadL(i, k));
      } else if (activeMode === 'analogous') {
        const step = Math.min(34, Math.max(18, 120 / k));
        hues.push(mod(baseH + offset * step, 360));
        sats.push(clamp(baseS + (Math.random() - 0.5) * 20 - (i === k - 1 ? 14 : 0), 14, 78));
        lums.push(spreadL(i, k));
      } else if (activeMode === 'complementary') {
        const opp = mod(baseH + 180, 360);
        const h = i < Math.ceil(k * 0.6) ? baseH + (i - 1) * 9 : opp + (i - Math.ceil(k * 0.6)) * 12;
        hues.push(mod(h, 360));
        sats.push(clamp(baseS + (i === Math.floor(k / 2) ? 10 : -8) + (Math.random() - 0.5) * 16, 12, 78));
        lums.push(spreadL(i, k));
      } else if (activeMode === 'split') {
        const anchors = [baseH, mod(baseH + 150, 360), mod(baseH + 210, 360)];
        hues.push(mod(anchors[i % 3] + Math.floor(i / 3) * 10, 360));
        sats.push(clamp(baseS + (Math.random() - 0.5) * 18 - (i === k - 1 ? 18 : 0), 12, 78));
        lums.push(spreadL(i, k));
      } else { // triadic
        const anchors = [baseH, mod(baseH + 120, 360), mod(baseH + 240, 360)];
        hues.push(mod(anchors[i % 3] + Math.floor(i / 3) * 12, 360));
        sats.push(clamp(baseS + (Math.random() - 0.5) * 22 - (i === k - 1 ? 16 : 0), 12, 76));
        lums.push(spreadL(i, k));
      }
    }

    return hues.map((h, i) => hslToHex(h, sats[i], lums[i]));
  }

  // Procedural high-taste sample photography scenes painted onto a Canvas (zero external URLs, instant offline).
  const PRESET_SCENES = [
    {
      id: 'kyoto',
      titleEn: 'Kyoto Dawn',
      titleZh: '京都晨光',
      defaultPalette: ['#243430', '#5A6D5E', '#B87A5A', '#DFB68E', '#F2E7D5']
    },
    {
      id: 'amalfi',
      titleEn: 'Amalfi Coast',
      titleZh: '阿瑪菲海岸',
      defaultPalette: ['#1B3C59', '#3D7A99', '#D6B88C', '#CE6B4F', '#F3EFE6']
    },
    {
      id: 'nordic',
      titleEn: 'Nordic Pine',
      titleZh: '北歐松林',
      defaultPalette: ['#1C2B27', '#355248', '#6B8575', '#C2B39B', '#ECEAE1']
    },
    {
      id: 'terracotta',
      titleEn: 'Terracotta Studio',
      titleZh: '赤陶工坊',
      defaultPalette: ['#3A2823', '#8C4533', '#C97B57', '#DFC0A3', '#F5EFE7']
    }
  ];

  function drawPresetScene(canvas, id) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    if (id === 'kyoto') {
      // Soft misty dawn sky over cedar silhouettes and wooden vermilion eaves
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
      sky.addColorStop(0, '#D6C7B2');
      sky.addColorStop(0.55, '#E9CBB0');
      sky.addColorStop(1, '#F2E7D5');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      // Sun disc
      ctx.fillStyle = '#F7EFE1';
      ctx.beginPath(); ctx.arc(w * 0.68, h * 0.30, h * 0.13, 0, Math.PI * 2); ctx.fill();
      // Distant misty ridge
      ctx.fillStyle = '#7E8C7D';
      ctx.beginPath(); ctx.moveTo(0, h * 0.56); ctx.quadraticCurveTo(w * 0.25, h * 0.38, w * 0.54, h * 0.52);
      ctx.quadraticCurveTo(w * 0.78, h * 0.60, w, h * 0.44); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      // Mid pine hills
      ctx.fillStyle = '#536757';
      ctx.beginPath(); ctx.moveTo(0, h * 0.66); ctx.quadraticCurveTo(w * 0.32, h * 0.52, w * 0.66, h * 0.68);
      ctx.quadraticCurveTo(w * 0.85, h * 0.72, w, h * 0.60); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      // Terracotta torii / cedar beam accent
      ctx.fillStyle = '#B87250';
      ctx.fillRect(w * 0.14, h * 0.56, w * 0.30, h * 0.045);
      ctx.fillRect(w * 0.17, h * 0.64, w * 0.24, h * 0.032);
      ctx.fillRect(w * 0.19, h * 0.59, w * 0.032, h * 0.36);
      ctx.fillRect(w * 0.355, h * 0.59, w * 0.032, h * 0.36);
      // Deep foreground foliage
      ctx.fillStyle = '#243430';
      ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.quadraticCurveTo(w * 0.22, h * 0.70, w * 0.48, h * 0.84);
      ctx.quadraticCurveTo(w * 0.78, h * 0.72, w, h * 0.80); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      // Warm stone lanterns / reflections
      ctx.fillStyle = '#DFB68E';
      ctx.beginPath(); ctx.ellipse(w * 0.68, h * 0.78, w * 0.09, h * 0.025, 0, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'amalfi') {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.45);
      sky.addColorStop(0, '#D9E5EC'); sky.addColorStop(1, '#F3EFE6');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      // Mediterranean sea bands
      const sea = ctx.createLinearGradient(0, h * 0.42, 0, h);
      sea.addColorStop(0, '#3D7A99'); sea.addColorStop(0.55, '#25587B'); sea.addColorStop(1, '#1B3C59');
      ctx.fillStyle = sea; ctx.fillRect(0, h * 0.42, w, h * 0.58);
      // Sun shimmer
      ctx.fillStyle = 'rgba(243,239,230,0.45)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(w * (0.58 - i * 0.02), h * (0.48 + i * 0.055), w * (0.14 + i * 0.03), h * 0.015);
      }
      // Coastal cliff & limestone village blocks
      ctx.fillStyle = '#D6B88C';
      ctx.beginPath(); ctx.moveTo(0, h * 0.16); ctx.lineTo(w * 0.36, h * 0.28); ctx.lineTo(w * 0.48, h * 0.68);
      ctx.lineTo(0, h * 0.76); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#CE6B4F';
      ctx.fillRect(w * 0.06, h * 0.36, w * 0.16, h * 0.15);
      ctx.fillRect(w * 0.20, h * 0.48, w * 0.14, h * 0.13);
      ctx.fillStyle = '#F3EFE6';
      ctx.fillRect(w * 0.12, h * 0.28, w * 0.11, h * 0.10);
      ctx.fillRect(w * 0.25, h * 0.39, w * 0.11, h * 0.11);
      // Terrace olive band
      ctx.fillStyle = '#4B6B4F';
      ctx.beginPath(); ctx.ellipse(w * 0.12, h * 0.62, w * 0.15, h * 0.08, -0.1, 0, Math.PI * 2); ctx.fill();
      // White sail
      ctx.fillStyle = '#FAF8F4';
      ctx.beginPath(); ctx.moveTo(w * 0.76, h * 0.56); ctx.lineTo(w * 0.76, h * 0.33); ctx.lineTo(w * 0.85, h * 0.56); ctx.closePath(); ctx.fill();
    } else if (id === 'nordic') {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
      sky.addColorStop(0, '#DCDAD0'); sky.addColorStop(1, '#ECEAE1');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      // Quiet foggy fjord peaks
      ctx.fillStyle = '#8FA094';
      ctx.beginPath(); ctx.moveTo(0, h * 0.48); ctx.lineTo(w * 0.28, h * 0.24); ctx.lineTo(w * 0.56, h * 0.50);
      ctx.lineTo(w * 0.82, h * 0.28); ctx.lineTo(w, h * 0.46); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      // Mid spruce ridge
      ctx.fillStyle = '#536D60';
      ctx.fillRect(0, h * 0.58, w, h * 0.42);
      // Cabin roof (warm timber/sand contrast)
      ctx.fillStyle = '#C2B39B';
      ctx.fillRect(w * 0.56, h * 0.54, w * 0.17, h * 0.15);
      ctx.fillStyle = '#355248';
      ctx.beginPath(); ctx.moveTo(w * 0.54, h * 0.55); ctx.lineTo(w * 0.645, h * 0.45); ctx.lineTo(w * 0.75, h * 0.55); ctx.closePath(); ctx.fill();
      // Stylized architectural pine trunks & canopies
      const trees = [
        [0.10, 0.28, 0.14, '#1C2B27'],
        [0.24, 0.36, 0.13, '#2D483F'],
        [0.40, 0.42, 0.11, '#355248'],
        [0.86, 0.30, 0.14, '#1C2B27']
      ];
      for (const [tx, ty, tw, col] of trees) {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(w * tx, h * ty); ctx.lineTo(w * (tx - tw / 2), h * 0.90);
        ctx.lineTo(w * (tx + tw / 2), h * 0.90); ctx.closePath(); ctx.fill();
      }
      // Misty lake reflection
      ctx.fillStyle = '#C7CFC8';
      ctx.fillRect(0, h * 0.78, w, h * 0.22);
      ctx.fillStyle = '#6B8575';
      ctx.fillRect(w * 0.08, h * 0.84, w * 0.84, h * 0.035);
    } else {
      // Terracotta ceramic still life with sunlit plaster wall
      const wall = ctx.createLinearGradient(0, 0, w, h);
      wall.addColorStop(0, '#F5EFE7'); wall.addColorStop(1, '#E6D6C2');
      ctx.fillStyle = wall; ctx.fillRect(0, 0, w, h);
      // Warm diagonal sun patch
      ctx.fillStyle = '#DFC0A3';
      ctx.beginPath(); ctx.moveTo(w * 0.42, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.72); ctx.lineTo(w * 0.22, h * 0.72); ctx.closePath(); ctx.fill();
      // Linen table surface
      ctx.fillStyle = '#D5BC9F';
      ctx.fillRect(0, h * 0.68, w, h * 0.32);
      // Tall terracotta vessel
      ctx.fillStyle = '#B86646';
      ctx.beginPath(); ctx.roundRect(w * 0.24, h * 0.24, w * 0.22, h * 0.50, [w * 0.08, w * 0.08, w * 0.04, w * 0.04]); ctx.fill();
      ctx.fillStyle = '#C97B57';
      ctx.beginPath(); ctx.roundRect(w * 0.28, h * 0.16, w * 0.14, h * 0.11, w * 0.03); ctx.fill();
      // Deep clay amphora bowl
      ctx.fillStyle = '#8C4533';
      ctx.beginPath(); ctx.ellipse(w * 0.64, h * 0.62, w * 0.18, h * 0.16, 0, 0, Math.PI * 2); ctx.fill();
      // Espresso shadow ellipse & accent
      ctx.fillStyle = '#3A2823';
      ctx.beginPath(); ctx.ellipse(w * 0.48, h * 0.79, w * 0.34, h * 0.045, 0, 0, Math.PI * 2); ctx.fill();
      // Plaster arch shadow
      ctx.fillStyle = '#F7F3EC';
      ctx.beginPath(); ctx.arc(w * 0.80, h * 0.30, h * 0.12, 0, Math.PI * 2); ctx.fill();
    }
  }

  function buildExports(colors, prefix = 'palette') {
    const clean = colors.map(c => normalizeHex(c.hex) || '#000000');
    const css = `:root {\n${clean.map((h, i) => `  --color-${i + 1}: ${h};`).join('\n')}\n}`;
    const tailwindV4 = `@theme {\n${clean.map((h, i) => `  --color-${prefix}-${i + 1}: ${h};`).join('\n')}\n}`;
    const scss = clean.map((h, i) => `$color-${i + 1}: ${h};`).join('\n');
    const json = JSON.stringify({
      name: prefix,
      colors: colors.map((c, i) => {
        const hex = clean[i];
        return {
          token: `color-${i + 1}`,
          name: colorNameKey(hex),
          hex,
          rgb: formatColor(hex, 'rgb'),
          hsl: formatColor(hex, 'hsl'),
          oklch: formatColor(hex, 'oklch'),
          ...(Number.isFinite(c.ratio) ? { sharePercent: c.ratio } : {})
        };
      })
    }, null, 2);

    const w = 1000, h = 520, sw = w / clean.length;
    const rects = clean.map((hex, i) => {
      const text = bestTextColor(hex);
      const x = (i * sw).toFixed(1);
      return `<rect x="${x}" y="0" width="${(sw + 0.5).toFixed(1)}" height="${h - 92}" fill="${hex}"/>` +
        `<rect x="${x}" y="${h - 92}" width="${(sw + 0.5).toFixed(1)}" height="92" fill="#fffef9"/>` +
        `<text x="${(i * sw + sw / 2).toFixed(1)}" y="${h - 50}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="22" font-weight="600" fill="#1f2421">${hex}</text>` +
        `<text x="${(i * sw + sw / 2).toFixed(1)}" y="${h - 24}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" fill="#5e6560">${colorNameKey(hex)}</text>` +
        `<text x="${(i * sw + sw / 2).toFixed(1)}" y="${h - 118}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="${text}" opacity="0.72">${i + 1}</text>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${rects}</svg>`;
    return { css, tailwindV4, scss, json, svg };
  }

  return {
    clamp, rgbToHex, parseHex, normalizeHex, rgbToHsl, hslToRgb, hslToHex,
    rgbToOklab, rgbToOklch, relativeLuminance, contrastRatio, bestTextColor,
    wcagGrade, simulateCvd, formatColor, colorNameKey,
    extractFromPixels, generateHarmony, PRESET_SCENES, drawPresetScene, buildExports
  };
})();

if (typeof module !== 'undefined') module.exports = ColorLab;
