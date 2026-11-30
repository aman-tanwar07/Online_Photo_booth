(() => {
  "use strict";

  // ---------- Config ----------
  // Each filter is a list of CSS-style operations. The same list drives the
  // live preview (as a CSS filter) and the final image (as pixel math), so
  // what you see is what you get, including on browsers without ctx.filter.
  const FILTERS = [
    { id: "none", name: "Natural", ops: [] },
    { id: "bw", name: "B&W", ops: [["grayscale", 1], ["contrast", 1.1]] },
    { id: "noir", name: "Noir", ops: [["grayscale", 1], ["contrast", 1.6], ["brightness", 0.9]] },
    { id: "sepia", name: "Sepia", ops: [["sepia", 0.85], ["contrast", 1.05], ["brightness", 1.05]] },
    { id: "vintage", name: "Vintage", ops: [["sepia", 0.35], ["saturate", 1.3], ["contrast", 0.9], ["brightness", 1.1]] },
    { id: "warm", name: "Warm", ops: [["sepia", 0.25], ["saturate", 1.4], ["brightness", 1.05]] },
    { id: "cool", name: "Cool", ops: [["hue-rotate", -15], ["saturate", 1.15], ["brightness", 1.05]] },
    { id: "pop", name: "Pop", ops: [["saturate", 1.8], ["contrast", 1.2]] },
  ];

  const LAYOUTS = [
    { id: "strip4", name: "Strip ×4", shots: 4, cols: 1 },
    { id: "strip3", name: "Strip ×3", shots: 3, cols: 1 },
    { id: "grid", name: "Grid 2×2", shots: 4, cols: 2 },
    { id: "single", name: "Single", shots: 1, cols: 1 },
  ];

  const FRAMES = [
    { id: "white", name: "White", bg: "#ffffff", ink: "#2a2024" },
    { id: "black", name: "Black", bg: "#141414", ink: "#f5f5f5" },
    { id: "pink", name: "Pink", bg: "#ffc8d8", ink: "#6b1f38" },
    { id: "mint", name: "Mint", bg: "#bff0dc", ink: "#1d4d3c" },
    { id: "lilac", name: "Lilac", bg: "#d9ccff", ink: "#35266b" },
    { id: "kraft", name: "Kraft", bg: "#c9a27a", ink: "#3b2a18" },
    { id: "film", name: "Film", bg: "#1b1b1b", ink: "#f2c14e", film: true },
  ];

  const TIMERS = [3, 5, 10];

  const PHOTO_W = 800;
  const PHOTO_H = 600; // 4:3

  // ---------- State ----------
  const state = {
    filter: FILTERS[0],
    layout: LAYOUTS[0],
    frame: FRAMES[0],
    timer: 3,
    stream: null,
    busy: false,
    shots: [], // canvases
  };

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const video = $("video");
  const placeholder = $("placeholder");
  const startCam = $("startCam");
  const camError = $("camError");
  const shootBtn = $("shoot");
  const countdownEl = $("countdown");
  const flashEl = $("flash");
  const shotCounter = $("shotCounter");
  const thumbs = $("thumbs");
  const captionInput = $("caption");
  const showDate = $("showDate");
  const dialog = $("resultDialog");
  const resultImg = $("resultImg");
  const downloadLink = $("download");
  const shareBtn = $("share");
  const retakeBtn = $("retake");

  // ---------- Option pickers ----------
  function makeChips(container, items, label, isActive, onPick) {
    container.innerHTML = "";
    items.forEach((item) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = label(item);
      b.setAttribute("aria-pressed", String(isActive(item)));
      b.addEventListener("click", () => {
        if (state.busy) return;
        onPick(item);
        [...container.children].forEach((c, i) => c.setAttribute("aria-pressed", String(isActive(items[i]))));
      });
      container.appendChild(b);
    });
  }

  makeChips($("filters"), FILTERS, (f) => f.name, (f) => f === state.filter, (f) => {
    state.filter = f;
    video.style.filter = cssFilter(f.ops);
  });
  makeChips($("layouts"), LAYOUTS, (l) => l.name, (l) => l === state.layout, (l) => { state.layout = l; });
  makeChips($("timers"), TIMERS, (t) => `${t}s`, (t) => t === state.timer, (t) => { state.timer = t; });

  const frames = $("frames");
  FRAMES.forEach((fr) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.title = fr.name;
    b.setAttribute("aria-label", `${fr.name} frame`);
    b.style.background = fr.film ? `repeating-linear-gradient(90deg, ${fr.bg} 0 6px, #444 6px 9px)` : fr.bg;
    b.setAttribute("aria-pressed", String(fr === state.frame));
    b.addEventListener("click", () => {
      if (state.busy) return;
      state.frame = fr;
      [...frames.children].forEach((c, i) => c.setAttribute("aria-pressed", String(FRAMES[i] === fr)));
    });
    frames.appendChild(b);
  });

  // ---------- Camera ----------
  async function startCamera() {
    camError.hidden = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCamError("Your browser can't access a camera here. Try a recent Chrome, Firefox or Safari, and make sure the page is served over https.");
      return;
    }
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      video.srcObject = state.stream;
      await video.play().catch(() => {});
      placeholder.hidden = true;
      shootBtn.disabled = false;
    } catch (err) {
      const msg = err && err.name === "NotAllowedError"
        ? "Camera access was blocked. Allow it in your browser's site settings and try again."
        : err && err.name === "NotFoundError"
          ? "No camera was found on this device."
          : "Couldn't start the camera: " + (err && err.message ? err.message : err);
      showCamError(msg);
    }
  }
  function showCamError(msg) {
    camError.textContent = msg;
    camError.hidden = false;
  }
  startCam.addEventListener("click", startCamera);

  // ---------- Capture flow ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function countdown(seconds) {
    for (let s = seconds; s > 0; s--) {
      countdownEl.textContent = s;
      await sleep(1000);
    }
    countdownEl.textContent = "";
  }

  function flash() {
    flashEl.classList.remove("on");
    void flashEl.offsetWidth; // restart animation
    flashEl.classList.add("on");
  }

  function grabFrame() {
    const vw = video.videoWidth, vh = video.videoHeight;
    const c = document.createElement("canvas");
    c.width = PHOTO_W;
    c.height = PHOTO_H;
    const ctx = c.getContext("2d");
    // center-crop the camera frame to 4:3
    const target = PHOTO_W / PHOTO_H;
    let sw = vw, sh = vh;
    if (vw / vh > target) sw = vh * target; else sh = vw / target;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    // mirror so the photo matches the selfie preview
    ctx.translate(PHOTO_W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    applyFilter(ctx, PHOTO_W, PHOTO_H, state.filter.ops);
    return c;
  }

  async function runSession() {
    if (state.busy || !state.stream) return;
    state.busy = true;
    shootBtn.disabled = true;
    document.body.classList.add("busy");
    state.shots = [];
    thumbs.innerHTML = "";
    const total = state.layout.shots;
    try {
      for (let i = 0; i < total; i++) {
        shotCounter.hidden = false;
        shotCounter.textContent = `Photo ${i + 1} of ${total}`;
        await countdown(state.timer);
        flash();
        const shot = grabFrame();
        state.shots.push(shot);
        const t = new Image();
        t.src = shot.toDataURL("image/jpeg", 0.7);
        t.alt = `Photo ${i + 1}`;
        thumbs.appendChild(t);
        if (i < total - 1) await sleep(700);
      }
      await showResult(composeStrip(state.shots));
    } finally {
      shotCounter.hidden = true;
      state.busy = false;
      shootBtn.disabled = false;
      document.body.classList.remove("busy");
    }
  }
  shootBtn.addEventListener("click", runSession);
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !dialog.open && document.activeElement !== captionInput && state.stream) {
      e.preventDefault();
      runSession();
    }
  });

  // ---------- Compose ----------
  function composeStrip(shots) {
    const { cols } = state.layout;
    const fr = state.frame;
    const rows = Math.ceil(shots.length / cols);
    const scale = cols === 1 ? 0.75 : 0.6; // keep output a sensible size
    const pw = Math.round(PHOTO_W * scale), ph = Math.round(PHOTO_H * scale);
    const pad = fr.film ? 70 : 40;
    const gap = 20;
    const caption = captionInput.value.trim();
    const dateText = showDate.checked
      ? new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
      : "";
    const footer = caption || dateText ? 130 : 40;

    const W = pad * 2 + cols * pw + (cols - 1) * gap;
    const H = pad + rows * ph + (rows - 1) * gap + footer;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    ctx.fillStyle = fr.bg;
    ctx.fillRect(0, 0, W, H);

    if (fr.film) {
      // sprocket holes down both sides
      ctx.fillStyle = "#f4f4f4";
      const holeW = 22, holeH = 16, step = 40;
      for (let y = 14; y < H - holeH; y += step) {
        roundRect(ctx, 18, y, holeW, holeH, 4);
        roundRect(ctx, W - 18 - holeW, y, holeW, holeH, 4);
      }
    }

    shots.forEach((s, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = pad + col * (pw + gap);
      const y = pad + row * (ph + gap);
      ctx.drawImage(s, x, y, pw, ph);
    });

    ctx.fillStyle = fr.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const footTop = H - footer;
    if (caption && dateText) {
      ctx.font = `700 ${cols === 1 ? 38 : 40}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(caption, W / 2, footTop + footer * 0.42, W - pad * 2);
      ctx.font = `400 24px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.globalAlpha = 0.75;
      ctx.fillText(dateText, W / 2, footTop + footer * 0.75, W - pad * 2);
      ctx.globalAlpha = 1;
    } else if (caption || dateText) {
      ctx.font = `700 ${caption ? 38 : 28}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.fillText(caption || dateText, W / 2, footTop + footer / 2, W - pad * 2);
    }
    return c;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  // ---------- Result ----------
  let currentUrl = null;
  async function showResult(canvas) {
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = URL.createObjectURL(blob);
    resultImg.src = currentUrl;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const name = `photo-booth-${stamp}.png`;
    downloadLink.href = currentUrl;
    downloadLink.download = name;

    const file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      shareBtn.hidden = false;
      shareBtn.onclick = () => navigator.share({ files: [file], title: "Photo Booth" }).catch(() => {});
    } else {
      shareBtn.hidden = true;
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }
  retakeBtn.addEventListener("click", () => dialog.close());

  // ---------- Filters: CSS string + matching pixel math ----------
  function cssFilter(ops) {
    if (!ops.length) return "";
    return ops.map(([op, v]) => (op === "hue-rotate" ? `hue-rotate(${v}deg)` : `${op}(${v})`)).join(" ");
  }

  // Matrices follow the Filter Effects spec (https://www.w3.org/TR/filter-effects-1/).
  function opMatrix(op, v) {
    switch (op) {
      case "grayscale": {
        const a = 1 - v;
        return [
          0.2126 + 0.7874 * a, 0.7152 - 0.7152 * a, 0.0722 - 0.0722 * a,
          0.2126 - 0.2126 * a, 0.7152 + 0.2848 * a, 0.0722 - 0.0722 * a,
          0.2126 - 0.2126 * a, 0.7152 - 0.7152 * a, 0.0722 + 0.9278 * a,
        ];
      }
      case "sepia": {
        const a = 1 - v;
        return [
          0.393 + 0.607 * a, 0.769 - 0.769 * a, 0.189 - 0.189 * a,
          0.349 - 0.349 * a, 0.686 + 0.314 * a, 0.168 - 0.168 * a,
          0.272 - 0.272 * a, 0.534 - 0.534 * a, 0.131 + 0.869 * a,
        ];
      }
      case "saturate":
        return [
          0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v,
          0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v,
          0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v,
        ];
      case "hue-rotate": {
        const r = (v * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        return [
          0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
          0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
          0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
        ];
      }
      default:
        return null;
    }
  }

  function applyFilter(ctx, w, h, ops) {
    if (!ops.length) return;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    // Pre-resolve each op into a function on (r,g,b) in 0..1, applied in order with clamping, like CSS.
    const steps = ops.map(([op, v]) => {
      const m = opMatrix(op, v);
      if (m) return (p) => {
        const r = p[0], g = p[1], b = p[2];
        p[0] = m[0] * r + m[1] * g + m[2] * b;
        p[1] = m[3] * r + m[4] * g + m[5] * b;
        p[2] = m[6] * r + m[7] * g + m[8] * b;
      };
      if (op === "brightness") return (p) => { p[0] *= v; p[1] *= v; p[2] *= v; };
      if (op === "contrast") {
        const o = 0.5 - 0.5 * v;
        return (p) => { p[0] = p[0] * v + o; p[1] = p[1] * v + o; p[2] = p[2] * v + o; };
      }
      return () => {};
    });
    const p = [0, 0, 0];
    const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
    for (let i = 0; i < d.length; i += 4) {
      p[0] = d[i] / 255; p[1] = d[i + 1] / 255; p[2] = d[i + 2] / 255;
      for (let s = 0; s < steps.length; s++) {
        steps[s](p);
        p[0] = clamp(p[0]); p[1] = clamp(p[1]); p[2] = clamp(p[2]);
      }
      d[i] = p[0] * 255 + 0.5; d[i + 1] = p[1] * 255 + 0.5; d[i + 2] = p[2] * 255 + 0.5;
    }
    ctx.putImageData(img, 0, 0);
  }
})();
