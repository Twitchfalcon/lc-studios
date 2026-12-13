// Motor Canvas 2D de Lousa Branca (pizarra-blanca) — fatosnalousa
// Gera Thumbnails 16:9 (1280x720), Capas 9:16 (1080x1920) e Banner YouTube (2048x1152) 100% no navegador

export const WB_COLORS = {
  board: '#f4f6f6',
  boardHi: '#ffffff',
  ink: '#1b1f24',
  red: '#d42630',
  blue: '#1f6feb',
  green: '#1e8e5a',
  yellow: '#fff08a',
  mint: '#b9f3d8',
  frame: '#cfd5dc',
  frameDark: '#8b949e',
};

function drawBoardBg(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, '#f4f6f6');
  g.addColorStop(1, '#e8eef2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Moldura alumínio
  const m = Math.round(Math.min(w, h) * 0.018);
  ctx.strokeStyle = WB_COLORS.frame;
  ctx.lineWidth = m;
  ctx.strokeRect(m / 2, m / 2, w - m, h - m);
  ctx.strokeStyle = 'rgba(139,148,158,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(m, m, w - m * 2, h - m * 2);

  // Bandeja sutil na base com marcadores
  const trayY = h - m - 6;
  ctx.fillStyle = '#c2c9d1';
  ctx.fillRect(w * 0.14, trayY, w * 0.72, 10);
  const cols = [WB_COLORS.ink, WB_COLORS.red, WB_COLORS.blue, WB_COLORS.green];
  cols.forEach((col, i) => {
    const mx = w * 0.24 + i * (w * 0.12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx, trayY - 12, 74, 12);
    ctx.fillStyle = col;
    ctx.fillRect(mx, trayY - 12, 22, 12);
  });
}

function drawMarkerRect(ctx, cx, cy, w, h, col, rotDeg = -1.2) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.strokeStyle = col;
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 14);
  ctx.stroke();
  ctx.restore();
}

function drawStickyNote(ctx, cx, cy, w, h, col, text, fs, rotDeg = -2, magCol = WB_COLORS.red) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.shadowColor = 'rgba(27,31,36,0.22)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = col;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = 'transparent';

  // Ímã redondo
  ctx.fillStyle = magCol;
  ctx.beginPath();
  ctx.arc(0, -h / 2 + 14, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(-4, -h / 2 + 10, 4, 0, Math.PI * 2);
  ctx.fill();

  const lines = String(text || '').split('\n');
  ctx.fillStyle = WB_COLORS.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = fs;
  ctx.font = `900 ${size}px Nunito, Figtree, Arial, sans-serif`;
  const longest = lines.reduce((a, b) => (a.length > b.length ? a : b), '');
  while (size > 20 && ctx.measureText(longest).width > w * 0.86) {
    size -= 2;
    ctx.font = `900 ${size}px Nunito, Figtree, Arial, sans-serif`;
  }
  const step = size * 1.12;
  const startY = 8 - ((lines.length - 1) * step) / 2;
  lines.forEach((ln, i) => ctx.fillText(ln, 0, startY + i * step));
  ctx.restore();
}

