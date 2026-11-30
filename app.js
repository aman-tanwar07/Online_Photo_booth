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

  // Two-person session. The host is always on the left, the guest on the right,
  // so both friends get the same picture.
  const room = {
    peer: null,
    role: null, // "host" | "guest"
    code: null,
    conn: null, // data connection
    call: null, // media connection
    micStream: null,
    connected: false,
  };

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const video = $("video");
  const remoteVideo = $("remoteVideo");
  const viewfinder = $("viewfinder");
  const slotB = $("slotB");
  const labelA = $("labelA");
  const labelB = $("labelB");
  const waitingMsg = $("waitingMsg");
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
  const friendIdle = $("friendIdle");
  const friendRoom = $("friendRoom");
  const friendStatus = $("friendStatus");
  const roomHint = $("roomHint");
  const roomLink = $("roomLink");
  const roomCodeEl = $("roomCode");
  const joinCode = $("joinCode");
  const micToggle = $("micToggle");

  // ---------- Option pickers ----------
  // Every setting goes through setSetting so a change on one device shows up on the other.
  const refreshers = {};

  function makeChips(key, container, items, label) {
    container.innerHTML = "";
    items.forEach((item) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = label(item);
      b.addEventListener("click", () => setSetting(key, item));
      container.appendChild(b);
    });
    refreshers[key] = () =>
      [...container.children].forEach((c, i) => c.setAttribute("aria-pressed", String(items[i] === state[key])));
    refreshers[key]();
  }

  makeChips("filter", $("filters"), FILTERS, (f) => f.name);
  makeChips("layout", $("layouts"), LAYOUTS, (l) => l.name);
  makeChips("timer", $("timers"), TIMERS, (t) => `${t}s`);

  const frames = $("frames");
  FRAMES.forEach((fr) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.title = fr.name;
    b.setAttribute("aria-label", `${fr.name} frame`);
    b.style.background = fr.film ? `repeating-linear-gradient(90deg, ${fr.bg} 0 6px, #444 6px 9px)` : fr.bg;
    b.addEventListener("click", () => setSetting("frame", fr));
    frames.appendChild(b);
  });
  refreshers.frame = () =>
    [...frames.children].forEach((c, i) => c.setAttribute("aria-pressed", String(FRAMES[i] === state.frame)));
  refreshers.frame();

  function applyPreviewFilter() {
    const css = cssFilter(state.filter.ops);
    video.style.filter = css;
    remoteVideo.style.filter = css;
  }

  function setSetting(key, value, fromPeer = false) {
    if (state.busy && !fromPeer) return;
    state[key] = value;
    refreshers[key]();
    if (key === "filter") applyPreviewFilter();
    if (!fromPeer) send({ t: "settings", ...settingsPayload() });
  }

  function settingsPayload() {
    return {
      filter: state.filter.id,
      layout: state.layout.id,
      frame: state.frame.id,
      timer: state.timer,
      caption: captionInput.value,
      showDate: showDate.checked,
    };
  }

  function applySettings(s) {
    const f = FILTERS.find((x) => x.id === s.filter);
    const l = LAYOUTS.find((x) => x.id === s.layout);
    const fr = FRAMES.find((x) => x.id === s.frame);
    if (f) setSetting("filter", f, true);
    if (l) setSetting("layout", l, true);
    if (fr) setSetting("frame", fr, true);
    if (TIMERS.includes(s.timer)) setSetting("timer", s.timer, true);
    if (typeof s.caption === "string" && captionInput.value !== s.caption) captionInput.value = s.caption.slice(0, 40);
    if (typeof s.showDate === "boolean") showDate.checked = s.showDate;
  }

  captionInput.addEventListener("input", () => send({ t: "settings", ...settingsPayload() }));
  showDate.addEventListener("change", () => send({ t: "settings", ...settingsPayload() }));

  // ---------- Camera ----------
  async function startCamera() {
    if (state.stream) return true;
    camError.hidden = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCamError("Your browser can't access a camera here. Try a recent Chrome, Firefox or Safari, and make sure the page is served over https.");
      return false;
    }
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      video.srcObject = state.stream;
      await video.play().catch(() => {});
      placeholder.hidden = true;
      updateShootButton();
      return true;
    } catch (err) {
      const msg = err && err.name === "NotAllowedError"
        ? "Camera access was blocked. Allow it in your browser's site settings and try again."
        : err && err.name === "NotFoundError"
          ? "No camera was found on this device."
          : "Couldn't start the camera: " + (err && err.message ? err.message : err);
      showCamError(msg);
      return false;
    }
  }
  function showCamError(msg) {
    camError.textContent = msg;
    camError.hidden = false;
  }
  startCam.addEventListener("click", startCamera);

  function updateShootButton() {
    const waitingForFriend = room.role && !room.connected;
    shootBtn.disabled = !state.stream || state.busy || waitingForFriend;
    shootBtn.textContent = room.connected ? "Start the booth together" : "Start the booth";
  }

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

  // Draw a video into the box (dx,dy,dw,dh), center-cropped to fill it and mirrored
  // so it matches the selfie-style preview.
  function drawCover(ctx, v, dx, dy, dw, dh) {
    const vw = v.videoWidth, vh = v.videoHeight;
    if (!vw || !vh) {
      ctx.fillStyle = "#222";
      ctx.fillRect(dx, dy, dw, dh);
      return;
    }
    const target = dw / dh;
    let sw = vw, sh = vh;
    if (vw / vh > target) sw = vh * target; else sh = vw / target;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    ctx.save();
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, dw, dh);
    ctx.restore();
  }

  function grabFrame() {
    const c = document.createElement("canvas");
    c.width = PHOTO_W;
    c.height = PHOTO_H;
    const ctx = c.getContext("2d");
    if (room.connected) {
      // host on the left, guest on the right, on both devices
      const [left, right] = room.role === "host" ? [video, remoteVideo] : [remoteVideo, video];
      const half = PHOTO_W / 2;
      drawCover(ctx, left, 0, 0, half, PHOTO_H);
      drawCover(ctx, right, half, 0, half, PHOTO_H);
    } else {
      drawCover(ctx, video, 0, 0, PHOTO_W, PHOTO_H);
    }
    applyFilter(ctx, PHOTO_W, PHOTO_H, state.filter.ops);
    return c;
  }

  async function runSession(fromPeer = false) {
    if (state.busy || !state.stream) return;
    if (room.role && !room.connected) return;
    if (!fromPeer && room.connected) send({ t: "start", ...settingsPayload() });
    if (dialog.open) dialog.close();
    state.busy = true;
    updateShootButton();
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
      updateShootButton();
    }
  }
  shootBtn.addEventListener("click", () => runSession());
  document.addEventListener("keydown", (e) => {
    const typing = document.activeElement && document.activeElement.tagName === "INPUT" && document.activeElement.type === "text";
    if (e.code === "Space" && !dialog.open && !typing && !shootBtn.disabled) {
      e.preventDefault();
      runSession();
    }
  });

  // ---------- Two-person rooms (WebRTC via PeerJS) ----------
  // The free PeerJS broker only introduces the two browsers; video then flows
  // directly between them, so nothing is stored on a server.
  const ROOM_PREFIX = "olpb-room-";
  const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  function peerOptions() {
    // ?peer=host:port lets you point at your own PeerJS server (handy for local testing).
    const custom = new URLSearchParams(location.search).get("peer");
    if (!custom) return { debug: 1 };
    const [host, port] = custom.split(":");
    return { host, port: Number(port) || 443, path: "/", secure: location.protocol === "https:", debug: 1 };
  }

  function newCode() {
    const a = new Uint32Array(6);
    crypto.getRandomValues(a);
    return [...a].map((n) => CODE_CHARS[n % CODE_CHARS.length]).join("");
  }

  function normalizeCode(s) {
    return (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function setStatus(msg, kind = "") {
    friendStatus.textContent = msg;
    friendStatus.className = "status" + (kind ? " " + kind : "");
  }

  function send(msg) {
    if (room.conn && room.conn.open) room.conn.send(msg);
  }

  function showRoomUI() {
    friendIdle.hidden = !!room.role;
    friendRoom.hidden = !room.role;
    const inRoom = !!room.role;
    viewfinder.classList.toggle("duo", inRoom);
    slotB.hidden = !inRoom;
    labelA.hidden = !inRoom;
    waitingMsg.hidden = room.connected;
    labelA.textContent = "You";
    labelB.textContent = "Your friend";
    // keep the host on the left on both screens
    const slots = slotB.parentElement;
    const slotA = $("slotA");
    if (room.role === "guest") slots.insertBefore(slotB, slotA);
    else slots.insertBefore(slotA, slotB);
    micToggle.hidden = !room.connected;
    if (room.code) {
      roomCodeEl.textContent = room.code;
      roomLink.value = `${location.origin}${location.pathname}${location.search}#room=${room.code}`;
      roomHint.textContent = room.role === "host" ? "Send this link to your friend:" : "You're in this room:";
    }
    updateShootButton();
  }

  async function getMic() {
    try {
      room.micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch {
      room.micStream = null; // talking is optional; photos still work
    }
  }

  function outgoingStream() {
    const tracks = [...state.stream.getVideoTracks()];
    if (room.micStream) tracks.push(...room.micStream.getAudioTracks());
    return new MediaStream(tracks);
  }

  function loadPeerLib() {
    if (window.Peer) return true;
    setStatus("Couldn't load the connection library. Check your internet connection and reload.", "bad");
    return false;
  }

  async function createRoom() {
    if (!loadPeerLib() || !(await startCamera())) return;
    await getMic();
    room.role = "host";
    room.code = newCode();
    setStatus("Setting up your room…");
    room.peer = new Peer(ROOM_PREFIX + room.code.toLowerCase(), peerOptions());
    room.peer.on("open", () => {
      setStatus("Room ready. Waiting for your friend to join…");
      showRoomUI();
    });
    room.peer.on("connection", (conn) => {
      if (room.conn && room.conn.open) {
        conn.on("open", () => { conn.send({ t: "full" }); setTimeout(() => conn.close(), 500); });
        return;
      }
      wireConn(conn);
    });
    room.peer.on("call", (call) => {
      if (room.call && room.call.open) return call.close();
      call.answer(outgoingStream());
      wireCall(call);
    });
    room.peer.on("error", onPeerError);
    room.peer.on("disconnected", () => { if (room.peer && !room.peer.destroyed) room.peer.reconnect(); });
    showRoomUI();
  }

  async function joinRoom(codeInput) {
    const code = normalizeCode(codeInput);
    if (code.length < 4) {
      setStatus("Enter the room code your friend sent you.", "bad");
      return;
    }
    if (!loadPeerLib() || !(await startCamera())) return;
    await getMic();
    room.role = "guest";
    room.code = code;
    setStatus("Connecting to your friend…");
    showRoomUI();
    room.peer = new Peer(peerOptions());
    room.peer.on("open", () => {
      const hostId = ROOM_PREFIX + code.toLowerCase();
      wireConn(room.peer.connect(hostId, { reliable: true }));
      wireCall(room.peer.call(hostId, outgoingStream()));
    });
    room.peer.on("error", onPeerError);
    // If the room doesn't exist the broker doesn't always say so, so give up after a while.
    const peerAtJoin = room.peer;
    setTimeout(() => {
      if (room.peer === peerAtJoin && !room.connected) {
        setStatus("Couldn't connect to that room. Check the code, and make sure your friend still has the page open.", "bad");
        leaveRoom(true);
      }
    }, 20000);
  }

  function wireConn(conn) {
    room.conn = conn;
    conn.on("open", () => {
      if (room.role === "host") send({ t: "settings", ...settingsPayload() });
      markConnected();
    });
    conn.on("data", onMessage);
    conn.on("close", onPartnerLeft);
    conn.on("error", onPartnerLeft);
  }

  function wireCall(call) {
    room.call = call;
    call.on("stream", (remote) => {
      remoteVideo.srcObject = remote;
      remoteVideo.play().catch(() => {});
      markConnected();
    });
    call.on("close", onPartnerLeft);
    call.on("error", onPartnerLeft);
  }

  function markConnected() {
    // connected once both the data channel and the friend's video are up
    if (!(room.conn && room.conn.open && remoteVideo.srcObject)) return;
    if (room.connected) return;
    room.connected = true;
    setStatus("You're connected! Either of you can start the booth.", "ok");
    showRoomUI();
  }

  function onMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "settings") applySettings(msg);
    else if (msg.t === "start") {
      applySettings(msg);
      runSession(true);
    } else if (msg.t === "full") {
      setStatus("That room already has two people in it.", "bad");
      leaveRoom(true);
    }
  }

  function onPartnerLeft() {
    if (!room.role) return;
    const wasConnected = room.connected;
    room.connected = false;
    remoteVideo.srcObject = null;
    if (room.call) { try { room.call.close(); } catch {} }
    if (room.conn) { try { room.conn.close(); } catch {} }
    room.call = null;
    room.conn = null;
    if (room.role === "host") {
      if (wasConnected) setStatus("Your friend left. The room is still open if they want to rejoin.", "bad");
      showRoomUI();
    } else {
      setStatus(wasConnected ? "Your friend left the room." : "Couldn't reach that room.", "bad");
      leaveRoom(true);
    }
  }

  function onPeerError(err) {
    const type = err && err.type;
    const msg = type === "unavailable-id"
      ? "That room code is already taken. Try inviting again."
      : type === "peer-unavailable"
        ? "No room found with that code. Check it with your friend, and make sure they still have the page open."
        : type === "network" || type === "server-error" || type === "socket-error"
          ? "Couldn't reach the connection server. Check your internet and try again."
          : type === "browser-incompatible"
            ? "This browser doesn't support video calls. Try a recent Chrome, Firefox or Safari."
            : "Connection problem: " + (err && err.message ? err.message : type || err);
    setStatus(msg, "bad");
    if (type !== "network" || !room.connected) leaveRoom(true);
  }

  function leaveRoom(keepStatus = false) {
    if (room.conn && room.conn.open) { try { room.conn.send({ t: "bye" }); } catch {} }
    if (room.peer) { try { room.peer.destroy(); } catch {} }
    if (room.micStream) room.micStream.getTracks().forEach((t) => t.stop());
    Object.assign(room, { peer: null, role: null, code: null, conn: null, call: null, micStream: null, connected: false });
    remoteVideo.srcObject = null;
    if (location.hash.startsWith("#room=")) history.replaceState(null, "", location.pathname + location.search);
    if (!keepStatus) setStatus("");
    showRoomUI();
  }

  $("createRoom").addEventListener("click", createRoom);
  $("joinRoom").addEventListener("click", () => joinRoom(joinCode.value));
  joinCode.addEventListener("keydown", (e) => { if (e.key === "Enter") joinRoom(joinCode.value); });
  $("leaveRoom").addEventListener("click", () => leaveRoom());
  $("copyLink").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(roomLink.value);
      setStatus("Link copied. Send it to your friend!", "ok");
    } catch {
      roomLink.select();
    }
  });
  micToggle.addEventListener("click", () => {
    if (!room.micStream) return;
    const on = micToggle.getAttribute("aria-pressed") !== "true";
    room.micStream.getAudioTracks().forEach((t) => (t.enabled = on));
    micToggle.setAttribute("aria-pressed", String(on));
    micToggle.textContent = on ? "🎙️ Mic on" : "🔇 Mic off";
  });
  window.addEventListener("beforeunload", () => { if (room.peer) room.peer.destroy(); });

  // Opened from an invite link: prefill the code so joining is one click.
  const linkCode = normalizeCode((location.hash.match(/room=([A-Za-z0-9-]+)/) || [])[1]);
  if (linkCode) {
    joinCode.value = linkCode;
    setStatus("Your friend invited you! Press Join to start your camera and connect.", "ok");
  }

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
