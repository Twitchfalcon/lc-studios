// Fatos em Papel — kit visual compartilhado (papel recortado)
const NS = 'http://www.w3.org/2000/svg';
const C = { paper:'#fffaf0', ink:'#1f1d38', navy:'#252c4a', coral:'#ff5268', gold:'#ffd54a', sky:'#2fa8d8', mint:'#38c19e' };

function defs() {
  return `<defs>
<filter id="torn" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="9"/></filter>
<filter id="torn2" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="11" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6"/></filter>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="5" dy="8" stdDeviation="0" flood-color="#1f1d38" flood-opacity="0.35"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.28  0 0 0 0.55 -0.12"/></filter>
</defs>`;
}

function rays(cx, cy, n, r, c1, c2, w, h) {
  let s = `<rect width="${w}" height="${h}" fill="${c1}"/>`;
  for (let i = 0; i < n; i += 2) {
    const a1 = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2;
    s += `<polygon points="${cx},${cy} ${cx + Math.cos(a1) * r},${cy + Math.sin(a1) * r} ${cx + Math.cos(a2) * r},${cy + Math.sin(a2) * r}" fill="${c2}"/>`;
  }
  return s;
}

function label(x, y, w, h, fill, text, fs, tc, rot) {
  return `<g transform="translate(${x},${y}) rotate(${rot})" filter="url(#shadow)">
<rect x="${-w / 2 - 12}" y="${-h / 2 - 12}" width="${w + 24}" height="${h + 24}" fill="${C.paper}" filter="url(#torn)"/>
<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${fill}" filter="url(#torn2)"/>
<text x="0" y="${fs * 0.35}" text-anchor="middle" font-family="Figtree,'Arial Black',sans-serif" font-weight="900" font-size="${fs}" fill="${tc}">${text}</text></g>`;
}

function mascot(x, y, s, mood) {
  const wow = mood === 'wow';
  const eyeR = wow ? 24 : 20, pup = wow ? 6 : 9;
  return `<g transform="translate(${x},${y}) scale(${s})" filter="url(#shadow)">
<circle r="105" fill="${C.ink}" filter="url(#torn2)"/>
<path d="M-60,-82 Q-52,-150 0,-152 Q52,-150 60,-82 Z" fill="${C.coral}" filter="url(#torn2)"/>
<ellipse cx="0" cy="-80" rx="88" ry="16" fill="${C.coral}" filter="url(#torn2)"/>
<rect x="-58" y="-96" width="116" height="14" fill="${C.gold}" filter="url(#torn2)"/>
<circle cx="-34" cy="-12" r="${eyeR}" fill="${C.paper}"/><circle cx="34" cy="-12" r="${eyeR}" fill="${C.paper}"/>
<circle cx="-30" cy="-10" r="${pup}" fill="${C.ink}"/><circle cx="38" cy="-10" r="${pup}" fill="${C.ink}"/>
<path d="M-52,34 Q-26,18 0,34 Q26,18 52,34 Q30,60 0,48 Q-30,60 -52,34Z" fill="${C.paper}" filter="url(#torn2)"/>
${wow ? `<ellipse cx="0" cy="80" rx="16" ry="20" fill="${C.coral}"/>` : ''}
</g>`;
}

function grainOver(w, h) {
  return `<rect width="${w}" height="${h}" filter="url(#grain)" style="mix-blend-mode:multiply" opacity="0.8"/>`;
}

function sparkle(x, y, color) {
  return `<path d="M${x},${y - 22} L${x + 6},${y - 6} L${x + 22},${y} L${x + 6},${y + 6} L${x},${y + 22} L${x - 6},${y + 6} L${x - 22},${y} L${x - 6},${y - 6}Z" fill="${color}"/>`;
}
