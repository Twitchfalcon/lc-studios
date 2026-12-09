// Motor Canvas 2D artesanal de Papel Recortado — Fatos em Papel
// Gera Thumbnails (16:9 e 9:16) e Banners YouTube (2048x1152) 100% client-side (local e GitHub Pages)

export const FP_COLORS = {
  paper: '#fffaf0',
  cream: '#f4ead8',
  ink: '#1f1d38',
  navy: '#252c4a',
  coral: '#ff5268',
  gold: '#ffd54a',
  sky: '#2fa8d8',
  mint: '#38c19e',
};

const THEMES = {
  night: { c1: '#1f2547', c2: '#2a3360', grainAlpha: 0.08 },
  day: { c1: '#bfe3ee', c2: '#9fd0e2', grainAlpha: 0.09 },
  cream: { c1: '#f4ead8', c2: '#eadbc0', grainAlpha: 0.11 },
  coral: { c1: '#c82b45', c2: '#df3d57', grainAlpha: 0.08 },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawSunburst(ctx, cx, cy, n, radius, c1, c2, w, h) {
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = c2;
  for (let i = 0; i < n; i += 2) {
    const a1 = (i / n) * Math.PI * 2;
    const a2 = ((i + 1) / n) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius);
    ctx.lineTo(cx + Math.cos(a2) * radius, cy + Math.sin(a2) * radius);
    ctx.closePath();
    ctx.fill();
  }
}

function drawPaperGrain(ctx, w, h, alpha = 0.09) {
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tctx = tile.getContext('2d');
  const img = tctx.createImageData(160, 160);
  const rand = mulberry32(7331);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rand() > 0.5 ? 255 : 24;
    img.data[i] = v;
    img.data[i + 1] = Math.max(0, v - 8);
    img.data[i + 2] = Math.max(0, v - 22);
    img.data[i + 3] = Math.round(rand() * 255 * alpha);
  }
  tctx.putImageData(img, 0, 0);
  const pat = ctx.createPattern(tile, 'repeat');
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function tornRectPath(ctx, x, y, w, h, jitter = 4.5, step = 12, seed = 42) {
  const rand = mulberry32(seed);
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let px = x + step; px < x + w; px += step) {
    ctx.lineTo(px, y + (rand() - 0.5) * jitter * 2);
  }
  ctx.lineTo(x + w, y);
  for (let py = y + step; py < y + h; py += step) {
    ctx.lineTo(x + w + (rand() - 0.5) * jitter * 2, py);
  }
  ctx.lineTo(x + w, y + h);
  for (let px = x + w - step; px > x; px -= step) {
    ctx.lineTo(px, y + h + (rand() - 0.5) * jitter * 2);
  }
  ctx.lineTo(x, y + h);
  for (let py = y + h - step; py > y; py -= step) {
    ctx.lineTo(x + (rand() - 0.5) * jitter * 2, py);
  }
  ctx.closePath();
}

function tornCirclePath(ctx, cx, cy, r, jitter = 4.2, segments = 68, seed = 101) {
  const rand = mulberry32(seed);
  ctx.beginPath();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const dr = (rand() - 0.5) * jitter * 2;
    const px = cx + Math.cos(a) * (r + dr);
    const py = cy + Math.sin(a) * (r + dr);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawTornLabel(ctx, cx, cy, w, h, fill, text, maxFs, textColor, rotDeg, seed = 13) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);

  // Sombra recortada
  ctx.save();
  ctx.translate(7, 10);
  tornRectPath(ctx, -w / 2 - 14, -h / 2 - 14, w + 28, h + 28, 5.5, 11, seed);
  ctx.fillStyle = 'rgba(31, 29, 56, 0.36)';
  ctx.fill();
  ctx.restore();

  // Borda branca rasgada
  tornRectPath(ctx, -w / 2 - 14, -h / 2 - 14, w + 28, h + 28, 5.5, 11, seed);
  ctx.fillStyle = FP_COLORS.paper;
  ctx.fill();

  // Miolo colorido
  tornRectPath(ctx, -w / 2, -h / 2, w, h, 3.2, 12, seed + 7);
  ctx.fillStyle = fill;
  ctx.fill();

  // Texto com auto-fit preciso via measureText
  const txt = String(text || '').trim();
  let fs = maxFs;
  ctx.font = `900 ${fs}px Figtree, "Arial Black", system-ui, sans-serif`;
  while (fs > 22 && ctx.measureText(txt).width > w * 0.9) {
    fs -= 2;
    ctx.font = `900 ${fs}px Figtree, "Arial Black", system-ui, sans-serif`;
  }
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, 0, fs * 0.04);

  ctx.restore();
}

