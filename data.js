// Countries, greetings and strip themes for the photo booth.
// Flags and stickers are Twemoji graphics (CC-BY 4.0) stored in assets/emoji.
(() => {
  "use strict";

  // [ISO code, name, hello in a local language, capital lat, capital lon]
  const COUNTRIES = [
    ["AR", "Argentina", "¡Hola!", -34.6, -58.4],
    ["AU", "Australia", "G'day!", -35.3, 149.1],
    ["BD", "Bangladesh", "নমস্কার", 23.8, 90.4],
    ["BR", "Brazil", "Olá!", -15.8, -47.9],
    ["CA", "Canada", "Hello! Bonjour!", 45.4, -75.7],
    ["CN", "China", "你好", 39.9, 116.4],
    ["CO", "Colombia", "¡Hola!", 4.7, -74.1],
    ["EG", "Egypt", "أهلاً", 30.0, 31.2],
    ["FR", "France", "Bonjour !", 48.9, 2.35],
    ["DE", "Germany", "Hallo!", 52.5, 13.4],
    ["GR", "Greece", "Γεια σου!", 37.98, 23.7],
    ["IN", "India", "नमस्ते", 28.6, 77.2],
    ["ID", "Indonesia", "Halo!", -6.2, 106.8],
    ["IE", "Ireland", "Dia duit!", 53.35, -6.26],
    ["IL", "Israel", "שלום", 31.8, 35.2],
    ["IT", "Italy", "Ciao!", 41.9, 12.5],
    ["JP", "Japan", "こんにちは", 35.7, 139.7],
    ["KE", "Kenya", "Jambo!", -1.3, 36.8],
    ["MY", "Malaysia", "Apa khabar!", 3.1, 101.7],
    ["MX", "Mexico", "¡Hola!", 19.4, -99.1],
    ["NP", "Nepal", "नमस्ते", 27.7, 85.3],
    ["NL", "Netherlands", "Hallo!", 52.4, 4.9],
    ["NZ", "New Zealand", "Kia ora!", -41.3, 174.8],
    ["NG", "Nigeria", "Bawo ni!", 9.1, 7.5],
    ["PK", "Pakistan", "السلام علیکم", 33.7, 73.1],
    ["PH", "Philippines", "Kumusta!", 14.6, 121.0],
    ["PL", "Poland", "Cześć!", 52.2, 21.0],
    ["PT", "Portugal", "Olá!", 38.7, -9.1],
    ["RU", "Russia", "Привет!", 55.8, 37.6],
    ["SA", "Saudi Arabia", "مرحبا", 24.7, 46.7],
    ["SG", "Singapore", "Hello! 你好!", 1.35, 103.8],
    ["ZA", "South Africa", "Sawubona!", -25.7, 28.2],
    ["KR", "South Korea", "안녕하세요", 37.6, 127.0],
    ["ES", "Spain", "¡Hola!", 40.4, -3.7],
    ["LK", "Sri Lanka", "ආයුබෝවන්", 6.9, 79.9],
    ["SE", "Sweden", "Hej!", 59.3, 18.1],
    ["CH", "Switzerland", "Grüezi!", 46.9, 7.4],
    ["TH", "Thailand", "สวัสดี", 13.8, 100.5],
    ["TR", "Türkiye", "Merhaba!", 39.9, 32.9],
    ["UA", "Ukraine", "Привіт!", 50.45, 30.5],
    ["AE", "United Arab Emirates", "مرحبا", 24.5, 54.4],
    ["GB", "United Kingdom", "Hiya!", 51.5, -0.13],
    ["US", "United States", "Hey there!", 38.9, -77.0],
    ["VN", "Vietnam", "Xin chào!", 21.0, 105.85],
  ].map(([code, name, hello, lat, lon]) => ({ code, name, hello, lat, lon }));

  // Twemoji file name for a country's flag, e.g. "IN" -> "1f1ee-1f1f3"
  const flagFile = (code) =>
    [...code].map((c) => (0x1f1e6 + c.charCodeAt(0) - 65).toString(16)).join("-");
  // The flag as an emoji character, for the <select> and on-screen labels
  const flagEmoji = (code) =>
    String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

  function distanceKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(h)));
  }

  // Sticker emoji (Twemoji file names)
  const E = {
    heart: "2764", sparkles: "2728", star: "2b50", glowStar: "1f31f", plane: "2708",
    loveLetter: "1f48c", globe: "1f30d", palm: "1f334", tape: "1f4fc", sunglasses: "1f60e",
    blossom: "1f338", strawberry: "1f353", cat: "1f431", ribbon: "1f380", sparkleHeart: "1f496",
    mic: "1f3a4", notes: "1f3b6", purpleHeart: "1f49c", butterfly: "1f98b", dizzy: "1f4ab",
    disc: "1f4bf", camera: "1f4f8", rainbow: "1f308", lollipop: "1f36d", fire: "1f525",
  };

  // Small deterministic random so a theme's decorations don't jump around between renders.
  function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  // ---------- Background painters ----------
  function paper(ctx, W, H, base, speck) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    const r = rng(7);
    ctx.fillStyle = speck;
    for (let i = 0; i < (W * H) / 900; i++) ctx.fillRect(r() * W, r() * H, 1.2, 1.2);
  }

  function airmail(ctx, W, H) {
    paper(ctx, W, H, "#fbf7ee", "rgba(120,100,60,.12)");
    const band = 22;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(band, band, W - band * 2, H - band * 2);
    ctx.clip("evenodd");
    const u = 22; // red, gap, blue, gap at 45 degrees
    for (let k = 0, x = -H; x < W + H; x += u, k++) {
      const col = ["#d7263d", null, "#1b4f9c", null][k % 4];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + u, 0);
      ctx.lineTo(x + u + H, H);
      ctx.lineTo(x + H, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function synthwave(ctx, W, H) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#120430");
    g.addColorStop(0.55, "#3b0a5c");
    g.addColorStop(1, "#ff3d81");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // stars
    const r = rng(3);
    ctx.fillStyle = "rgba(255,255,255,.7)";
    for (let i = 0; i < W / 6; i++) ctx.fillRect(r() * W, r() * H * 0.6, 1.5, 1.5);
    // perspective grid at the bottom
    const top = H - Math.min(260, H * 0.22);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, H - top);
    ctx.clip();
    ctx.strokeStyle = "rgba(0,240,255,.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = top + Math.pow(i / 13, 2) * (H - top);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let i = -12; i <= 12; i++) {
      ctx.beginPath(); ctx.moveTo(W / 2 + i * 14, top); ctx.lineTo(W / 2 + i * 120, H); ctx.stroke();
    }
    ctx.restore();
  }

  function polka(ctx, W, H) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#ffd6e7");
    g.addColorStop(1, "#ffe9c7");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,.7)";
    const s = 34;
    for (let y = 0; y < H + s; y += s)
      for (let x = (y / s) % 2 ? s / 2 : 0; x < W + s; x += s) {
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      }
  }

  function concert(ctx, W, H) {
    ctx.fillStyle = "#07050d";
    ctx.fillRect(0, 0, W, H);
    // stage light beams
    const beams = [["#7b2ff7", 0.15], ["#ff2d95", 0.5], ["#00d4ff", 0.85]];
    for (const [col, fx] of beams) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, col + "88");
      g.addColorStop(1, col + "00");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(W * fx - 10, 0);
      ctx.lineTo(W * fx + 10, 0);
      ctx.lineTo(W * fx + W * 0.35, H);
      ctx.lineTo(W * fx - W * 0.35, H);
      ctx.closePath();
      ctx.fill();
    }
    // crowd light-stick bokeh
    const r = rng(11);
    const cols = ["#ff5fd2", "#b47cff", "#5ce1ff", "#fff27a", "#7dffb2"];
    for (let i = 0; i < (W * H) / 4000; i++) {
      const x = r() * W, y = r() * H, rad = 3 + r() * 10;
      const c = cols[Math.floor(r() * cols.length)];
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, c);
      g.addColorStop(1, c + "00");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  function holo(ctx, W, H) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#c9b8ff");
    g.addColorStop(0.3, "#a6f0ff");
    g.addColorStop(0.55, "#ffd1f5");
    g.addColorStop(0.8, "#d4ffe7");
    g.addColorStop(1, "#b8c6ff");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // soft sheen streaks
    ctx.save();
    ctx.globalAlpha = 0.35;
    for (let i = -2; i < 8; i++) {
      const sg = ctx.createLinearGradient(0, 0, W, 0);
      sg.addColorStop(0, "rgba(255,255,255,0)");
      sg.addColorStop(0.5, "rgba(255,255,255,.9)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      const y = i * (H / 6);
      ctx.moveTo(0, y); ctx.lineTo(W, y - 120); ctx.lineTo(W, y - 80); ctx.lineTo(0, y + 40);
      ctx.fill();
    }
    ctx.restore();
    // four-point sparkles
    const r = rng(5);
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < (W * H) / 25000; i++) sparkle(ctx, r() * W, r() * H, 4 + r() * 9);
  }

  function sparkle(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.fill();
  }

  function film(ctx, W, H) {
    ctx.fillStyle = "#151515";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#f1efe9";
    const holeW = 22, holeH = 16, step = 40;
    for (let y = 14; y < H - holeH; y += step) {
      roundRect(ctx, 18, y, holeW, holeH, 4); ctx.fill();
      roundRect(ctx, W - 18 - holeW, y, holeW, holeH, 4); ctx.fill();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---------- Themes ----------
  // pad: margin around photos. border: frame drawn around each photo.
  // fonts: [title font, body font]. ink/subInk: text colors. glow: neon text glow.
  // stickers: emoji scattered around the strip. accent: UI accent color while selected.
  const THEMES = [
    {
      id: "classic", name: "Classic", icon: "1f4f8", accent: "#e8436b",
      bg: (c, W, H) => paper(c, W, H, "#fffdf8", "rgba(0,0,0,.05)"),
      pad: 40, border: null, fonts: ["Fraunces", "Fraunces"], ink: "#2a2024", subInk: "#7a6a70",
      stickers: [],
    },
    {
      id: "airmail", name: "Airmail", icon: "1f48c", accent: "#1b4f9c",
      bg: airmail, pad: 58, border: { color: "#ffffff", width: 8, shadow: true },
      fonts: ["Caveat", "Caveat"], ink: "#1b2f5c", subInk: "#b3263a",
      stickers: [E.plane, E.loveLetter, E.globe, E.heart], postmark: true,
    },
    {
      id: "retro", name: "Retro 80s", icon: "1f334", accent: "#ff3d81",
      bg: synthwave, pad: 48, border: { color: "#00f0ff", width: 4, glow: "#00f0ff" },
      fonts: ["Audiowide", "Audiowide"], ink: "#ffe14d", subInk: "#00f0ff", glow: "#ff3d81",
      stickers: [E.palm, E.tape, E.sunglasses, E.glowStar],
    },
    {
      id: "kawaii", name: "Kawaii", icon: "1f338", accent: "#ff6fa8",
      bg: polka, pad: 50, border: { color: "#ffffff", width: 10, radius: 18 },
      fonts: ["Baloo 2", "Baloo 2"], ink: "#d6336c", subInk: "#9c5a7a",
      stickers: [E.blossom, E.strawberry, E.cat, E.ribbon, E.sparkleHeart, E.star],
    },
    {
      id: "concert", name: "Concert Night", icon: "1f3a4", accent: "#b47cff",
      bg: concert, pad: 46, border: { color: "#ff5fd2", width: 3, glow: "#ff5fd2" },
      fonts: ["Bungee", "DM Sans"], ink: "#ffffff", subInk: "#c7b3ff", glow: "#b47cff",
      stickers: [E.mic, E.notes, E.purpleHeart, E.sparkles],
    },
    {
      id: "y2k", name: "Y2K", icon: "1f98b", accent: "#8a5cff",
      bg: holo, pad: 48, border: { color: "#ffffff", width: 6, radius: 14 },
      fonts: ["Unbounded", "Unbounded"], ink: "#3d2b8f", subInk: "#6a5bb8",
      stickers: [E.butterfly, E.dizzy, E.disc, E.sparkles],
    },
    {
      id: "film", name: "Film", icon: "1f39e", accent: "#f2c14e", accentInk: "#1b1b1b",
      bg: film, pad: 70, border: null, fonts: ["Space Mono", "Space Mono"], ink: "#f2c14e", subInk: "#bfb8a6",
      stickers: [],
    },
  ];

  window.BOOTH_DATA = { COUNTRIES, THEMES, flagFile, flagEmoji, distanceKm, rng, roundRect, sparkle };
})();
