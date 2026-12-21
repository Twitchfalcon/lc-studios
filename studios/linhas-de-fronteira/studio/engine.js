/**
 * VOX WAR STUDIO — Motor Editorial Universal de Motion Design para História de Guerras
 * Formato: 1080x1920 (9:16), 30fps determinístico + Editor Web Interativo
 *
 * Recursos:
 * - Multi-região real (Natural Earth 50m dinâmico via map.dataFile + projeção corrigida por cos(lat))
 * - Papel editorial quente (#F3EDE0) com fibras orgânicas, grão vivo e vinheta cartográfica
 * - Separação histórica rigorosa: Territórios Controlados (vermelho hachurado) vs Rotas Militares (setas carmesim)
 * - Colagem 2.5D em camadas com sombras projetadas reais, documentos históricos e paralaxe
 * - Legendas editoriais estilo Vox sincronizadas palavra-a-palavra via narration.wordTimings
 */
(function () {
  const W = 1080;
  const H = 1920;

  const MAP_W = 2000;
  let MAP_H = 1400;
  const MAP_PAD_X = 1200;
  const MAP_PAD_Y = 1000;
  let PROJ = {
    minLon: 24,
    maxLon: 146,
    minLat: 14,
    maxLat: 66,
  };

  function configureProjection(project) {
    const p = (project.map && project.map.projection) || {
      minLon: 24,
      maxLon: 146,
      minLat: 14,
      maxLat: 66,
    };
    PROJ = p;
    const meanLatRad = (((p.minLat + p.maxLat) * 0.5) * Math.PI) / 180;
    const lonSpan = (p.maxLon - p.minLon) * Math.cos(meanLatRad);
    const latSpan = p.maxLat - p.minLat;
    MAP_H = Math.max(1100, Math.min(1900, Math.round(MAP_W * (latSpan / lonSpan))));
  }

  function lonLatToMap(lon, lat) {
    const x = ((lon - PROJ.minLon) / (PROJ.maxLon - PROJ.minLon)) * MAP_W;
    const y = ((PROJ.maxLat - lat) / (PROJ.maxLat - PROJ.minLat)) * MAP_H;
    return [x, y];
  }

  // Easing utilities
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => clamp((v - a) / Math.max(1e-6, b - a), 0, 1);
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOutCubic = (t) => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t)));
  const easeInCubic = (t) => Math.pow(clamp(t), 3);
  const easeOutBack = (t) => {
    const c1 = 1.35;
    const c3 = c1 + 1;
    const x = clamp(t);
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function buildPaperTexture(baseHex) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    ctx.fillStyle = baseHex || "#F3EDE0";
    ctx.fillRect(0, 0, W, H);

    const rng = mulberry32(12061618);
    for (let i = 0; i < 65; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const r = 120 + rng() * 280;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() > 0.5;
      g.addColorStop(0, dark ? "rgba(168, 148, 114, 0.045)" : "rgba(255, 252, 244, 0.06)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    ctx.lineWidth = 1;
    for (let i = 0; i < 2400; i++) {
      const x = rng() * W;
      const y = rng() * H;
      const len = 5 + rng() * 18;
      const ang = rng() * Math.PI * 2;
      ctx.strokeStyle =
        rng() > 0.5
          ? `rgba(120, 104, 80, ${0.02 + rng() * 0.035})`
          : `rgba(255, 255, 250, ${0.03 + rng() * 0.04})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    for (let i = 0; i < 4500; i++) {
      const x = rng() * W;
      const y = rng() * H;
      ctx.fillStyle = `rgba(92, 78, 58, ${0.025 + rng() * 0.045})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    return c;
  }

  function buildHatchPattern(colorHex) {
    const p = document.createElement("canvas");
    p.width = 18;
    p.height = 18;
    const g = p.getContext("2d");
    g.fillStyle = "rgba(198, 40, 40, 0.44)";
    g.fillRect(0, 0, 18, 18);
    g.strokeStyle = colorHex || "rgba(145, 20, 22, 0.55)";
    g.lineWidth = 2.1;
    g.beginPath();
    g.moveTo(-4, 18);
    g.lineTo(18, -4);
    g.moveTo(4, 22);
    g.lineTo(22, 4);
    g.stroke();
    return p;
  }

  function buildAttackerHatchPattern() {
    const p = document.createElement("canvas");
    p.width = 18;
    p.height = 18;
    const g = p.getContext("2d");
    g.fillStyle = "rgba(74, 62, 48, 0.30)";
    g.fillRect(0, 0, 18, 18);
    g.strokeStyle = "rgba(44, 36, 28, 0.48)";
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(-4, -4);
    g.lineTo(22, 22);
    g.moveTo(8, -4);
    g.lineTo(22, 10);
    g.moveTo(-4, 8);
    g.lineTo(10, 22);
    g.stroke();
    return p;
  }

  function buildAlliedHatchPattern() {
    const p = document.createElement("canvas");
    p.width = 18;
    p.height = 18;
    const g = p.getContext("2d");
    g.fillStyle = "rgba(62, 96, 122, 0.28)";
    g.fillRect(0, 0, 18, 18);
    g.strokeStyle = "rgba(42, 72, 96, 0.44)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(-4, 18);
    g.lineTo(18, -4);
    g.moveTo(4, 22);
    g.lineTo(22, 4);
    g.stroke();
    return p;
  }

  function buildYellowHatchPattern() {
    const p = document.createElement("canvas");
    p.width = 16;
    p.height = 16;
    const g = p.getContext("2d");
    g.fillStyle = "rgba(246, 207, 59, 0.36)";
    g.fillRect(0, 0, 16, 16);
    g.strokeStyle = "rgba(198, 152, 22, 0.44)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(-4, 16);
    g.lineTo(16, -4);
    g.moveTo(4, 20);
    g.lineTo(20, 4);
    g.stroke();
    return p;
  }

  function buildBaseMapCanvas(project) {
    const palette = project.palette;
    const totalW = MAP_W + MAP_PAD_X * 2;
    const totalH = MAP_H + MAP_PAD_Y * 2;
    const c = document.createElement("canvas");
    c.width = totalW;
    c.height = totalH;
    const ctx = c.getContext("2d");

    ctx.fillStyle = palette.ocean || "#F5F0E4";
    ctx.fillRect(0, 0, totalW, totalH);

    // Subtle ocean horizontal engraving lines across full overscan area
    ctx.strokeStyle = "rgba(138, 126, 102, 0.09)";
    ctx.lineWidth = 1;
    for (let y = 0; y < totalH; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(totalW, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(MAP_PAD_X, MAP_PAD_Y);

    const mapData = window.VOX_MAP_DATA;
    if (mapData && mapData.countries) {
      for (const halo of [
        { width: 14, color: "rgba(150, 138, 114, 0.14)" },
        { width: 7, color: "rgba(138, 125, 100, 0.22)" },
      ]) {
        ctx.strokeStyle = halo.color;
        ctx.lineWidth = halo.width;
        ctx.lineJoin = "round";
        for (const country of mapData.countries) {
          for (const ring of country.rings) {
            ctx.beginPath();
            ring.forEach(([lon, lat], idx) => {
              const [x, y] = lonLatToMap(lon, lat);
              if (idx === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.stroke();
          }
        }
      }

      ctx.fillStyle = palette.land || "#E3DAC4";
      for (const country of mapData.countries) {
        for (const ring of country.rings) {
          ctx.beginPath();
          ring.forEach(([lon, lat], idx) => {
            const [x, y] = lonLatToMap(lon, lat);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.fill();
        }
      }

      // Regional terrain contours (mountain belts / topographic zones)
      const defaultMountains = [
        { lon: 88, lat: 47, rx: 140, ry: 45, rot: 0.35, label: "MONTES ALTAI" },
        { lon: 86, lat: 31, rx: 280, ry: 65, rot: 0.18, label: "HIMALAIA" },
        { lon: 78, lat: 41.5, rx: 165, ry: 38, rot: -0.1, label: "TIAN SHAN" },
        { lon: 105, lat: 43, rx: 175, ry: 48, rot: -0.05, label: "DESERTO DE GOBI" },
      ];
      const mountainBelts = (project.map && project.map.mountainBelts) || defaultMountains;
      for (const m of mountainBelts) {
        const [mx, my] = lonLatToMap(m.lon, m.lat);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(m.rot || 0);
        for (let k = 3; k >= 1; k--) {
          ctx.beginPath();
          ctx.ellipse(0, 0, m.rx * (k / 3), m.ry * (k / 3), 0, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(166, 150, 122, 0.075)";
          ctx.fill();
          ctx.strokeStyle = "rgba(130, 116, 92, 0.17)";
          ctx.lineWidth = 1.1;
          ctx.setLineDash([5, 5]);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.font = '600 13px "JetBrains Mono", monospace';
        ctx.fillStyle = "rgba(105, 95, 76, 0.48)";
        ctx.textAlign = "center";
        ctx.fillText(m.label, 0, 5);
        ctx.restore();
      }

      // Real rivers
      ctx.strokeStyle = "rgba(120, 140, 142, 0.56)";
      ctx.lineWidth = 1.7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const line of mapData.rivers || []) {
        ctx.beginPath();
        line.forEach(([lon, lat], idx) => {
          const [x, y] = lonLatToMap(lon, lat);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // Real lakes
      for (const lake of mapData.lakes || []) {
        ctx.beginPath();
        lake.ring.forEach(([lon, lat], idx) => {
          const [x, y] = lonLatToMap(lon, lat);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = palette.ocean || "#F5F0E4";
        ctx.fill();
        ctx.strokeStyle = "rgba(125, 115, 95, 0.65)";
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      // Delicate geographic borders
      ctx.strokeStyle = "rgba(143, 132, 112, 0.44)";
      ctx.lineWidth = 1.3;
      ctx.setLineDash([3, 3]);
      for (const country of mapData.countries) {
        for (const ring of country.rings) {
          ctx.beginPath();
          ring.forEach(([lon, lat], idx) => {
            const [x, y] = lonLatToMap(lon, lat);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }

    // Dynamic graticule step (5° regional, 10° continental, 20° world) extending into overscan
    const lonRange = PROJ.maxLon - PROJ.minLon;
    const latRange = PROJ.maxLat - PROJ.minLat;
    const stepDeg = lonRange <= 65 ? 5 : lonRange <= 165 ? 10 : 20;
    const padLonDeg = (MAP_PAD_X / MAP_W) * lonRange;
    const padLatDeg = (MAP_PAD_Y / MAP_H) * latRange;
    const extMinLon = Math.max(-180, PROJ.minLon - padLonDeg);
    const extMaxLon = Math.min(180, PROJ.maxLon + padLonDeg);
    const extMinLat = Math.max(-80, PROJ.minLat - padLatDeg);
    const extMaxLat = Math.min(85, PROJ.maxLat + padLatDeg);
    const lonStart = Math.ceil(extMinLon / stepDeg) * stepDeg;
    const latStart = Math.ceil(extMinLat / stepDeg) * stepDeg;

    ctx.strokeStyle = "rgba(145, 134, 112, 0.28)";
    ctx.lineWidth = 1;
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillStyle = "rgba(102, 92, 74, 0.56)";
    for (let lon = lonStart; lon <= extMaxLon; lon += stepDeg) {
      const [x] = lonLatToMap(lon, (PROJ.minLat + PROJ.maxLat) * 0.5);
      ctx.beginPath();
      ctx.moveTo(x, -MAP_PAD_Y);
      ctx.lineTo(x, MAP_H + MAP_PAD_Y);
      ctx.stroke();
      const lbl = lon === 0 ? "0°" : lon > 0 ? `${lon}°E` : `${Math.abs(lon)}°W`;
      ctx.fillText(lbl, x + 6, MAP_H - 28);
      ctx.fillText(lbl, x + 6, 36);
    }
    for (let lat = latStart; lat <= extMaxLat; lat += stepDeg) {
      const [, y] = lonLatToMap((PROJ.minLon + PROJ.maxLon) * 0.5, lat);
      ctx.beginPath();
      ctx.moveTo(-MAP_PAD_X, y);
      ctx.lineTo(MAP_W + MAP_PAD_X, y);
      ctx.stroke();
      const latLbl = lat === 0 ? "0°" : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
      ctx.fillText(latLbl, 20, y - 6);
    }

    // Geographic labels (customizable per project)
    const defaultGeoLabels = [
      { text: "MAR CÁSPIO", lon: 50.8, lat: 41.8, size: 17, italic: true },
      { text: "MAR NEGRO", lon: 34.5, lat: 43.3, size: 16, italic: true },
      { text: "LAGO BAIKAL", lon: 108.0, lat: 53.5, size: 14, italic: true },
      { text: "MAR DO JAPÃO", lon: 135.2, lat: 40.0, size: 16, italic: true },
      { text: "ESTEPE EURASIÁTICA", lon: 73.0, lat: 50.8, size: 18, italic: false },
      { text: "CHINA", lon: 113.0, lat: 31.2, size: 22, italic: false },
      { text: "PÉRSIA", lon: 55.5, lat: 32.2, size: 20, italic: false },
      { text: "SIBÉRIA", lon: 98.0, lat: 57.5, size: 22, italic: false },
      { text: "ÍNDIA", lon: 79.0, lat: 23.5, size: 22, italic: false },
    ];
    const geoLabels = (project.map && project.map.geoLabels) || defaultGeoLabels;
    for (const gl of geoLabels) {
      const [x, y] = lonLatToMap(gl.lon, gl.lat);
      ctx.save();
      ctx.font = gl.italic
        ? `italic 700 ${gl.size}px "Playfair Display", Georgia, serif`
        : `700 ${gl.size}px "JetBrains Mono", monospace`;
      ctx.fillStyle = gl.italic ? "rgba(96, 89, 73, 0.58)" : "rgba(85, 76, 60, 0.38)";
      ctx.textAlign = "center";
      ctx.fillText(gl.text, x, y);
      ctx.restore();
    }

    // Baked map grain across full overscan area
    const rng = mulberry32(9901);
    for (let i = 0; i < 11000; i++) {
      ctx.fillStyle = `rgba(85, 72, 52, ${0.02 + rng() * 0.03})`;
      ctx.fillRect(-MAP_PAD_X + rng() * totalW, -MAP_PAD_Y + rng() * totalH, 2, 2);
    }

    ctx.restore();
    return c;
  }

  function drawHighlighterStroke(ctx, x, y, w, h, progress, color, tiltRad = -0.014) {
    const p = clamp(progress);
    if (p <= 0.001) return;
    const drawW = w * p;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tiltRad);
    ctx.fillStyle = color || "#F6CF3B";
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(drawW + 10, 0);
    ctx.lineTo(drawW, h - 2);
    ctx.lineTo(-8, h + 2);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#E5B41A";
    ctx.fillRect(0, h * 0.65, drawW, h * 0.25);
    ctx.restore();
  }

  function drawHistoricalDocument(ctx, opts) {
    const { x, y, w, h, rot, alpha, stamp, title, excerpt, meta, bg } = opts;
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(x, y);
    ctx.rotate(rot || 0);

    ctx.shadowColor = "rgba(28, 22, 14, 0.26)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetX = 10;
    ctx.shadowOffsetY = 16;

    ctx.fillStyle = bg || "#EAE0CA";
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(w / 2 - 4, -h / 2 + 2);
    ctx.lineTo(w / 2, h / 2 - 3);
    ctx.lineTo(-w / 2 + 3, h / 2);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(110, 96, 72, 0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = "rgba(110, 96, 72, 0.24)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28);

    ctx.strokeStyle = "rgba(130, 114, 88, 0.16)";
    for (let ly = -h / 2 + 78; ly < h / 2 - 36; ly += 26) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 28, ly);
      ctx.lineTo(w / 2 - 28, ly);
      ctx.stroke();
    }

    ctx.fillStyle = "#5B5243";
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.fillText(meta || "ARQUIVO HISTÓRICO", -w / 2 + 28, -h / 2 + 44);

    ctx.fillStyle = "#1E1B16";
    ctx.font = '900 23px "Playfair Display", Georgia, serif';
    ctx.fillText(title || "CRÔNICA HISTÓRICA", -w / 2 + 28, -h / 2 + 74);

    ctx.fillStyle = "#3A342B";
    ctx.font = 'italic 700 18px "Playfair Display", Georgia, serif';
    const words = (excerpt || "").split(" ");
    let line = "";
    let ty = -h / 2 + 114;
    const maxW = w - 64;
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, -w / 2 + 28, ty);
        line = word;
        ty += 26;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, -w / 2 + 28, ty);

    if (stamp) {
      ctx.save();
      ctx.translate(w / 2 - 96, -h / 2 + 54);
      ctx.rotate(0.11);
      ctx.strokeStyle = "rgba(168, 32, 34, 0.78)";
      ctx.lineWidth = 2.6;
      ctx.strokeRect(-76, -20, 152, 40);
      ctx.fillStyle = "rgba(168, 32, 34, 0.85)";
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(stamp, 0, 5);
      ctx.restore();
    }

    ctx.fillStyle = "rgba(246, 207, 59, 0.62)";
    ctx.save();
    ctx.translate(0, -h / 2);
    ctx.rotate(-0.04);
    ctx.fillRect(-52, -11, 104, 22);
    ctx.restore();

    ctx.restore();
  }

  function drawProgressivePolyline(ctx, pts, progress, closed = false) {
    const p = clamp(progress);
    if (p <= 0 || pts.length < 2) return null;
    const list = closed ? [...pts, pts[0]] : pts;
    const segLens = [];
    let total = 0;
    for (let i = 0; i < list.length - 1; i++) {
      const d = Math.hypot(list[i + 1][0] - list[i][0], list[i + 1][1] - list[i][1]);
      segLens.push(d);
      total += d;
    }
    const target = total * p;
    let acc = 0;
    ctx.beginPath();
    ctx.moveTo(list[0][0], list[0][1]);
    let tip = list[0];
    let prev = list[0];

    for (let i = 0; i < segLens.length; i++) {
      const d = segLens[i];
      if (acc + d <= target) {
        ctx.lineTo(list[i + 1][0], list[i + 1][1]);
        prev = list[i];
        tip = list[i + 1];
        acc += d;
      } else {
        const rem = d > 0 ? (target - acc) / d : 0;
        const nx = lerp(list[i][0], list[i + 1][0], rem);
        const ny = lerp(list[i][1], list[i + 1][1], rem);
        ctx.lineTo(nx, ny);
        prev = list[i];
        tip = [nx, ny];
        break;
      }
    }
    ctx.stroke();
    return { tip, angle: Math.atan2(tip[1] - prev[1], tip[0] - prev[0]) };
  }

  function sampleSmoothCurve(rawPts, stepsPerSeg = 14) {
    if (rawPts.length < 2) return rawPts;
    const out = [];
    for (let i = 0; i < rawPts.length - 1; i++) {
      const p0 = rawPts[Math.max(0, i - 1)];
      const p1 = rawPts[i];
      const p2 = rawPts[i + 1];
      const p3 = rawPts[Math.min(rawPts.length - 1, i + 2)];
      for (let s = 0; s < stepsPerSeg; s++) {
        const t = s / stepsPerSeg;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const y =
          0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        out.push([x, y]);
      }
    }
    out.push(rawPts[rawPts.length - 1]);
    return out;
  }

  function drawEditorialArrowHead(ctx, x, y, angle, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size * 0.65, 0);
    ctx.lineTo(-size * 0.72, -size * 0.56);
    ctx.lineTo(-size * 0.42, 0);
    ctx.lineTo(-size * 0.72, size * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Group wordTimings into crisp 3-5 word Vox subtitle phrases respecting pauses & grammar
  function buildSubtitlePhrases(wordTimings) {
    if (!wordTimings || !wordTimings.length) return [];
    const trailingStop = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "em", "uma", "um", "entre", "como", "que"]);
    const rawGroups = [];
    let cur = [];
    let charCount = 0;

    for (let i = 0; i < wordTimings.length; i++) {
      const w = wordTimings[i];
      const prev = cur.length ? cur[cur.length - 1] : null;
      const pauseGap = prev ? w.start - prev.end : 0;
      const nextLen = charCount + (cur.length ? 1 : 0) + w.word.length;
      if (cur.length > 0 && (pauseGap > 0.16 || cur.length >= 5 || nextLen > 28)) {
        rawGroups.push(cur);
        cur = [];
        charCount = 0;
      }
      cur.push(w);
      charCount += (cur.length > 1 ? 1 : 0) + w.word.length;
    }
    if (cur.length) rawGroups.push(cur);

    // Avoid dangling prepositions/articles at the end of a caption line (only when same sentence)
    for (let g = 0; g < rawGroups.length - 1; g++) {
      const grp = rawGroups[g];
      const nextGrp = rawGroups[g + 1];
      if (grp.length >= 3) {
        const lastW = grp[grp.length - 1];
        const gapToNext = nextGrp[0].start - lastW.end;
        if (gapToNext <= 0.16 && trailingStop.has(lastW.word.toLowerCase())) {
          nextGrp.unshift(grp.pop());
        }
      }
    }

    return rawGroups.map((words, idx) => {
      const nextStart = idx < rawGroups.length - 1 ? rawGroups[idx + 1][0].start : 9999;
      return {
        words,
        start: words[0].start,
        end: Math.min(words[words.length - 1].end + 0.28, nextStart - 0.04),
      };
    });
  }

  // Auto-fit font size so text NEVER clips or overflows its container box
  function fitFontSize(ctx, text, maxWidth, maxPx, minPx, fontBuilder) {
    const str = String(text || "");
    let sz = maxPx;
    ctx.font = fontBuilder(sz);
    if (!str || maxWidth <= 0) return sz;
    const w0 = ctx.measureText(str).width;
    if (w0 <= maxWidth) return sz;
    sz = Math.max(minPx, Math.floor(sz * (maxWidth / w0)));
    ctx.font = fontBuilder(sz);
    while (sz > minPx && ctx.measureText(str).width > maxWidth) {
      sz -= 1;
      ctx.font = fontBuilder(sz);
    }
    return sz;
  }

  function drawEditorialSubtitles(ctx, t, phrases, pal) {
    if (!phrases || !phrases.length) return;
    let active = null;
    for (const ph of phrases) {
      if (t >= ph.start - 0.06 && t <= ph.end) {
        active = ph;
        break;
      }
    }
    if (!active) return;

    const fadeIn = easeOutCubic(invLerp(active.start - 0.06, active.start + 0.10, t));
    const fadeOut = 1 - easeInCubic(invLerp(active.end - 0.12, active.end, t));
    const alpha = clamp(Math.min(fadeIn, fadeOut));
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const fullLine = active.words.map((w) => w.word).join(" ");
    const subSz = fitFontSize(ctx, fullLine, W - 180, 37, 24, (s) => `800 ${s}px "Inter", "Segoe UI", sans-serif`);
    ctx.font = `800 ${subSz}px "Inter", "Segoe UI", sans-serif`;

    const spaceW = ctx.measureText(" ").width;
    const widths = active.words.map((w) => ctx.measureText(w.word).width);
    const totalTextW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, active.words.length - 1);

    const padX = 34;
    const padY = 20;
    const boxW = Math.min(W - 96, totalTextW + padX * 2 + 12);
    const boxH = 82;
    const boxX = (W - boxW) * 0.5;
    const boxY = 1712;

    // Editorial dark-ink pill with subtle shadow and yellow Vox edge bar
    ctx.shadowColor = "rgba(18, 14, 10, 0.34)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "rgba(22, 22, 20, 0.93)";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.shadowColor = "transparent";

    ctx.fillStyle = pal.highlightYellow || "#F6CF3B";
    ctx.fillRect(boxX, boxY, 10, boxH);

    // Draw words with active spoken word highlighted in Vox Yellow (exact continuous tracking)
    let cursorX = W * 0.5 - totalTextW * 0.5 + 4;
    const textY = boxY + boxH * 0.5 + 13;
    ctx.textAlign = "left";

    // Pick the single word currently being spoken so highlight glides cleanly word-by-word
    let activeIdx = -1;
    for (let i = 0; i < active.words.length; i++) {
      const w = active.words[i];
      const nextStart = i < active.words.length - 1 ? active.words[i + 1].start : active.end;
      if (t >= w.start - 0.02 && t < Math.max(w.end + 0.04, nextStart - 0.02)) {
        activeIdx = i;
      }
    }

    for (let i = 0; i < active.words.length; i++) {
      const w = active.words[i];
      ctx.fillStyle = i === activeIdx ? pal.highlightYellow || "#F6CF3B" : "#F8F4EA";
      ctx.fillText(w.word, cursorX, textY);
      cursorX += widths[i] + spaceW;
    }

    ctx.restore();
  }

  // Draw timed editorial fact callout cards (e.g., "~8 MILHÕES DE MORTOS" or campaign highlight)
  function drawEditorialCallout(ctx, t, callout, pal) {
    if (t < callout.start - 0.05 || t > callout.end + 0.35) return;
    const pIn = easeOutExpo(invLerp(callout.start, callout.start + 0.45, t));
    const pOut = 1 - easeInCubic(invLerp(callout.end - 0.25, callout.end + 0.25, t));
    const alpha = clamp(Math.min(pIn, pOut));
    if (alpha <= 0.01) return;

    const isStat = callout.style === "stat";
    const cardW = isStat ? 820 : 620;
    const cardH = isStat ? 186 : 122;
    const cx = callout.x ?? (isStat ? W * 0.5 : 395);
    const cy = (callout.y ?? (isStat ? 1310 : 385)) + (1 - pIn) * 28;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(callout.rot ?? (isStat ? -0.008 : -0.016));

    ctx.shadowColor = "rgba(22, 16, 10, 0.26)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = isStat ? "rgba(246, 241, 229, 0.97)" : "rgba(234, 224, 202, 0.96)";
    ctx.fillRect(-cardW / 2, -cardH / 2, cardW, cardH);
    ctx.shadowColor = "transparent";

    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = isStat ? 3 : 2.2;
    ctx.strokeRect(-cardW / 2, -cardH / 2, cardW, cardH);

    // Accent strip (crimson for devastation stats, yellow for campaign/historical notes)
    ctx.fillStyle = isStat ? pal.territoryRed : pal.highlightYellow;
    ctx.fillRect(-cardW / 2, -cardH / 2, 14, cardH);

    ctx.textAlign = "left";
    const leftX = -cardW / 2 + 34;
    const maxCalloutW = cardW - 64;

    ctx.fillStyle = isStat ? pal.territoryRed : pal.mutedInk;
    const kickTxt = callout.kicker || "";
    fitFontSize(ctx, kickTxt, maxCalloutW, 20, 14, (s) => `700 ${s}px "JetBrains Mono", monospace`);
    ctx.fillText(kickTxt, leftX, -cardH / 2 + 38);

    if (isStat) {
      const headTxt = callout.headline || "";
      fitFontSize(ctx, headTxt, maxCalloutW - 8, 54, 28, (s) => `700 ${s}px "Oswald", sans-serif`);
      const hlW = Math.min(maxCalloutW, ctx.measureText(headTxt).width + 32);
      drawHighlighterStroke(ctx, leftX - 4, -22, hlW, 54, pIn, pal.highlightYellow, -0.006);
      ctx.fillStyle = pal.ink;
      ctx.fillText(headTxt, leftX + 4, 22);
      const subTxt = callout.sub || "";
      ctx.fillStyle = pal.mutedInk;
      fitFontSize(ctx, subTxt, maxCalloutW, 22, 14, (s) => `700 ${s}px "JetBrains Mono", monospace`);
      ctx.fillText(subTxt, leftX, 66);
    } else {
      const headTxt = callout.headline || "";
      ctx.fillStyle = pal.ink;
      fitFontSize(ctx, headTxt, maxCalloutW, 34, 20, (s) => `700 ${s}px "Oswald", sans-serif`);
      ctx.fillText(headTxt, leftX, 14);
      if (callout.sub) {
        ctx.fillStyle = pal.mutedInk;
        fitFontSize(ctx, callout.sub, maxCalloutW, 18, 13, (s) => `600 ${s}px "JetBrains Mono", monospace`);
        ctx.fillText(callout.sub, leftX, 46);
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Fluid camera track (Linhas de Fronteira)
  // Waypoints accept:
  //   { t, lon, lat, zoom }                         absolute time
  //   { at: "cap3_x", phase: 0.4, lon, lat, zoom }  time from narration.segmentBounds
  //   { at: "cap3_x", offset: 1.2, ... }            seconds after speechStart
  //   { followRoute: "r_id", zoom?, lag? }          camera rides the arrow head while it draws
  // The track is a monotone cubic spline (lon, lat, log-zoom): it passes through each key
  // without stopping, only easing at real direction changes and at the very ends.
  // ---------------------------------------------------------------------------
  function resolveWaypointTime(wp, project) {
    if (typeof wp.t === "number") return wp.t;
    if (!wp.at) return null;
    const bounds = (project.narration && project.narration.segmentBounds) || [];
    const b = bounds.find((x) => x.id === wp.at);
    if (!b) return null;
    const s0 = b.speechStart ?? b.start;
    const s1 = b.speechEnd ?? b.end;
    if (typeof wp.phase === "number") return s0 + clamp(wp.phase) * (s1 - s0);
    return s0 + (wp.offset || 0);
  }

  function pointAlongLonLat(points, frac) {
    if (!points || !points.length) return null;
    if (points.length === 1) return points[0];
    const seg = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const [a0, b0] = points[i];
      const [a1, b1] = points[i + 1];
      const k = Math.cos(((b0 + b1) * 0.5 * Math.PI) / 180);
      const d = Math.hypot((a1 - a0) * k, b1 - b0);
      seg.push(d);
      total += d;
    }
    let target = clamp(frac) * total;
    for (let i = 0; i < seg.length; i++) {
      if (target <= seg[i] || i === seg.length - 1) {
        const u = seg[i] > 0 ? clamp(target / seg[i]) : 0;
        return [
          lerp(points[i][0], points[i + 1][0], u),
          lerp(points[i][1], points[i + 1][1], u),
        ];
      }
      target -= seg[i];
    }
    return points[points.length - 1];
  }

  // Map elements may be anchored to a narration chapter instead of absolute seconds:
  //   { "at": "cap3_x", "phase": [0.1, 0.7] }  -> start/end inside that chapter's speech
  //   cities: { "at": "cap3_x", "phase": 0.3 }  -> appearAt
  // Absolute numbers, when present, always win.
  function resolveChapterAnchors(project) {
    const bounds = (project.narration && project.narration.segmentBounds) || [];
    if (!bounds.length || !project.map) return;
    const span = (id) => {
      const b = bounds.find((x) => x.id === id);
      if (!b) return null;
      return [b.speechStart ?? b.start, b.speechEnd ?? b.end];
    };
    const atPhase = (s, p) => s[0] + clamp(p) * (s[1] - s[0]);
    const fixRange = (item, defEnd) => {
      if (!item || !item.at || typeof item.start === "number") return;
      const s = span(item.at);
      if (!s) return;
      const ph = Array.isArray(item.phase) ? item.phase : [item.phase ?? 0, defEnd];
      item.start = +atPhase(s, ph[0]).toFixed(3);
      item.end = +atPhase(s, ph[1] ?? defEnd).toFixed(3);
      if (item.end <= item.start + 0.3) item.end = +(item.start + 0.3).toFixed(3);
    };
    (project.map.territories || []).forEach((x) => fixRange(x, 0.6));
    (project.map.routes || []).forEach((x) => fixRange(x, 0.85));
    const acts = project.acts || {};
    for (const key of ["act1", "act3"]) {
      ((acts[key] && acts[key].callouts) || []).forEach((x) => fixRange(x, 1.0));
    }
    (project.map.cities || []).forEach((c) => {
      if (!c.at || typeof c.appearAt === "number") return;
      const s = span(c.at);
      if (s) c.appearAt = +atPhase(s, typeof c.phase === "number" ? c.phase : 0.2).toFixed(3);
    });
  }

  const _camTrackCache = { sig: null, track: null };

  function buildAct3CameraTrack(project, tStart, startState) {
    const wps = project.map.cameraWaypoints;
    if (!wps || !wps.length) return null;

    const sig = JSON.stringify([
      wps,
      tStart,
      startState,
      (project.narration && project.narration.segmentBounds) || null,
      wps.some((w) => w.followRoute) ? project.map.routes : null,
    ]);
    if (_camTrackCache.sig === sig) return _camTrackCache.track;

    const raw = [];
    let lastZoom = startState.zoom;
    const resolved = wps
      .map((wp, idx) => ({ wp, idx, t: resolveWaypointTime(wp, project) }))
      .filter((x) => x.wp.followRoute || x.t !== null)
      .sort((a, b) => {
        const ta = a.wp.followRoute ? routeStart(a.wp) : a.t;
        const tb = b.wp.followRoute ? routeStart(b.wp) : b.t;
        return ta - tb || a.idx - b.idx;
      });

    function routeStart(wp) {
      const r = (project.map.routes || []).find((x) => x.id === wp.followRoute);
      return r ? r.start : Infinity;
    }

    for (const { wp, t } of resolved) {
      if (wp.followRoute) {
        const r = (project.map.routes || []).find((x) => x.id === wp.followRoute);
        if (!r || !r.points || r.points.length < 2) continue;
        const z = wp.zoom ?? lastZoom;
        const lag = clamp(wp.lag ?? 0.12, 0, 0.5);
        const span = Math.max(0.3, r.end - r.start);
        const n = Math.max(3, Math.ceil(span / 0.55) + 1);
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1);
          const p = clamp(easeInOutCubic(u) - lag * Math.sin(u * Math.PI));
          const pt = pointAlongLonLat(r.points, p);
          raw.push({ t: r.start + span * u, lon: pt[0], lat: pt[1], zoom: z, follow: true });
        }
        lastZoom = z;
      } else {
        if (typeof wp.lon !== "number" || typeof wp.lat !== "number") continue;
        const z = wp.zoom ?? lastZoom;
        raw.push({ t, lon: wp.lon, lat: wp.lat, zoom: z, follow: false });
        lastZoom = z;
      }
    }

    // Start exactly where Act 2 left the camera, so the hand-off never jumps
    const keys = [{ t: tStart, lon: startState.lon, lat: startState.lat, zoom: startState.zoom, follow: false }];
    raw.sort((a, b) => a.t - b.t);
    for (const k of raw) {
      const kt = Math.max(k.t, tStart + 0.9);
      const prev = keys[keys.length - 1];
      if (k.follow && !prev.follow) {
        // Arrow starts far from where the camera is: skip early samples and
        // "catch" the arrow mid-flight instead of whipping across the map.
        const kk = Math.cos(((k.lat + prev.lat) * 0.5 * Math.PI) / 180);
        const dist = Math.hypot((k.lon - prev.lon) * kk, k.lat - prev.lat);
        const maxSpeed = 16 / Math.max(0.4, Math.min(prev.zoom, k.zoom));
        if (dist / Math.max(0.05, kt - prev.t) > maxSpeed) continue;
      }
      if (kt <= prev.t + 0.25) {
        if (keys.length > 1) keys[keys.length - 1] = { ...k, t: prev.t };
        else keys.push({ ...k, t: prev.t + 0.9 });
      } else {
        keys.push({ ...k, t: kt });
      }
    }
    if (keys.length < 2) return null;

    const ts = keys.map((k) => k.t);
    const ch = {
      lon: keys.map((k) => k.lon),
      lat: keys.map((k) => k.lat),
      lz: keys.map((k) => Math.log(Math.max(0.05, k.zoom))),
    };
    const tangents = {};
    for (const name of Object.keys(ch)) tangents[name] = monotoneTangents(ts, ch[name]);

    // Long jumps between free waypoints pull back a little mid-flight (map "breathes out")
    const dips = [];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (a.follow && b.follow) {
        dips.push(0);
        continue;
      }
      const k = Math.cos(((a.lat + b.lat) * 0.5 * Math.PI) / 180);
      const dist = Math.hypot((b.lon - a.lon) * k, b.lat - a.lat);
      dips.push(Math.min(0.25, dist / 140));
    }

    const track = { ts, ch, tangents, dips };
    _camTrackCache.sig = sig;
    _camTrackCache.track = track;
    return track;
  }

  function monotoneTangents(ts, vs) {
    const n = vs.length;
    const m = new Array(n).fill(0);
    if (n < 3) return m;
    const h = [];
    const d = [];
    for (let i = 0; i < n - 1; i++) {
      h.push(Math.max(1e-4, ts[i + 1] - ts[i]));
      d.push((vs[i + 1] - vs[i]) / h[i]);
    }
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) {
        m[i] = 0;
      } else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    // Ends ease in/out (zero velocity at the very start and very end of the track)
    m[0] = 0;
    m[n - 1] = 0;
    return m;
  }

  function hermite(t0, t1, v0, v1, m0, m1, t) {
    const h = Math.max(1e-4, t1 - t0);
    const s = clamp((t - t0) / h);
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * v0 +
      (s3 - 2 * s2 + s) * h * m0 +
      (-2 * s3 + 3 * s2) * v1 +
      (s3 - s2) * h * m1
    );
  }

  function sampleCameraTrack(track, t) {
    const { ts, ch, tangents, dips } = track;
    const n = ts.length;
    if (t <= ts[0]) return { lon: ch.lon[0], lat: ch.lat[0], zoom: Math.exp(ch.lz[0]) };
    if (t >= ts[n - 1]) {
      return { lon: ch.lon[n - 1], lat: ch.lat[n - 1], zoom: Math.exp(ch.lz[n - 1]) };
    }
    let i = 0;
    while (i < n - 2 && t > ts[i + 1]) i++;
    const out = {};
    for (const name of ["lon", "lat", "lz"]) {
      out[name] = hermite(ts[i], ts[i + 1], ch[name][i], ch[name][i + 1], tangents[name][i], tangents[name][i + 1], t);
    }
    const u = clamp((t - ts[i]) / Math.max(1e-4, ts[i + 1] - ts[i]));
    const sn = Math.sin(u * Math.PI);
    out.lz -= dips[i] * sn * sn;
    return { lon: out.lon, lat: out.lat, zoom: Math.exp(out.lz) };
  }

  function getCameraState(t, project) {
    const acts = project.acts;
    const tA1End = acts.act1.end || 4.0;
    const tA2End = acts.act2.end || 9.0;
    const tEndCard = acts.act3.endCardAt || (project.duration - 2.5);
    const dur = project.duration || 15.0;

    const focus = project.map.focusPoint || { lon: 103.8, lat: 46.8 };
    const camCfg = project.map.camera || {};
    const startLon = camCfg.startLon ?? 114.8;
    const startLat = camCfg.startLat ?? 49.8;
    const startZoom = camCfg.startZoom ?? 4.1;
    const focusZoom = camCfg.focusZoom ?? 1.88;
    const act3StartLon = camCfg.act3StartLon ?? (focus.lon - 1.3);
    const act3StartLat = camCfg.act3StartLat ?? (focus.lat - 2.3);
    const act3StartZoom = camCfg.act3StartZoom ?? Math.max(1.2, focusZoom * 0.85);
    const endLon = camCfg.endLon ?? 83.5;
    const endLat = camCfg.endLat ?? 42.2;
    const endZoom = camCfg.endZoom ?? 0.52;

    if (t < tA1End) {
      const pPull = easeOutExpo(invLerp(0.05, Math.min(1.85, tA1End * 0.35), t));
      const pDrift = invLerp(Math.min(1.85, tA1End * 0.35), tA1End, t);
      const lon = lerp(startLon, focus.lon, pPull) - pDrift * 0.35;
      const lat = lerp(startLat, focus.lat + 0.5, pPull) - pDrift * 0.2;
      const zoom = lerp(startZoom, focusZoom, pPull) - pDrift * 0.08;
      const rot = lerp(-0.045, 0.0, pPull);
      return { lon, lat, zoom, rot };
    }

    if (t < tA2End) {
      const flyStart = tA2End - 0.95;
      const p = invLerp(tA1End, flyStart, t);
      const pDive = easeInOutCubic(invLerp(flyStart, tA2End + 0.05, t));
      const baseLon = lerp(focus.lon - 0.35, focus.lon - 1.2, p);
      const baseLat = lerp(focus.lat + 0.3, focus.lat - 0.5, p);
      const lon = lerp(baseLon, act3StartLon, pDive);
      const lat = lerp(baseLat, act3StartLat, pDive);
      const zoom = lerp(focusZoom - 0.08, act3StartZoom, p) + Math.sin(pDive * Math.PI) * 0.14;
      const rot = lerp(0.0, -0.01, p) * (1 - pDive);
      return { lon, lat, zoom, rot };
    }

    // Fluid multi-chapter camera track during Act 3 (continuous spline, no stop at each waypoint)
    const track = buildAct3CameraTrack(project, tA2End, {
      lon: act3StartLon,
      lat: act3StartLat,
      zoom: act3StartZoom,
    });
    if (track) {
      const s = sampleCameraTrack(track, t);
      // Gentle "breathing" so the map never freezes between moves (deterministic, tiny)
      const breath = invLerp(tA2End, tA2End + 1.2, t);
      const pHold = invLerp(tEndCard, dur, t);
      const zoom = s.zoom * (1 + 0.012 * Math.sin(t * 0.43) * breath) * (1 - 0.025 * pHold);
      const rot = 0.0035 * Math.sin(t * 0.21 + 0.6) * breath;
      return { lon: s.lon, lat: s.lat, zoom, rot };
    }

    const pExp = easeInOutCubic(invLerp(tA2End, tEndCard, t));
    const pHold = invLerp(tEndCard, dur, t);
    const lon = lerp(act3StartLon, endLon, pExp) - pHold * 0.2;
    const lat = lerp(act3StartLat, endLat, pExp);
    const zoom = lerp(act3StartZoom, endZoom, pExp) - pHold * 0.012;
    return { lon, lat, zoom, rot: 0 };
  }

  let PROJECT = null;
  let INITIAL_PROJECT_CLONE = null;
  let PORTRAIT_IMG = null;
  let PAPER_CANVAS = null;
  let BASE_MAP_CANVAS = null;
  let RED_HATCH = null;
  let YELLOW_HATCH = null;
  let ATTACKER_HATCH = null;
  let ALLIED_HATCH = null;
  let RED_PATTERN = null;
  let YELLOW_PATTERN = null;
  let ATTACKER_PATTERN = null;
  let ALLIED_PATTERN = null;
  let SUBTITLE_PHRASES = [];

  let currentTime = 0;
  let isPlaying = false;
  let lastRafTs = null;
  let isRenderMode = false;

  const canvas = document.getElementById("stageCanvas");
  const ctx = canvas.getContext("2d");
  const mixAudio = document.getElementById("mixAudio");

  function getFocusRings() {
    const mapData = window.VOX_MAP_DATA;
    if (PROJECT && PROJECT.map && PROJECT.map.focusCountry && mapData && mapData.countries) {
      const target = String(PROJECT.map.focusCountry).toLowerCase();
      for (const c of mapData.countries) {
        if ((c.name || "").toLowerCase() === target || (c.iso || "").toLowerCase() === target) {
          if (c.rings && c.rings.length > 0) return c.rings;
        }
      }
    }
    if (mapData && mapData.focusRings && mapData.focusRings.length > 0) {
      return mapData.focusRings;
    }
    if (mapData && mapData.mongolia && mapData.mongolia.length > 0) {
      return mapData.mongolia;
    }
    return [PROJECT.map.homelandPolygon];
  }

  // Resolve real country geographic borders from Natural Earth VOX_MAP_DATA (no shapeless blobs!)
  function resolveTerritoryRings(terr) {
    const mapData = window.VOX_MAP_DATA;
    if (terr.countries && terr.countries.length > 0 && mapData && mapData.countries) {
      const wanted = new Set(terr.countries.map((c) => String(c).toLowerCase()));
      const rings = [];
      for (const c of mapData.countries) {
        if (wanted.has((c.name || "").toLowerCase()) || wanted.has((c.iso || "").toLowerCase())) {
          for (const r of c.rings) rings.push(r);
        }
      }
      if (rings.length > 0) return rings;
    }
    if (terr.useRealFocus || terr.useRealMongolia) {
      return getFocusRings();
    }
    return terr.polygon ? [terr.polygon] : [];
  }

  function renderFrame(t) {
    if (!PROJECT || !BASE_MAP_CANVAS) return;
    const dur = PROJECT.duration || 15.0;
    const time = clamp(t, 0, dur);
    const pal = PROJECT.palette;
    const acts = PROJECT.acts;

    const tA1End = acts.act1.end || 4.0;
    const tA2Start = acts.act2.start || tA1End;
    const tA2End = acts.act2.end || 9.0;
    const tA3Start = acts.act3.start || tA2End;
    const tEndCard = acts.act3.endCardAt || (dur - 2.55);
    const tHoldStart = dur - (acts.act3.holdSeconds || 2.0);

    // 0. Base paper background
    ctx.drawImage(PAPER_CANVAS, 0, 0);

    // 1. Camera & Real Cartographic Map (Z0 + Z1)
    const cam = getCameraState(time, PROJECT);
    const [camMapX, camMapY] = lonLatToMap(cam.lon, cam.lat);

    const p12 = easeInOutCubic(invLerp(tA1End - 0.15, tA1End + 0.65, time));
    const p23 = easeInOutCubic(invLerp(tA2End - 0.85, tA2End + 0.05, time));
    const screenCenterY = lerp(lerp(H * 0.45, H * 0.52, p12), H * 0.47, p23);
    const screenCenterX = W * 0.5;

    function mapToScreen(mx, my) {
      const dx = (mx - camMapX) * cam.zoom;
      const dy = (my - camMapY) * cam.zoom;
      const cos = Math.cos(cam.rot);
      const sin = Math.sin(cam.rot);
      return [
        screenCenterX + dx * cos - dy * sin,
        screenCenterY + dx * sin + dy * cos,
      ];
    }

    ctx.save();
    ctx.translate(screenCenterX, screenCenterY);
    ctx.rotate(cam.rot);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-camMapX, -camMapY);

    ctx.drawImage(BASE_MAP_CANVAS, -MAP_PAD_X, -MAP_PAD_Y);

    // --- ACT 1 MAP LAYER: Highlight focus region contour ---
    const focusRings = getFocusRings();
    const pFocusDraw = easeInOutCubic(invLerp(1.0, 2.1, time));
    const pFocusFadeToRed = easeInOutCubic(invLerp(tA3Start, tA3Start + 0.5, time));
    if (pFocusDraw > 0) {
      for (const ring of focusRings) {
        const pts = ring.map(([lon, lat]) => lonLatToMap(lon, lat));
        const fillAlpha = clamp(invLerp(1.3, 2.2, time)) * (1 - pFocusFadeToRed * 0.85);
        if (fillAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = fillAlpha;
          ctx.beginPath();
          pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.closePath();
          ctx.fillStyle = YELLOW_PATTERN;
          ctx.fill();
          ctx.restore();
        }

        ctx.save();
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 3.2 / Math.sqrt(cam.zoom);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.globalAlpha = 1 - pFocusFadeToRed * 0.45;
        drawProgressivePolyline(ctx, pts, pFocusDraw, true);
        ctx.restore();
      }
    }

    // --- ACT 3 MAP LAYER: Real Geographic Country Territories (SEPARATE from Military Routes!) ---
    if (time >= tA3Start - 0.08) {
      for (const terr of PROJECT.map.territories || []) {
        const pTerr = easeOutCubic(invLerp(terr.start, terr.end, time));
        if (pTerr <= 0.005) continue;

        const rings = resolveTerritoryRings(terr);
        if (!rings.length) continue;

        const role = terr.role || "attacked";
        const fillPat =
          role === "attacker"
            ? ATTACKER_PATTERN
            : role === "allied"
              ? ALLIED_PATTERN
              : RED_PATTERN;
        const strokeCol =
          role === "attacker"
            ? "#362C22"
            : role === "allied"
              ? "#2E4A60"
              : pal.territoryRed;

        // Compute aggregate bounding box of this territory in map pixels for directional sweep
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const mapRings = rings.map((ring) =>
          ring.map(([lon, lat]) => {
            const [px, py] = lonLatToMap(lon, lat);
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            return [px, py];
          })
        );

        ctx.save();

        // Optional geographic clipBounds (e.g., Western Russia or Northern Italy) clipped cleanly inside real country borders
        if (terr.clipBounds) {
          const [cx0, cy0] = lonLatToMap(terr.clipBounds.minLon, terr.clipBounds.maxLat);
          const [cx1, cy1] = lonLatToMap(terr.clipBounds.maxLon, terr.clipBounds.minLat);
          ctx.beginPath();
          ctx.rect(cx0, cy0, cx1 - cx0, cy1 - cy0);
          ctx.clip();
          minX = Math.max(minX, cx0);
          maxX = Math.min(maxX, cx1);
          minY = Math.max(minY, cy0);
          maxY = Math.min(maxY, cy1);
        }

        // Directional territorial occupation sweep (keeps country borders 100% locked to real geography!)
        const dir = terr.revealDir || "fade";
        if (dir !== "fade" && pTerr < 0.999) {
          const pad = 12;
          const spanX = Math.max(1, maxX - minX + pad * 2);
          const spanY = Math.max(1, maxY - minY + pad * 2);
          ctx.beginPath();
          if (dir === "west") {
            ctx.rect(maxX + pad - spanX * pTerr, minY - pad, spanX * pTerr, spanY);
          } else if (dir === "east") {
            ctx.rect(minX - pad, minY - pad, spanX * pTerr, spanY);
          } else if (dir === "south") {
            ctx.rect(minX - pad, minY - pad, spanX, spanY * pTerr);
          } else if (dir === "north") {
            ctx.rect(minX - pad, maxY + pad - spanY * pTerr, spanX, spanY * pTerr);
          } else {
            ctx.rect(minX - pad, minY - pad, spanX, spanY);
          }
          ctx.clip();
        }

        // Fill & stroke every real geographic polygon belonging to these countries
        ctx.beginPath();
        for (const pts of mapRings) {
          pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.closePath();
        }

        ctx.globalAlpha = (dir === "fade" ? pTerr : clamp(pTerr * 1.45)) * 0.94;
        ctx.fillStyle = fillPat;
        ctx.fill();

        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = (role === "attacker" ? 2.6 : 2.8) / Math.sqrt(cam.zoom);
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.restore();
      }

      // --- ACT 3 MILITARY ROUTES (Drawn arrows, visually distinct from controlled territories) ---
      for (const route of PROJECT.map.routes || []) {
        const pRoute = easeInOutCubic(invLerp(route.start, route.end, time));
        if (pRoute <= 0.01) continue;

        const rawPts = route.points.map(([lon, lat]) => lonLatToMap(lon, lat));
        const smoothPts = sampleSmoothCurve(rawPts, 14);

        ctx.save();
        ctx.strokeStyle = "rgba(246, 241, 229, 0.90)";
        ctx.lineWidth = 10.5 / Math.sqrt(cam.zoom);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (route.style === "dashed") {
          ctx.setLineDash([18 / Math.sqrt(cam.zoom), 13 / Math.sqrt(cam.zoom)]);
        }
        drawProgressivePolyline(ctx, smoothPts, pRoute, false);

        ctx.strokeStyle = pal.routeCrimson || "#7A1114";
        ctx.lineWidth = 6.0 / Math.sqrt(cam.zoom);
        const head = drawProgressivePolyline(ctx, smoothPts, pRoute, false);
        ctx.setLineDash([]);

        if (head) {
          drawEditorialArrowHead(
            ctx,
            head.tip[0],
            head.tip[1],
            head.angle,
            23 / Math.sqrt(cam.zoom),
            pal.routeCrimson || "#7A1114"
          );
        }
        ctx.restore();
      }
    }

    // Map City Pins
    for (const city of PROJECT.map.cities || []) {
      const pCity = easeOutBack(invLerp(city.appearAt, city.appearAt + 0.35, time));
      if (pCity <= 0.01) continue;
      const act2Dim =
        1 -
        0.65 *
          easeInOutCubic(invLerp(tA2Start, tA2Start + 0.5, time)) *
          (1 - easeInOutCubic(invLerp(tA2End - 0.9, tA2End - 0.1, time)));
      const [cx, cy] = lonLatToMap(city.lon, city.lat);
      ctx.save();
      ctx.globalAlpha = clamp(pCity) * act2Dim;
      const r = (city.major ? 6.5 : 4.8) / Math.sqrt(cam.zoom);
      ctx.fillStyle = pal.paper;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = city.major ? pal.ink : pal.routeCrimson;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `700 ${Math.round(15 / Math.sqrt(cam.zoom))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText(city.name, cx + r * 2.1, cy + r * 0.6);
      ctx.restore();
    }

    ctx.restore(); // End world transform

    // =========================================================================
    // SCREEN-SPACE EDITORIAL OVERLAYS, PARALLAX COLLAGES & TYPOGRAPHY (Z2 - Z4)
    // =========================================================================

    // --- ACT 1 EDITORIAL CALLOUTS ---
    const act1Exit = easeInOutCubic(invLerp(tA1End - 0.25, tA1End + 0.35, time));
    if (act1Exit < 0.99) {
      const a1 = 1 - act1Exit;
      const [fx, fy] = lonLatToMap(PROJECT.map.focusPoint.lon, PROJECT.map.focusPoint.lat);
      const [sx, sy] = mapToScreen(fx, fy);

      const pDoc1 = easeOutCubic(invLerp(0.85, 1.65, time));
      if (pDoc1 > 0.01) {
        ctx.save();
        const slipX = lerp(-240, 315, pDoc1) - act1Exit * 180;
        const slipY = 230 - act1Exit * 120;
        ctx.translate(slipX, slipY);
        ctx.rotate(-0.025);
        ctx.globalAlpha = pDoc1 * a1;
        ctx.shadowColor = "rgba(24, 19, 12, 0.20)";
        ctx.shadowBlur = 22;
        ctx.shadowOffsetX = 6;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = pal.documentBg;
        ctx.fillRect(-235, -48, 470, 96);
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = "rgba(110, 96, 72, 0.5)";
        ctx.lineWidth = 2;
        ctx.strokeRect(-235, -48, 470, 96);
        ctx.fillStyle = pal.highlightYellow;
        ctx.fillRect(-235, -48, 12, 96);
        ctx.fillStyle = pal.mutedInk;
        ctx.font = '700 17px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(acts.act1.atlasHeader || "ATLAS HISTÓRICO · ÁSIA", -205, -10);
        ctx.fillStyle = pal.ink;
        ctx.font = '700 22px "Oswald", sans-serif';
        ctx.fillText(PROJECT.assets.documentStamp || "MARCO HISTÓRICO", -205, 24);
        ctx.restore();
      }

      const pLine = easeOutCubic(invLerp(1.35, 2.0, time));
      if (pLine > 0.01) {
        const elbowX = sx + 84;
        const elbowY = sy - 134;
        const endX = Math.min(W - 88, elbowX + 230);
        const endY = elbowY;

        ctx.save();
        ctx.globalAlpha = a1;
        ctx.fillStyle = pal.ink;
        ctx.beginPath();
        ctx.arc(sx, sy, 8 * clamp(pLine * 2), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = pal.highlightYellow;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 15 * clamp(pLine * 1.5), 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 3.2;
        drawProgressivePolyline(ctx, [[sx, sy], [elbowX, elbowY], [endX, endY]], pLine, false);

        const pLabel = easeOutCubic(invLerp(1.6, 2.1, time));
        if (pLabel > 0.01) {
          ctx.globalAlpha = pLabel * a1;
          const labelX = elbowX + 8;
          const labelY = elbowY - 22;
          const regionStr = acts.act1.regionLabel || "MONGÓLIA";
          ctx.font = '700 38px "Oswald", "Arial Narrow", sans-serif';
          const lblW = Math.max(180, ctx.measureText(regionStr).width + 32);
          drawHighlighterStroke(ctx, labelX - 6, labelY - 38, lblW, 44, pLabel, pal.highlightYellow, -0.012);
          ctx.fillStyle = pal.ink;
          ctx.textAlign = "left";
          ctx.fillText(regionStr, labelX + 4, labelY - 3);

          ctx.fillStyle = pal.mutedInk;
          ctx.font = '700 18px "JetBrains Mono", monospace';
          ctx.fillText(acts.act1.coordinates || "", labelX + 4, elbowY + 28);
        }
        ctx.restore();
      }

      const yearAppear = acts.act1.yearAppearAt ?? 1.72;
      const pYear = easeOutExpo(invLerp(yearAppear, yearAppear + 0.72, time));
      if (pYear > 0.01) {
        ctx.save();
        const baseY = 1480 + act1Exit * 140;
        ctx.globalAlpha = clamp(pYear * 1.4) * a1;

        ctx.save();
        ctx.shadowColor = "rgba(26, 20, 12, 0.16)";
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = "rgba(243, 237, 224, 0.94)";
        ctx.fillRect(82, baseY - 210, 916, 286);
        ctx.restore();

        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(82, baseY - 210);
        ctx.lineTo(82 + 916 * pYear, baseY - 210);
        ctx.stroke();

        drawHighlighterStroke(
          ctx,
          118,
          baseY - 46,
          390,
          34,
          easeOutCubic(invLerp(yearAppear + 0.22, yearAppear + 0.82, time)),
          pal.highlightYellow,
          -0.008
        );

        ctx.save();
        ctx.beginPath();
        ctx.rect(82, baseY - 206, 916, 220);
        ctx.clip();
        ctx.fillStyle = pal.ink;
        ctx.font = '900 194px "Playfair Display", Georgia, serif';
        ctx.textAlign = "left";
        ctx.fillText(acts.act1.bigYear || "1206", 112, baseY - 22 + (1 - pYear) * 145);
        ctx.restore();

        const pCap = easeOutCubic(invLerp(yearAppear + 0.42, yearAppear + 1.0, time));
        ctx.globalAlpha = pCap * a1;
        ctx.fillStyle = pal.mutedInk;
        ctx.font = '700 23px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(acts.act1.caption || "", 118, baseY + 38);
        ctx.restore();
      }
    }

    // --- ACT 2 COLLAGE: DEPTH WASH + DOCUMENT (Z2) + PORTRAIT (Z3) + TYPOGRAPHY (Z4) ---
    if (time >= tA2Start - 0.15 && time <= tA2End + 0.25) {
      const pEnter = easeOutCubic(invLerp(tA2Start - 0.08, tA2Start + 0.72, time));
      const pFly = easeInCubic(invLerp(tA2End - 0.95, tA2End + 0.05, time));
      const alive = clamp(pEnter) * (1 - pFly);

      ctx.save();
      ctx.fillStyle = `rgba(243, 237, 224, ${0.42 * alive})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();

      const docEnter = easeOutCubic(invLerp(tA2Start - 0.05, tA2Start + 0.82, time));
      const docX = lerp(-360, 415, docEnter) - pFly * 460;
      const docY = lerp(520, 405, docEnter) - pFly * 240;
      const docScale = 1 + pFly * 0.42;
      ctx.save();
      ctx.translate(docX, docY);
      ctx.scale(docScale, docScale);
      drawHistoricalDocument(ctx, {
        x: 0,
        y: 0,
        w: 650,
        h: 310,
        rot: lerp(-0.11, -0.052, docEnter) - pFly * 0.08,
        alpha: docEnter * (1 - pFly),
        stamp: PROJECT.assets.documentStamp,
        title: PROJECT.assets.documentTitle,
        excerpt: PROJECT.assets.documentExcerpt,
        meta: PROJECT.assets.documentMeta,
        bg: pal.documentBg,
      });
      ctx.restore();

      if (PORTRAIT_IMG && PORTRAIT_IMG.complete) {
        const pPort = easeOutExpo(invLerp(tA2Start + 0.02, tA2Start + 0.88, time));
        const idleBreath = Math.sin((time - (tA2Start + 0.5)) * 1.6) * 5;
        const portX = lerp(W + 460, W * 0.54, pPort) + pFly * 580;
        const portY = lerp(940, 865, pPort) + idleBreath - pFly * 210;
        const portRot = lerp(0.11, -0.022, pPort) + pFly * 0.09;
        const baseScale = (PROJECT.assets.portraitScale || 0.82);
        const portScale = lerp(baseScale + 0.08, baseScale, pPort) * (1 + pFly * 0.88);
        const drawW = PORTRAIT_IMG.naturalWidth * portScale;
        const drawH = PORTRAIT_IMG.naturalHeight * portScale;

        ctx.save();
        ctx.globalAlpha = clamp(pPort * 1.5) * (1 - pFly);
        ctx.translate(portX, portY);
        ctx.rotate(portRot);
        ctx.shadowColor = "rgba(22, 16, 10, 0.34)";
        ctx.shadowBlur = 44;
        ctx.shadowOffsetX = -14;
        ctx.shadowOffsetY = 26;
        ctx.drawImage(PORTRAIT_IMG, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      const pNameIn = easeOutCubic(invLerp(tA2Start + 0.22, tA2Start + 0.78, time));
      const tTrans = acts.act2.transformAt || (tA2Start + 2.2);
      const tHigh = acts.act2.highlightAt || (tTrans + 0.42);
      const pTrans = easeInOutCubic(invLerp(tTrans, tTrans + 0.52, time));
      const pHigh = easeOutCubic(invLerp(tHigh, tHigh + 0.65, time));

      if (pNameIn > 0.01) {
        const cardX = W * 0.5;
        const cardY = lerp(1545, 1455, pNameIn) + pFly * 420;
        const cardScale = 1 + pFly * 0.55;

        ctx.save();
        ctx.globalAlpha = pNameIn * (1 - pFly);
        ctx.translate(cardX, cardY);
        ctx.scale(cardScale, cardScale);

        ctx.save();
        ctx.shadowColor = "rgba(24, 18, 12, 0.22)";
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 12;
        ctx.fillStyle = "rgba(246, 241, 229, 0.96)";
        ctx.fillRect(-450, -122, 900, 236);
        ctx.restore();

        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 3;
        ctx.strokeRect(-450, -122, 900, 236);

        ctx.textAlign = "center";
        if (pTrans < 0.5) {
          const initTagTxt = acts.act2.initialTag || "LÍDER DAS ESTEPES · NOME ORIGINAL";
          fitFontSize(ctx, initTagTxt, 820, 22, 14, (s) => `700 ${s}px "JetBrains Mono", monospace`);
          ctx.fillStyle = pal.mutedInk;
          ctx.globalAlpha = pNameIn * (1 - pFly) * (1 - pTrans * 2);
          ctx.fillText(initTagTxt, 0, -74);
        } else {
          const roleTagTxt = acts.act2.roleTag || "SOBERANO UNIVERSAL";
          fitFontSize(ctx, roleTagTxt, 820, 22, 14, (s) => `700 ${s}px "JetBrains Mono", monospace`);
          ctx.fillStyle = pal.territoryRed;
          ctx.globalAlpha = pNameIn * (1 - pFly) * ((pTrans - 0.5) * 2);
          ctx.fillText(roleTagTxt, 0, -74);
        }

        ctx.save();
        ctx.globalAlpha = pNameIn * (1 - pFly);
        ctx.beginPath();
        ctx.rect(-432, -58, 864, 146);
        ctx.clip();

        const initTxt = acts.act2.initialName || "TEMÜJIN";
        const finalTxt = acts.act2.finalName || "GÊNGIS KHAN";
        const act2Font = (s) => `700 ${s}px "Oswald", "Arial Narrow", sans-serif`;
        const initFontSize = fitFontSize(ctx, initTxt, 800, 108, 40, act2Font);
        const finalFontSize = fitFontSize(ctx, finalTxt, 800, 112, 40, act2Font);

        if (pHigh > 0.005) {
          ctx.font = `700 ${finalFontSize}px "Oswald", "Arial Narrow", sans-serif`;
          const hw = Math.min(820, ctx.measureText(finalTxt).width + 64);
          drawHighlighterStroke(ctx, -hw / 2, -24, hw, 90, pHigh, pal.highlightYellow, -0.011);
        }

        if (pTrans < 0.99) {
          ctx.save();
          const outY = 54 - pTrans * 130;
          ctx.globalAlpha = (1 - pTrans) * pNameIn * (1 - pFly);
          ctx.fillStyle = pal.ink;
          ctx.font = `700 ${initFontSize}px "Oswald", "Arial Narrow", sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(initTxt, 0, outY);

          const strikeP = clamp(invLerp(tTrans - 0.14, tTrans + 0.14, time));
          if (strikeP > 0) {
            const sw = Math.min(760, ctx.measureText(initTxt).width + 44);
            ctx.strokeStyle = pal.territoryRed;
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.moveTo(-sw / 2, outY - 32);
            ctx.lineTo(-sw / 2 + sw * strikeP, outY - 32);
            ctx.stroke();
          }
          ctx.restore();
        }

        if (pTrans > 0.05) {
          ctx.save();
          const inY = 54 + (1 - pTrans) * 130;
          ctx.globalAlpha = clamp((pTrans - 0.05) / 0.75) * pNameIn * (1 - pFly);
          ctx.fillStyle = pal.ink;
          ctx.font = `700 ${finalFontSize}px "Oswald", "Arial Narrow", sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(finalTxt, 0, inY);
          ctx.restore();
        }

        ctx.restore();
        ctx.restore();
      }
    }

    // --- ACT 3 HUD: YEAR COUNTER, TERRITORY vs ROUTES LEGEND & FINAL END-CARD ---
    if (time >= tA3Start - 0.15) {
      const pAct3In = easeOutCubic(invLerp(tA3Start - 0.05, tA3Start + 0.45, time));
      const pEndCard = easeOutExpo(invLerp(tEndCard, tEndCard + 0.58, time));

      const hudAlpha = pAct3In * (1 - pEndCard * 0.85);
      if (hudAlpha > 0.01) {
        const yStart = acts.act3.yearStart || 1206;
        const yEnd = acts.act3.yearEnd || 1227;
        const pYearProg = clamp(invLerp(tA3Start + 0.1, tEndCard - 0.25, time));
        const rawCurYear = Math.round(lerp(yStart, yEnd, pYearProg));
        const curYear = rawCurYear === 0 ? (yEnd > 0 ? 1 : -1) : rawCurYear;
        const curYearText = curYear < 0 ? `${Math.abs(curYear)} a.C.` : String(curYear);

        ctx.save();
        ctx.globalAlpha = hudAlpha;
        ctx.shadowColor = "rgba(24, 18, 12, 0.16)";
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = "rgba(243, 237, 224, 0.95)";
        ctx.fillRect(68, 150, 944, 154);
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(68, 150, 944, 154);

        ctx.fillStyle = pal.mutedInk;
        const mapHeaderTxt = acts.act3.mapHeader || "EXPANSÃO TERRITORIAL · ÁSIA";
        fitFontSize(ctx, mapHeaderTxt, 610, 20, 13, (s) => `700 ${s}px "JetBrains Mono", monospace`);
        ctx.textAlign = "left";
        ctx.fillText(mapHeaderTxt, 98, 198);

        const mapTitle = acts.act3.mapTitle || "IMPÉRIO MONGOL";
        fitFontSize(ctx, mapTitle, 550, 46, 26, (s) => `700 ${s}px "Oswald", sans-serif`);
        const mtW = Math.min(580, ctx.measureText(mapTitle).width + 44);
        drawHighlighterStroke(ctx, 96, 212, mtW, 58, pAct3In, pal.highlightYellow, -0.006);
        ctx.fillStyle = pal.ink;
        ctx.fillText(mapTitle, 106, 258);

        ctx.fillStyle = pal.territoryRed;
        ctx.font = curYear < 0 ? '900 68px "Playfair Display", Georgia, serif' : '900 94px "Playfair Display", Georgia, serif';
        ctx.textAlign = "right";
        ctx.fillText(curYearText, 980, curYear < 0 ? 252 : 260);
        ctx.restore();

        // Cartographic Legend (always above subtitle bar!)
        ctx.save();
        ctx.globalAlpha = hudAlpha;
        const legY = 1525;
        ctx.shadowColor = "rgba(24, 18, 12, 0.16)";
        ctx.shadowBlur = 20;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = "rgba(243, 237, 224, 0.95)";
        ctx.fillRect(68, legY, 944, 128);
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = "rgba(22, 22, 20, 0.78)";
        ctx.lineWidth = 2;
        ctx.strokeRect(68, legY, 944, 128);

        const hasAttacker = (PROJECT.map.territories || []).some((tr) => tr.role === "attacker");
        if (hasAttacker) {
          // Auto-spaced 3-item editorial legend (never overlaps regardless of label length!)
          const lbl1 = acts.act3.legendAttacker || "ATACANTE";
          const lbl2 = acts.act3.legendTerritory || "TERRITÓRIO ATACADO";
          const lbl3 = acts.act3.legendRoutes || "OFENSIVAS";
          ctx.font = '700 17px "JetBrains Mono", monospace';
          ctx.textAlign = "left";
          const w1 = 36 + ctx.measureText(lbl1).width;
          const w2 = 36 + ctx.measureText(lbl2).width;
          const w3 = 58 + ctx.measureText(lbl3).width;
          const gap = Math.max(22, Math.min(54, (876 - (w1 + w2 + w3)) / 2));
          let lx = 100;

          // Item 1: Attacker
          ctx.save();
          ctx.translate(lx, legY + 35);
          ctx.fillStyle = ATTACKER_PATTERN;
          ctx.fillRect(0, 0, 28, 24);
          ctx.strokeStyle = "#362C22";
          ctx.lineWidth = 2.2;
          ctx.strokeRect(0, 0, 28, 24);
          ctx.restore();
          ctx.fillStyle = pal.ink;
          ctx.fillText(lbl1, lx + 36, legY + 53);
          lx += w1 + gap;

          // Item 2: Attacked Territory
          ctx.save();
          ctx.translate(lx, legY + 35);
          ctx.fillStyle = RED_PATTERN;
          ctx.fillRect(0, 0, 28, 24);
          ctx.strokeStyle = pal.territoryRed;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(0, 0, 28, 24);
          ctx.restore();
          ctx.fillStyle = pal.ink;
          ctx.fillText(lbl2, lx + 36, legY + 53);
          lx += w2 + gap;

          // Item 3: Offensives
          ctx.strokeStyle = pal.routeCrimson;
          ctx.lineWidth = 4.6;
          ctx.beginPath();
          ctx.moveTo(lx, legY + 47);
          ctx.lineTo(lx + 40, legY + 47);
          ctx.stroke();
          drawEditorialArrowHead(ctx, lx + 44, legY + 47, 0, 12, pal.routeCrimson);
          ctx.fillStyle = pal.ink;
          ctx.fillText(lbl3, lx + 58, legY + 53);
        } else {
          ctx.save();
          ctx.translate(104, legY + 34);
          ctx.fillStyle = RED_PATTERN;
          ctx.fillRect(0, 0, 44, 28);
          ctx.strokeStyle = pal.territoryRed;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(0, 0, 44, 28);
          ctx.restore();

          ctx.fillStyle = pal.ink;
          ctx.font = '700 22px "JetBrains Mono", monospace';
          ctx.textAlign = "left";
          ctx.fillText(acts.act3.legendTerritory || "TERRITÓRIO CONTROLADO", 164, legY + 56);

          ctx.strokeStyle = pal.routeCrimson;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(560, legY + 48);
          ctx.lineTo(618, legY + 48);
          ctx.stroke();
          drawEditorialArrowHead(ctx, 622, legY + 48, 0, 14, pal.routeCrimson);
          ctx.fillText(acts.act3.legendRoutes || "ROTAS MILITARES", 644, legY + 56);
        }

        ctx.strokeStyle = pal.routeCrimson;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([10, 7]);
        ctx.beginPath();
        ctx.moveTo(104, legY + 98);
        ctx.lineTo(154, legY + 98);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = pal.mutedInk;
        ctx.font = '600 17px "JetBrains Mono", monospace';
        ctx.fillText(
          acts.act3.legendDashed || "LINHA TRACEJADA: EXPEDIÇÃO DE RECONHECIMENTO",
          168,
          legY + 104
        );
        ctx.restore();
      }

      // FINAL COMPOSITION (held strictly for final 2.0s)
      if (pEndCard > 0.005) {
        const holdBreath = Math.sin(Math.max(0, time - tHoldStart) * 1.1) * 3;

        ctx.save();
        ctx.fillStyle = `rgba(243, 237, 224, ${0.56 * pEndCard})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = pEndCard * 0.72;
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 2.5;
        const m = 64;
        ctx.beginPath();
        ctx.moveTo(m, m + 120); ctx.lineTo(m, m + 84); ctx.lineTo(m + 36, m + 84);
        ctx.moveTo(W - m, H - m - 160); ctx.lineTo(W - m, H - m - 124); ctx.lineTo(W - m - 36, H - m - 124);
        ctx.stroke();
        ctx.restore();

        drawHistoricalDocument(ctx, {
          x: lerp(1260, 675, pEndCard),
          y: 445,
          w: 540,
          h: 245,
          rot: 0.048,
          alpha: pEndCard * 0.90,
          stamp: acts.act3.endDocStamp || `${acts.act3.yearStart} – ${acts.act3.yearEnd}`,
          title: acts.act3.endDocTitle || acts.act3.mapTitle || "IMPÉRIO MONGOL",
          excerpt:
            acts.act3.endDocExcerpt ||
            "Das estepes da Mongólia às margens do Mar Cáspio — a maior conquista contínua da história.",
          meta: acts.act3.endDocMeta || "SÍNTESE CARTOGRÁFICA",
          bg: pal.documentBg,
        });

        if (PORTRAIT_IMG && PORTRAIT_IMG.complete) {
          const baseScale = (PROJECT.assets.portraitScale || 0.82);
          const portScale = lerp(baseScale - 0.06, baseScale, pEndCard);
          const drawW = PORTRAIT_IMG.naturalWidth * portScale;
          const drawH = PORTRAIT_IMG.naturalHeight * portScale;
          const px = W * 0.46;
          const py = lerp(1080, 860, pEndCard) + holdBreath;

          ctx.save();
          ctx.globalAlpha = pEndCard;
          ctx.translate(px, py);
          ctx.rotate(lerp(-0.04, -0.012, pEndCard));
          ctx.shadowColor = "rgba(20, 15, 10, 0.36)";
          ctx.shadowBlur = 46;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 26;
          ctx.drawImage(PORTRAIT_IMG, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
        }

        const pTitle = easeOutCubic(invLerp(tEndCard + 0.14, tEndCard + 0.56, time));
        const pTitleHigh = easeOutCubic(invLerp(tEndCard + 0.36, tEndCard + 0.72, time));
        ctx.save();
        ctx.globalAlpha = pTitle;
        const ty = lerp(1520, 1415, pTitle);

        ctx.save();
        ctx.shadowColor = "rgba(22, 16, 10, 0.24)";
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 14;
        ctx.fillStyle = "rgba(246, 241, 229, 0.97)";
        ctx.fillRect(74, ty - 115, 932, 268);
        ctx.restore();

        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 3.5;
        ctx.strokeRect(74, ty - 115, 932, 268);

        ctx.fillStyle = pal.territoryRed;
        ctx.fillRect(74, ty - 115, 18, 268);

        const rawTitle = acts.act3.finalTitle || "O início de um império";
        const parts = rawTitle.split(" ");
        const splitIdx = Math.max(1, Math.ceil(parts.length * 0.52));
        const line1 = parts.slice(0, splitIdx).join(" ");
        const line2 = parts.slice(splitIdx).join(" ");

        const endTitleFont = (s) => `900 ${s}px "Playfair Display", Georgia, serif`;
        const l1Sz = fitFontSize(ctx, line1, 840, 72, 34, endTitleFont);
        const l2Sz = fitFontSize(ctx, line2, 840, 84, 36, endTitleFont);

        ctx.font = endTitleFont(l2Sz);
        const l2w = Math.min(820, ctx.measureText(line2).width + 64);
        drawHighlighterStroke(ctx, W * 0.5 + 6 - l2w * 0.5, ty + 16, l2w, 66, pTitleHigh, pal.highlightYellow, -0.008);

        ctx.fillStyle = pal.ink;
        ctx.textAlign = "center";
        ctx.font = endTitleFont(l1Sz);
        ctx.fillText(line1, W * 0.5 + 6, ty - 16);
        ctx.font = endTitleFont(l2Sz);
        ctx.fillText(line2, W * 0.5 + 6, ty + 68);

        const endSubTxt = acts.act3.finalSubtitle || "";
        ctx.fillStyle = pal.mutedInk;
        fitFontSize(ctx, endSubTxt, 840, 22, 13, (s) => `700 ${s}px "JetBrains Mono", monospace`);
        ctx.fillText(endSubTxt, W * 0.5 + 6, ty + 122);
        ctx.restore();
      }
    }

    // --- TIMED EDITORIAL CALLOUTS (Act 1 / Act 3 narrative fact & stat cards) ---
    for (const c of acts.act1.callouts || []) {
      drawEditorialCallout(ctx, time, c, pal);
    }
    for (const c of acts.act3.callouts || []) {
      drawEditorialCallout(ctx, time, c, pal);
    }

    // --- Z4 SUBTITLES (Editorial Vox synchronized captions when enabled) ---
    if (PROJECT.subtitles && PROJECT.subtitles.enabled) {
      drawEditorialSubtitles(ctx, time, SUBTITLE_PHRASES, pal);
    }

    // --- Z4 OPTICAL FINISH: Warm paper vignette + animated analog paper grain ---
    ctx.save();
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.36, W * 0.5, H * 0.5, H * 0.66);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(56, 44, 28, 0.22)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    const grainFrame = Math.floor(time * 10);
    const rng = mulberry32(1618 + grainFrame * 7919);
    ctx.fillStyle = "rgba(65, 52, 34, 0.045)";
    for (let i = 0; i < 260; i++) {
      ctx.fillRect(rng() * W, rng() * H, 2, 2);
    }
    ctx.restore();
  }

  function syncInputsFromProject() {
    if (!PROJECT) return;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val ?? "";
    };
    const header = document.getElementById("projectTitleHeader");
    if (header) header.textContent = PROJECT.title;
    setVal("edRegion", PROJECT.acts.act1.regionLabel);
    setVal("edBigYear", PROJECT.acts.act1.bigYear);
    setVal("edCoords", PROJECT.acts.act1.coordinates);
    setVal("edAct1Caption", PROJECT.acts.act1.caption);
    setVal("edInitName", PROJECT.acts.act2.initialName);
    setVal("edFinalName", PROJECT.acts.act2.finalName);
    setVal("edRoleTag", PROJECT.acts.act2.roleTag);
    setVal("edDocTitle", PROJECT.assets.documentTitle);
    setVal("edFinalTitle", PROJECT.acts.act3.finalTitle);
    setVal("edFinalSubtitle", PROJECT.acts.act3.finalSubtitle);
    setVal("edNarration", PROJECT.narration.text);

    const chkSub = document.getElementById("edSubtitles");
    if (chkSub) chkSub.checked = Boolean(PROJECT.subtitles && PROJECT.subtitles.enabled);

    const range = document.getElementById("timelineRange");
    if (range) range.max = String(PROJECT.duration);
  }

  function bindEditorEvents() {
    const bind = (id, setter) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", () => {
        setter(el.value);
        renderFrame(currentTime);
      });
    };
    bind("edRegion", (v) => (PROJECT.acts.act1.regionLabel = v));
    bind("edBigYear", (v) => (PROJECT.acts.act1.bigYear = v));
    bind("edCoords", (v) => (PROJECT.acts.act1.coordinates = v));
    bind("edAct1Caption", (v) => (PROJECT.acts.act1.caption = v));
    bind("edInitName", (v) => (PROJECT.acts.act2.initialName = v));
    bind("edFinalName", (v) => (PROJECT.acts.act2.finalName = v));
    bind("edRoleTag", (v) => (PROJECT.acts.act2.roleTag = v));
    bind("edDocTitle", (v) => (PROJECT.assets.documentTitle = v));
    bind("edFinalTitle", (v) => (PROJECT.acts.act3.finalTitle = v));
    bind("edFinalSubtitle", (v) => (PROJECT.acts.act3.finalSubtitle = v));

    const chkSub = document.getElementById("edSubtitles");
    if (chkSub) {
      chkSub.addEventListener("change", () => {
        PROJECT.subtitles = PROJECT.subtitles || {};
        PROJECT.subtitles.enabled = chkSub.checked;
        renderFrame(currentTime);
      });
    }

    const range = document.getElementById("timelineRange");
    const btnPlay = document.getElementById("btnPlay");
    const btnRestart = document.getElementById("btnRestart");
    const btnExport = document.getElementById("btnExportJson");
    const btnReset = document.getElementById("btnReset");

    if (range) {
      range.addEventListener("input", () => {
        setPlayState(false);
        seekTo(parseFloat(range.value));
      });
    }
    if (btnPlay) btnPlay.addEventListener("click", () => setPlayState(!isPlaying));
    if (btnRestart) {
      btnRestart.addEventListener("click", () => {
        seekTo(0);
        setPlayState(true);
      });
    }
    if (btnExport) {
      btnExport.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(PROJECT, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${PROJECT.id}.json`;
        a.click();
      });
    }
    if (btnReset) {
      btnReset.addEventListener("click", () => {
        PROJECT = JSON.parse(JSON.stringify(INITIAL_PROJECT_CLONE));
        syncInputsFromProject();
        renderFrame(currentTime);
      });
    }
  }

  function updateTransportUI() {
    const tc = document.getElementById("timecodeDisplay");
    const range = document.getElementById("timelineRange");
    if (tc && PROJECT) {
      tc.textContent = `${currentTime.toFixed(2).padStart(5, "0")}s / ${PROJECT.duration.toFixed(2)}s`;
    }
    if (range) range.value = String(currentTime);
  }

  function setPlayState(playing) {
    isPlaying = playing;
    const btnPlay = document.getElementById("btnPlay");
    if (btnPlay) btnPlay.textContent = playing ? "⏸ Pause" : "▶ Play";
    if (playing) {
      if (currentTime >= PROJECT.duration - 0.05) currentTime = 0;
      if (mixAudio && mixAudio.src) {
        mixAudio.currentTime = currentTime;
        mixAudio.play().catch(() => {});
      }
      lastRafTs = performance.now();
      requestAnimationFrame(tick);
    } else {
      if (mixAudio) mixAudio.pause();
    }
  }

  function tick(ts) {
    if (!isPlaying) return;
    if (mixAudio && !mixAudio.paused && !Number.isNaN(mixAudio.currentTime)) {
      currentTime = mixAudio.currentTime;
    } else {
      const dt = (ts - (lastRafTs || ts)) / 1000;
      currentTime += dt;
    }
    lastRafTs = ts;
    if (currentTime >= PROJECT.duration) {
      currentTime = PROJECT.duration;
      renderFrame(currentTime);
      updateTransportUI();
      setPlayState(false);
      return;
    }
    renderFrame(currentTime);
    updateTransportUI();
    requestAnimationFrame(tick);
  }

  function seekTo(seconds) {
    currentTime = clamp(seconds, 0, PROJECT ? PROJECT.duration : 15);
    renderFrame(currentTime);
    updateTransportUI();
    return currentTime;
  }

  // Segurança: ?project= só abre .json deste mesmo endereço. Sem isso, um link com ?project=https://outro-site/...
  // carregava um projeto (e o script de mapa que ele mandasse) de qualquer lugar.
  function arquivoDoProprioSite(valor) {
    const u = new URL(valor, window.location.href);
    if (u.protocol !== window.location.protocol || u.host !== window.location.host || !/\.json$/i.test(u.pathname)) {
      throw new Error("Projeto recusado: só abre arquivos .json deste site.");
    }
    return u.href;
  }

  async function init() {
    const params = new URLSearchParams(window.location.search);
    isRenderMode = params.get("render") === "1";
    if (isRenderMode) {
      document.body.classList.add("render-mode");
    }
    const projectUrl = arquivoDoProprioSite(params.get("project") || "projects/guerra_dos_30_anos.json");

    const resp = await fetch(projectUrl);
    PROJECT = await resp.json();
    resolveChapterAnchors(PROJECT);
    INITIAL_PROJECT_CLONE = JSON.parse(JSON.stringify(PROJECT));

    // Dynamically load the region map data specified by the project
    const mapFile = (PROJECT.map && PROJECT.map.dataFile) || "maps_eurasia.js";
    if (!/^(\.\/)?maps_[\w-]+\.js$/.test(mapFile)) throw new Error("Arquivo de mapa recusado: " + mapFile);
    window.VOX_MAP_DATA = null;
    await loadScript(mapFile);

    configureProjection(PROJECT);

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    PAPER_CANVAS = buildPaperTexture(PROJECT.palette.paper);
    RED_HATCH = buildHatchPattern(PROJECT.palette.territoryRed);
    YELLOW_HATCH = buildYellowHatchPattern();
    ATTACKER_HATCH = buildAttackerHatchPattern();
    ALLIED_HATCH = buildAlliedHatchPattern();
    RED_PATTERN = ctx.createPattern(RED_HATCH, "repeat");
    YELLOW_PATTERN = ctx.createPattern(YELLOW_HATCH, "repeat");
    ATTACKER_PATTERN = ctx.createPattern(ATTACKER_HATCH, "repeat");
    ALLIED_PATTERN = ctx.createPattern(ALLIED_HATCH, "repeat");
    BASE_MAP_CANVAS = buildBaseMapCanvas(PROJECT);
    SUBTITLE_PHRASES = buildSubtitlePhrases(PROJECT.narration && PROJECT.narration.wordTimings);

    PORTRAIT_IMG = new Image();
    await new Promise((resolve) => {
      PORTRAIT_IMG.onload = resolve;
      PORTRAIT_IMG.onerror = resolve;
      PORTRAIT_IMG.src = PROJECT.assets.portraitCutout;
    });

    if (!isRenderMode && PROJECT.narration.mixAudioFile && mixAudio) {
      mixAudio.src = PROJECT.narration.mixAudioFile;
    }

    syncInputsFromProject();
    bindEditorEvents();
    seekTo(0);

    window.WAR_STUDIO = {
      ready: true,
      duration: PROJECT.duration,
      fps: PROJECT.fps || 30,
      width: W,
      height: H,
      seekTo,
      getProject: () => PROJECT,
    };
  }

  init().catch((err) => console.error("Erro ao iniciar VOX WAR STUDIO:", err));
})();
