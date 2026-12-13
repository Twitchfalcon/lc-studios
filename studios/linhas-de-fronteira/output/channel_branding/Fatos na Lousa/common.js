// Kit visual compartilhado — fatosnalousa (estilo lousa branca / pizarra-blanca)
const NS = 'http://www.w3.org/2000/svg';
const C = {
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

function defs() {
  return `<defs>
    <linearGradient id="boardGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="55%" stop-color="#f4f6f6"/>
      <stop offset="100%" stop-color="#e9eef2"/>
    </linearGradient>
    <linearGradient id="gloss" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.7"/>
      <stop offset="45%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="100%" stop-color="#dbe3ea" stop-opacity="0.25"/>
    </linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="3" dy="5" stdDeviation="4" flood-color="#1b1f24" flood-opacity="0.18"/>
    </filter>
    <filter id="wob" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="3" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/>
    </filter>
  </defs>`;
}

function boardBg(w, h) {
  return `<rect width="${w}" height="${h}" fill="url(#boardGrad)"/>
  <rect width="${w}" height="${h}" fill="url(#gloss)"/>
  <rect x="14" y="14" width="${w - 28}" height="${h - 28}" rx="12" fill="none" stroke="${C.frame}" stroke-width="14"/>
  <rect x="21" y="21" width="${w - 42}" height="${h - 42}" rx="8" fill="none" stroke="${C.frameDark}" stroke-width="2" opacity="0.5"/>`;
}

// Personagem estilo PB.guy da lousa branca
function guy(x, y, s, mood = 'smile') {
  const wow = mood === 'wow';
  return `<g transform="translate(${x},${y}) scale(${s})" filter="url(#wob)">
    <!-- pernas -->
    <path d="M-22,70 L-26,135 M22,70 L26,135" stroke="${C.ink}" stroke-width="9" stroke-linecap="round"/>
    <!-- camiseta azul -->
    <path d="M-42,-15 L42,-15 L48,72 L-48,72 Z" fill="${C.blue}" opacity="0.18"/>
    <path d="M-42,-15 L42,-15 L48,72 L-48,72 Z" fill="none" stroke="${C.ink}" stroke-width="8" stroke-linejoin="round"/>
    <!-- braços -->
    <path d="M-42,-5 Q-85,20 -75,58" fill="none" stroke="${C.ink}" stroke-width="8" stroke-linecap="round"/>
    <path d="M42,-5 Q88,-35 102,-75" fill="none" stroke="${C.ink}" stroke-width="8" stroke-linecap="round"/>
    <!-- cabeça -->
    <circle cx="0" cy="-65" r="46" fill="#ffffff" stroke="${C.ink}" stroke-width="8"/>
    <!-- cabelo espetado -->
    <path d="M-32,-104 L-18,-128 L-2,-108 L14,-130 L28,-105" fill="none" stroke="${C.ink}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- olhos -->
    <circle cx="-15" cy="-72" r="5.5" fill="${C.ink}"/>
    <circle cx="15" cy="-72" r="5.5" fill="${C.ink}"/>
    <!-- boca -->
    ${wow
      ? `<ellipse cx="0" cy="-46" rx="10" ry="12" fill="none" stroke="${C.ink}" stroke-width="6"/>`
      : `<path d="M-16,-48 Q0,-34 16,-48" fill="none" stroke="${C.ink}" stroke-width="6" stroke-linecap="round"/>`}
    <!-- exclamação vermelha -->
    ${wow ? `<text x="64" y="-105" font-family="Nunito,Arial,sans-serif" font-weight="900" font-size="48" fill="${C.red}">!</text>` : ''}
  </g>`;
}

function note(x, y, w, h, col, rot, text, fs, magCol) {
  return `<g transform="translate(${x},${y}) rotate(${rot})" filter="url(#sh)">
    <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4" fill="${col}"/>
    <circle cx="0" cy="${-h / 2 + 12}" r="14" fill="${magCol}"/>
    <circle cx="-4" cy="${-h / 2 + 8}" r="4" fill="#ffffff" opacity="0.5"/>
    <text x="0" y="14" text-anchor="middle" font-family="Nunito,Arial,sans-serif" font-weight="900" font-size="${fs}" fill="${C.ink}">${text}</text>
  </g>`;
}

function markerBox(x, y, w, h, col, rot = 0) {
  return `<g transform="translate(${x},${y}) rotate(${rot})" filter="url(#wob)">
    <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="12" fill="none" stroke="${col}" stroke-width="9"/>
  </g>`;
}