function drawGuy(ctx, x, y, s, mood = 'wow') {
  const wow = mood === 'wow';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pernas
  ctx.strokeStyle = WB_COLORS.ink;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-22, 70); ctx.lineTo(-26, 135);
  ctx.moveTo(22, 70); ctx.lineTo(26, 135);
  ctx.stroke();

  // Camiseta azul
  ctx.fillStyle = 'rgba(31,111,235,0.18)';
  ctx.beginPath();
  ctx.moveTo(-42, -15); ctx.lineTo(42, -15); ctx.lineTo(48, 72); ctx.lineTo(-48, 72); ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.stroke();

  // Braços
  ctx.beginPath();
  ctx.moveTo(-42, -5); ctx.quadraticCurveTo(-85, 20, -75, 58);
  ctx.moveTo(42, -5); ctx.quadraticCurveTo(88, -35, 102, -75);
  ctx.stroke();

  // Cabeça
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -65, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cabelo espetado
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-32, -104); ctx.lineTo(-18, -128); ctx.lineTo(-2, -108); ctx.lineTo(14, -130); ctx.lineTo(28, -105);
  ctx.stroke();

  // Olhos
  ctx.fillStyle = WB_COLORS.ink;
  ctx.beginPath(); ctx.arc(-15, -72, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(15, -72, 5.5, 0, Math.PI * 2); ctx.fill();

  // Boca
  ctx.lineWidth = 6;
  ctx.beginPath();
  if (wow) {
    ctx.ellipse(0, -46, 10, 12, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(-16, -48); ctx.quadraticCurveTo(0, -34, 16, -48);
  }
  ctx.stroke();

  if (wow) {
    ctx.fillStyle = WB_COLORS.red;
    ctx.font = '900 50px Nunito, Arial, sans-serif';
    ctx.fillText('!', 58, -96);
  }
  ctx.restore();
}

function fitText(ctx, text, cx, cy, maxW, maxFs, col) {
  let fs = maxFs;
  ctx.font = `900 ${fs}px Nunito, Figtree, Arial, sans-serif`;
  while (fs > 24 && ctx.measureText(text).width > maxW) {
    fs -= 2;
    ctx.font = `900 ${fs}px Nunito, Figtree, Arial, sans-serif`;
  }
  ctx.fillStyle = col;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy);
  return fs;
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

export async function renderWhiteboardThumb(canvas, opts = {}) {
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.load('900 48px Nunito'); } catch {}
  }
  const fmt = opts.fmt === '9x16' ? '9x16' : '16x9';
  const W = fmt === '16x9' ? 1280 : 1080;
  const H = fmt === '16x9' ? 720 : 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const accentMap = { red: WB_COLORS.red, blue: WB_COLORS.blue, green: WB_COLORS.green };
  const accent = accentMap[opts.accent] || WB_COLORS.red;
  const line1 = String(opts.line1 || 'REGRA DOS 2 MIN').trim().toUpperCase();
  const line2 = String(opts.line2 || '').trim().toUpperCase();
  const tag = String(opts.tag || 'Fatos na Lousa').trim();
  const mood = opts.mood === 'smile' ? 'smile' : 'wow';
  const frameImg = opts.frameSrc ? await loadImage(opts.frameSrc) : null;

  drawBoardBg(ctx, W, H);

  if (fmt === '16x9') {
    if (frameImg) {
      // Quadro do vídeo preso por ímãs à esquerda
      ctx.save();
      ctx.translate(255, 360);
      ctx.rotate(-0.04);
      ctx.shadowColor = 'rgba(27,31,36,0.22)';
      ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-165, -260, 330, 520);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = WB_COLORS.ink; ctx.lineWidth = 4;
      ctx.strokeRect(-165, -260, 330, 520);
      ctx.drawImage(frameImg, -155, -250, 310, 500);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(0, -246, 15, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      drawGuy(ctx, 255, 440, 1.62, mood);
    }

    drawMarkerRect(ctx, 845, 215, 720, 145, accent, -1.4);
    fitText(ctx, line1, 845, 218, 660, 76, WB_COLORS.ink);

    if (line2) {
      fitText(ctx, line2, 845, 385, 680, 56, WB_COLORS.blue);
      ctx.strokeStyle = WB_COLORS.green;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(540, 428); ctx.quadraticCurveTo(845, 448, 1140, 424);
      ctx.stroke();
    }

    if (tag) {
      drawStickyNote(ctx, 845, 565, 370, 112, WB_COLORS.yellow, tag, 44, -2, accent);
    }
  } else {
    if (frameImg) {
      ctx.save();
      ctx.translate(540, 620);
      ctx.rotate(-0.02);
      ctx.shadowColor = 'rgba(27,31,36,0.22)';
      ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-240, -390, 480, 780);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = WB_COLORS.ink; ctx.lineWidth = 5;
      ctx.strokeRect(-240, -390, 480, 780);
      ctx.drawImage(frameImg, -228, -378, 456, 756);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(0, -370, 18, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      drawGuy(ctx, 540, 650, 2.25, mood);
    }

    drawMarkerRect(ctx, 540, 1180, 900, 180, accent, -1.2);
    fitText(ctx, line1, 540, 1185, 840, 92, WB_COLORS.ink);

    if (line2) {
      fitText(ctx, line2, 540, 1385, 860, 66, WB_COLORS.blue);
      ctx.strokeStyle = WB_COLORS.green;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(190, 1435); ctx.quadraticCurveTo(540, 1460, 890, 1430);
      ctx.stroke();
    }

    if (tag) {
      drawStickyNote(ctx, 540, 1640, 460, 130, WB_COLORS.yellow, tag, 54, -1.8, accent);
    }
  }

  return canvas.toDataURL('image/png');
}

export async function renderWhiteboardBanner(canvas, opts = {}) {
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.load('900 48px Nunito'); } catch {}
  }
  const W = 2048, H = 1152;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const name = String(opts.name || 'Fatos na Lousa').trim();
  const tagline = String(opts.tagline || 'MÉTODOS, HÁBITOS E IDEIAS EM TRAÇO DIRETO').trim().toUpperCase();

  drawBoardBg(ctx, W, H);
  drawStickyNote(ctx, 220, 576, 220, 200, WB_COLORS.yellow, 'PASSO A\nPASSO', 38, -5, WB_COLORS.red);

  // Gráfico à direita (desktop)
  ctx.save();
  ctx.translate(1820, 576);
  ctx.strokeStyle = WB_COLORS.ink; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-110, 90); ctx.lineTo(-110, -90); ctx.moveTo(-110, 90); ctx.lineTo(110, 90); ctx.stroke();
  ctx.strokeStyle = WB_COLORS.red; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(-95, 70); ctx.quadraticCurveTo(-20, -85, 95, -65); ctx.stroke();
  ctx.fillStyle = WB_COLORS.green;
  ctx.beginPath(); ctx.arc(95, -65, 14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Conteúdo central 100% na Safe Area Mobile (1235x338)
  drawGuy(ctx, 590, 595, 1.05, 'wow');
  drawMarkerRect(ctx, 1180, 535, 760, 140, WB_COLORS.red, -1);
  fitText(ctx, name, 1180, 538, 700, 94, WB_COLORS.ink);
  fitText(ctx, tagline, 1180, 672, 780, 38, WB_COLORS.blue);

  return canvas.toDataURL('image/png');
}