function drawSparkle(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.28, -r * 0.28);
  ctx.lineTo(r, 0);
  ctx.lineTo(r * 0.28, r * 0.28);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.28, r * 0.28);
  ctx.lineTo(-r, 0);
  ctx.lineTo(-r * 0.28, -r * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMascot(ctx, x, y, scale, mood = 'wow') {
  const wow = mood === 'wow';
  const curious = mood === 'curious';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Sombra
  ctx.save();
  ctx.translate(6, 9);
  tornCirclePath(ctx, 0, 0, 105, 3.2, 56, 77);
  ctx.fillStyle = 'rgba(31,29,56,0.32)';
  ctx.fill();
  ctx.restore();

  // Corpo / cabeça marinho
  tornCirclePath(ctx, 0, 0, 105, 3.2, 56, 77);
  ctx.fillStyle = FP_COLORS.ink;
  ctx.fill();

  // Chapéu coral (copa + aba)
  ctx.save();
  ctx.fillStyle = FP_COLORS.coral;
  ctx.beginPath();
  ctx.moveTo(-60, -80);
  ctx.quadraticCurveTo(-54, -152, 0, -154);
  ctx.quadraticCurveTo(54, -152, 60, -80);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, -80, 90, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Faixa ouro do chapéu
  tornRectPath(ctx, -58, -97, 116, 15, 1.5, 10, 99);
  ctx.fillStyle = FP_COLORS.gold;
  ctx.fill();
  ctx.restore();

  // Olhos
  const eyeL = wow ? 24 : 21;
  const eyeR = curious ? 26 : eyeL;
  const pup = wow ? 6.5 : 9;
  ctx.fillStyle = FP_COLORS.paper;
  ctx.beginPath(); ctx.arc(-34, -12, eyeL, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(34, -12, eyeR, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = FP_COLORS.ink;
  ctx.beginPath(); ctx.arc(-30, -10, pup, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(38, -10, pup, 0, Math.PI * 2); ctx.fill();

  if (curious) {
    ctx.strokeStyle = FP_COLORS.gold;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(14, -44); ctx.quadraticCurveTo(36, -54, 54, -40); ctx.stroke();
  }

  // Bigode papel
  ctx.fillStyle = FP_COLORS.paper;
  ctx.beginPath();
  ctx.moveTo(-54, 34);
  ctx.quadraticCurveTo(-27, 16, 0, 34);
  ctx.quadraticCurveTo(27, 16, 54, 34);
  ctx.quadraticCurveTo(30, 62, 0, 48);
  ctx.quadraticCurveTo(-30, 62, -54, 34);
  ctx.closePath();
  ctx.fill();

  // Boca
  if (wow) {
    ctx.fillStyle = FP_COLORS.coral;
    ctx.beginPath();
    ctx.ellipse(0, 79, 16, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawBadge(ctx, x, y, text, color = FP_COLORS.sky, r = 56, rotDeg = 10) {
  if (!text) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);

  ctx.save();
  ctx.translate(5, 8);
  tornCirclePath(ctx, 0, 0, r + 11, 3.5, 44, 55);
  ctx.fillStyle = 'rgba(31,29,56,0.34)';
  ctx.fill();
  ctx.restore();

  tornCirclePath(ctx, 0, 0, r + 11, 3.5, 44, 55);
  ctx.fillStyle = FP_COLORS.paper;
  ctx.fill();

  tornCirclePath(ctx, 0, 0, r, 2.5, 40, 59);
  ctx.fillStyle = color;
  ctx.fill();

  let fs = Math.round(r * 1.12);
  ctx.font = `900 ${fs}px Figtree, "Arial Black", sans-serif`;
  while (fs > 18 && ctx.measureText(text).width > r * 1.65) {
    fs -= 2;
    ctx.font = `900 ${fs}px Figtree, "Arial Black", sans-serif`;
  }
  ctx.fillStyle = FP_COLORS.paper;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, fs * 0.04);
  ctx.restore();
}

function drawTornFrameCard(ctx, img, cx, cy, w, h, rotDeg = -4) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);

  // Sombra
  ctx.save();
  ctx.translate(10, 14);
  tornRectPath(ctx, -w / 2 - 18, -h / 2 - 18, w + 36, h + 36, 6, 12, 303);
  ctx.fillStyle = 'rgba(31,29,56,0.42)';
  ctx.fill();
  ctx.restore();

  // Moldura de papel rasgado
  tornRectPath(ctx, -w / 2 - 18, -h / 2 - 18, w + 36, h + 36, 6, 12, 303);
  ctx.fillStyle = FP_COLORS.paper;
  ctx.fill();

  // Recorte da imagem do episódio (cover)
  ctx.save();
  tornRectPath(ctx, -w / 2, -h / 2, w, h, 2.5, 14, 307);
  ctx.clip();
  const ir = img.width / img.height;
  const br = w / h;
  let dw = w, dh = h;
  if (ir > br) { dh = h; dw = h * ir; }
  else { dw = w; dh = w / ir; }
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  // Fita adesiva amarela no topo
  ctx.save();
  ctx.translate(0, -h / 2 - 14);
  ctx.rotate(-0.04);
  tornRectPath(ctx, -64, -18, 128, 36, 2.2, 9, 311);
  ctx.fillStyle = 'rgba(255, 213, 74, 0.92)';
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

export async function renderThumbnailToCanvas(canvas, opts = {}) {
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.load('900 48px Figtree'); } catch {}
  }
  const fmt = opts.fmt === '9x16' ? '9x16' : '16x9';
  const W = fmt === '16x9' ? 1280 : 1080;
  const H = fmt === '16x9' ? 720 : 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const th = THEMES[opts.theme] || THEMES.night;
  const line1 = String(opts.line1 || 'VOCÊ SABIA?').trim().toUpperCase();
  const line2 = String(opts.line2 || '').trim().toUpperCase();
  const tag = String(opts.tag || 'FATOS EM PAPEL').trim().toUpperCase();
  const badge = opts.badge === 'NONE' ? '' : String(opts.badge || '?!').trim().toUpperCase();
  const mood = opts.mood || 'wow';
  const frameImg = opts.frameSrc ? await loadImage(opts.frameSrc) : null;

  const rcx = fmt === '16x9' ? W * 0.24 : W * 0.5;
  const rcy = fmt === '16x9' ? H * 0.56 : H * 0.30;
  drawSunburst(ctx, rcx, rcy, 22, 2600, th.c1, th.c2, W, H);
  drawPaperGrain(ctx, W, H, th.grainAlpha);

  if (fmt === '16x9') {
    // Estrelas decorativas
    [[86, 86, 22, FP_COLORS.gold], [1204, 650, 20, FP_COLORS.gold], [620, 662, 18, FP_COLORS.mint], [58, 634, 20, FP_COLORS.coral]]
      .forEach(([x, y, r, c]) => drawSparkle(ctx, x, y, r, c));

    if (frameImg) {
      // Composição com Frame real do vídeo + mini mascote no canto!
      drawTornFrameCard(ctx, frameImg, 275, 368, 355, 560, -3.5);
      // Mini mascote selo sobreposto
      ctx.save();
      tornCirclePath(ctx, 438, 562, 92, 3.5, 44, 15);
      ctx.fillStyle = FP_COLORS.paper; ctx.fill();
      tornCirclePath(ctx, 438, 562, 82, 2.5, 40, 19);
      ctx.fillStyle = FP_COLORS.sky; ctx.fill();
      ctx.restore();
      drawMascot(ctx, 438, 574, 0.64, mood);
    } else {
      // Composição clássica com Mascote principal grande
      ctx.save();
      ctx.translate(6, 10);
      tornCirclePath(ctx, 265, 400, 232, 5.5, 64, 21);
      ctx.fillStyle = 'rgba(31,29,56,0.34)'; ctx.fill();
      ctx.restore();
      tornCirclePath(ctx, 265, 400, 232, 5.5, 64, 21);
      ctx.fillStyle = FP_COLORS.paper; ctx.fill();
      tornCirclePath(ctx, 265, 400, 212, 4, 60, 27);
      ctx.fillStyle = FP_COLORS.sky; ctx.fill();
      drawMascot(ctx, 265, 424, 1.66, mood);
    }

    // Etiquetas de texto (direita)
    drawTornLabel(ctx, 882, line2 ? 175 : 235, 630, 152, FP_COLORS.gold, line1, 86, FP_COLORS.ink, -2.5, 41);
    if (line2) {
      drawTornLabel(ctx, 892, 378, 640, 124, FP_COLORS.coral, line2, 56, FP_COLORS.paper, 2, 53);
    }
    if (tag) {
      drawTornLabel(ctx, 912, line2 ? 565 : 465, 470, 88, FP_COLORS.mint, tag, 44, FP_COLORS.ink, -1.5, 67);
    }
    if (badge) {
      drawBadge(ctx, 1178, line2 ? 250 : 305, badge, FP_COLORS.sky, 54, 10);
    }
  } else {
    // Formato 9:16 (1080x1920 — Shorts / Reels / TikTok)
    [[110, 150, 28, FP_COLORS.gold], [965, 220, 24, FP_COLORS.sky], [95, 1040, 24, FP_COLORS.coral], [975, 1030, 26, FP_COLORS.gold], [140, 1740, 22, FP_COLORS.mint]]
      .forEach(([x, y, r, c]) => drawSparkle(ctx, x, y, r, c));

    if (frameImg) {
      drawTornFrameCard(ctx, frameImg, 540, 560, 500, 740, -2.5);
      ctx.save();
      tornCirclePath(ctx, 810, 830, 128, 4.5, 48, 15);
      ctx.fillStyle = FP_COLORS.paper; ctx.fill();
      tornCirclePath(ctx, 810, 830, 114, 3.2, 44, 19);
      ctx.fillStyle = FP_COLORS.sky; ctx.fill();
      ctx.restore();
      drawMascot(ctx, 810, 846, 0.9, mood);
    } else {
      ctx.save();
      ctx.translate(8, 12);
      tornCirclePath(ctx, 540, 530, 326, 6.5, 72, 21);
      ctx.fillStyle = 'rgba(31,29,56,0.34)'; ctx.fill();
      ctx.restore();
      tornCirclePath(ctx, 540, 530, 326, 6.5, 72, 21);
      ctx.fillStyle = FP_COLORS.paper; ctx.fill();
      tornCirclePath(ctx, 540, 530, 300, 4.5, 68, 27);
      ctx.fillStyle = FP_COLORS.sky; ctx.fill();
      drawMascot(ctx, 540, 560, 2.35, mood);
    }

    drawTornLabel(ctx, 540, 1140, 890, 196, FP_COLORS.gold, line1, 112, FP_COLORS.ink, -2, 41);
    if (line2) {
      drawTornLabel(ctx, 540, 1390, 870, 152, FP_COLORS.coral, line2, 68, FP_COLORS.paper, 1.5, 53);
    }
    if (tag) {
      drawTornLabel(ctx, 540, line2 ? 1630 : 1450, 620, 108, FP_COLORS.mint, tag, 54, FP_COLORS.ink, -1.5, 67);
    }
    if (badge) {
      drawBadge(ctx, 925, 1020, badge, FP_COLORS.sky, 74, 12);
    }
  }

  return canvas.toDataURL('image/png');
}

export async function renderBannerToCanvas(canvas, opts = {}) {
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.load('900 48px Figtree'); } catch {}
  }
  const W = 2048, H = 1152;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const name = String(opts.name || 'FATOS EM PAPEL').trim().toUpperCase();
  const tagline = String(opts.tagline || 'CURIOSIDADES REAIS EM TEATRO DE PAPEL').trim().toUpperCase();

  drawSunburst(ctx, W / 2, H / 2, 28, 2200, '#1f2547', '#2a3360', W, H);
  drawPaperGrain(ctx, W, H, 0.08);

  // Cartas decorativas nas laterais (visíveis em desktop/TV)
  const drawSideCard = (x, y, rot, fill, hasMark) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.save();
    ctx.translate(8, 12);
    tornRectPath(ctx, -110, -155, 220, 310, 5, 11, 201);
    ctx.fillStyle = 'rgba(31,29,56,0.36)'; ctx.fill();
    ctx.restore();
    tornRectPath(ctx, -110, -155, 220, 310, 5, 11, 201);
    ctx.fillStyle = FP_COLORS.paper; ctx.fill();
    tornRectPath(ctx, -92, -135, 184, 190, 3, 12, 205);
    ctx.fillStyle = fill; ctx.fill();
    if (hasMark) {
      tornCirclePath(ctx, 0, -40, 52, 2.5, 36, 209);
      ctx.fillStyle = FP_COLORS.paper; ctx.fill();
      ctx.fillStyle = FP_COLORS.ink;
      ctx.font = '900 68px Figtree, "Arial Black", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?!', 0, -36);
      tornRectPath(ctx, -78, 82, 156, 24, 2, 10, 211);
      ctx.fillStyle = FP_COLORS.coral; ctx.fill();
    } else {
      tornRectPath(ctx, -80, 75, 160, 24, 2, 10, 213);
      ctx.fillStyle = FP_COLORS.gold; ctx.fill();
      tornRectPath(ctx, -60, 112, 120, 18, 2, 10, 217);
      ctx.fillStyle = FP_COLORS.coral; ctx.fill();
    }
    ctx.restore();
  };
  drawSideCard(215, 576, -8, FP_COLORS.sky, false);
  drawSideCard(1833, 576, 7, FP_COLORS.mint, true);

  [[220, 220, 24, FP_COLORS.gold], [1820, 200, 24, FP_COLORS.sky], [1860, 920, 26, FP_COLORS.gold], [200, 940, 24, FP_COLORS.coral],
   [455, 445, 20, FP_COLORS.gold], [1590, 445, 20, FP_COLORS.mint], [470, 710, 18, FP_COLORS.coral], [1575, 705, 18, FP_COLORS.gold]]
    .forEach(([x, y, r, c]) => drawSparkle(ctx, x, y, r, c));

  // Conteúdo central 100% dentro da Safe Area Mobile (1235x338 -> x: 406..1641, y: 407..745)
  ctx.save();
  ctx.translate(6, 9);
  tornCirclePath(ctx, 620, 576, 142, 4.5, 56, 33);
  ctx.fillStyle = 'rgba(31,29,56,0.34)'; ctx.fill();
  ctx.restore();
  tornCirclePath(ctx, 620, 576, 142, 4.5, 56, 33);
  ctx.fillStyle = FP_COLORS.paper; ctx.fill();
  tornCirclePath(ctx, 620, 576, 128, 3.2, 52, 37);
  ctx.fillStyle = FP_COLORS.sky; ctx.fill();
  drawMascot(ctx, 620, 592, 0.98, 'wow');

  drawTornLabel(ctx, 1185, 515, 790, 122, FP_COLORS.coral, name, 86, FP_COLORS.paper, -1.5, 81);
  drawTornLabel(ctx, 1195, 650, 760, 74, FP_COLORS.gold, tagline, 34, FP_COLORS.ink, 1, 89);

  return canvas.toDataURL('image/png');
}
