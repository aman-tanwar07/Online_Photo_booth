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

  const { COUNTRIES, THEMES, flagFile, flagEmoji, distanceKm, rng, roundRect } = window.BOOTH_DATA;

  const TIMERS = [3, 5, 10];

  const PHOTO_W = 800;
  const PHOTO_H = 600; // 4:3

  // ---------- State ----------
  const state = {
    filter: FILTERS[0],
    layout: LAYOUTS[0],
    theme: THEMES[0],
    stickers: true,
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
    friend: { name: "", country: "" },
  };

  // This person's name and country (the friend's arrive over the connection).
  const me = { name: "", country: "" };
  try {
    const saved = JSON.parse(localStorage.getItem("booth-me") || "null");
    if (saved) Object.assign(me, { name: String(saved.name || "").slice(0, 20), country: String(saved.country || "") });
  } catch {}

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
  const stickersToggle = $("stickers");
  const myName = $("myName");
  const myCountry = $("myCountry");
  const helloPreview = $("helloPreview");

  // ---------- Emoji images (flags and stickers) ----------
  // Twemoji SVGs have no width/height, which some browsers refuse to draw, so add them.
  const emojiCache = new Map();
  function loadEmoji(file) {
    if (!emojiCache.has(file)) {
      emojiCache.set(file, fetch(`assets/emoji/${file}.svg`)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))))
        .then((svg) => new Promise((resolve) => {
          const sized = svg.replace("<svg ", '<svg width="144" height="144" ');
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(sized);
        }))
        .catch(() => null));
    }
    return emojiCache.get(file);
  }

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

  // Theme cards with a tiny painted preview of each strip style
  const themesEl = $("themes");
  THEMES.forEach((th) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "theme-card";
    b.title = th.name;
    const cv = document.createElement("canvas");
    cv.width = 120;
    cv.height = 160;
    const cx = cv.getContext("2d");
    th.bg(cx, 120, 160);
    cx.fillStyle = "rgba(120,120,130,.55)";
    for (const y of [16, 66]) {
      if (th.border) { cx.fillStyle = th.border.color; cx.fillRect(14, y - 3, 92, 46); }
      cx.fillStyle = "rgba(150,150,160,.75)";
      cx.fillRect(17, y, 86, 40);
    }
    const label = document.createElement("span");
    label.textContent = th.name;
    b.append(cv, label);
    loadEmoji(th.icon).then((img) => img && cx.drawImage(img, 76, 112, 36, 36));
    b.addEventListener("click", () => setSetting("theme", th));
    themesEl.appendChild(b);
  });
  refreshers.theme = () => {
    [...themesEl.children].forEach((c, i) => c.setAttribute("aria-pressed", String(THEMES[i] === state.theme)));
    document.documentElement.style.setProperty("--accent", state.theme.accent);
    document.documentElement.style.setProperty("--accent-ink", state.theme.accentInk || "#ffffff");
  };
  refreshers.stickers = () => { stickersToggle.checked = state.stickers; };

  // ---------- You: name and country ----------
  myCountry.innerHTML = '<option value="">Pick your country…</option>' +
    COUNTRIES.map((c) => `<option value="${c.code}">${flagEmoji(c.code)} ${c.name}</option>`).join("");
  myName.value = me.name;
  myCountry.value = me.country;

  function profileChanged() {
    me.name = myName.value.trim().slice(0, 20);
    me.country = myCountry.value;
    try { localStorage.setItem("booth-me", JSON.stringify(me)); } catch {}
    updateLabels();
    send({ t: "profile", ...me });
  }
  myName.addEventListener("input", profileChanged);
  myCountry.addEventListener("change", profileChanged);

  function personLabel(p, fallback) {
    const c = COUNTRIES.find((x) => x.code === p.country);
    return `${c ? flagEmoji(c.code) + " " : ""}${p.name || fallback}`;
  }

  function updateLabels() {
    const c = COUNTRIES.find((x) => x.code === me.country);
    helloPreview.textContent = c ? `${flagEmoji(c.code)} ${c.hello}` : "";
    labelA.textContent = personLabel(me, "You");
    labelB.textContent = personLabel(room.friend, "Your friend");
    labelA.hidden = !room.role && !me.name && !me.country;
  }

  stickersToggle.addEventListener("change", () => setSetting("stickers", stickersToggle.checked));
  for (const k of Object.keys(refreshers)) refreshers[k]();
  updateLabels();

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
      theme: state.theme.id,
      stickers: state.stickers,
      timer: state.timer,
      caption: captionInput.value,
      showDate: showDate.checked,
    };
  }

  function applySettings(s) {
    const f = FILTERS.find((x) => x.id === s.filter);
    const l = LAYOUTS.find((x) => x.id === s.layout);
    const th = THEMES.find((x) => x.id === s.theme);
    if (f) setSetting("filter", f, true);
    if (l) setSetting("layout", l, true);
    if (th) setSetting("theme", th, true);
    if (typeof s.stickers === "boolean") setSetting("stickers", s.stickers, true);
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
      await showResult(await composeStrip(state.shots));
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
    waitingMsg.hidden = room.connected;
    updateLabels();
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
      send({ t: "profile", ...me });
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
    else if (msg.t === "profile") {
      room.friend = {
        name: String(msg.name || "").slice(0, 20),
        country: COUNTRIES.some((c) => c.code === msg.country) ? msg.country : "",
      };
      updateLabels();
    }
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
    Object.assign(room, { peer: null, role: null, code: null, conn: null, call: null, micStream: null, connected: false, friend: { name: "", country: "" } });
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

  const fontsReady = (theme) =>
    Promise.all(theme.fonts.flatMap((f) => [document.fonts.load(`700 40px "${f}"`), document.fonts.load(`400 40px "${f}"`)]))
      .catch(() => {});

  // ---------- Compose ----------
  function sides() {
    // left/right people in the photo: host on the left on both screens
    if (!room.connected) return [me];
    return room.role === "host" ? [me, room.friend] : [room.friend, me];
  }

  async function composeStrip(shots) {
    const { cols } = state.layout;
    const th = state.theme;
    const people = sides();
    const duo = people.length === 2;
    const countryOf = (p) => COUNTRIES.find((c) => c.code === p.country);

    await fontsReady(th);
    const flagImgs = await Promise.all(people.map((p) => (countryOf(p) ? loadEmoji(flagFile(p.country)) : null)));
    const stickerImgs = state.stickers ? (await Promise.all(th.stickers.map(loadEmoji))).filter(Boolean) : [];
    const planeImg = duo ? await loadEmoji("2708") : null;

    const rows = Math.ceil(shots.length / cols);
    const scale = cols === 1 ? 0.75 : 0.6;
    const pw = Math.round(PHOTO_W * scale), ph = Math.round(PHOTO_H * scale);
    const pad = th.pad;
    const gap = 22;
    const W = pad * 2 + cols * pw + (cols - 1) * gap;
    const textW = W - pad * 2 - 20;

    // ----- footer lines -----
    const [titleFont, bodyFont] = th.fonts;
    const lines = [];
    const caption = captionInput.value.trim();
    if (caption) lines.push({ parts: [caption], font: titleFont, weight: 700, size: cols === 1 ? 42 : 46, ink: th.ink, glow: th.glow });

    const named = people.map((p, i) => p.name || (duo ? (countryOf(p) ? countryOf(p).name : (i === 0 ? "Friend 1" : "Friend 2")) : ""));
    if (duo) {
      const parts = [];
      if (flagImgs[0]) parts.push({ img: flagImgs[0] });
      parts.push(named[0]);
      parts.push(planeImg ? { img: planeImg, small: true } : "&");
      parts.push(named[1]);
      if (flagImgs[1]) parts.push({ img: flagImgs[1] });
      lines.push({ parts, font: bodyFont, weight: 700, size: 30, ink: th.ink });
    } else if (people[0].name || flagImgs[0]) {
      const parts = [];
      if (flagImgs[0]) parts.push({ img: flagImgs[0] });
      if (people[0].name) parts.push(people[0].name);
      lines.push({ parts, font: bodyFont, weight: 700, size: 30, ink: th.ink });
    }

    const hellos = [...new Set(people.map((p) => countryOf(p)).filter(Boolean).map((c) => c.hello))];
    if (hellos.length) lines.push({ parts: [hellos.join("  ·  ")], font: bodyFont, weight: 400, size: 28, ink: th.subInk });

    const meta = [];
    const cs = people.map(countryOf);
    if (duo && cs[0] && cs[1] && cs[0].code !== cs[1].code) meta.push(`${distanceKm(cs[0], cs[1]).toLocaleString()} km apart`);
    if (showDate.checked) meta.push(new Date().toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }));
    if (meta.length) lines.push({ parts: [meta.join("  ·  ")], font: bodyFont, weight: 400, size: 22, ink: th.subInk });

    const lineH = (l) => Math.round(l.size * 1.45);
    const footer = lines.length ? 36 + lines.reduce((a, l) => a + lineH(l), 0) + 24 : 40;
    const H = pad + rows * ph + (rows - 1) * gap + footer;

    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    th.bg(ctx, W, H);

    // ----- photos -----
    const boxes = shots.map((s, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      return { x: pad + col * (pw + gap), y: pad + row * (ph + gap), s };
    });
    for (const { x, y, s } of boxes) drawPhoto(ctx, s, x, y, pw, ph, th.border);

    // country flag tags on the first photo, one per person
    if (flagImgs.some(Boolean)) {
      const { x, y } = boxes[0];
      const half = duo ? pw / 2 : pw;
      flagImgs.forEach((img, i) => {
        if (!img) return;
        drawTag(ctx, img, x + i * half + 12, y + 12, 44);
      });
    }

    // ----- stickers -----
    if (stickerImgs.length) {
      const r = rng(state.layout.shots * 31 + cols * 7 + th.stickers.length);
      const size = cols === 1 ? 70 : 64;
      boxes.forEach(({ x, y }, i) => {
        const img = stickerImgs[i % stickerImgs.length];
        const corner = (i + (cols === 2 ? Math.floor(i / 2) : 0)) % 4;
        const cx = corner % 3 === 0 ? x + 6 : x + pw - 6; // 0,3 left; 1,2 right
        const cy = corner < 2 ? y + 6 : y + ph - 6;
        if (i === 0 && corner === 0 && flagImgs.some(Boolean)) return; // don't cover the flag tag
        drawSticker(ctx, img, cx, cy, size * (0.85 + r() * 0.3), (r() - 0.5) * 0.7);
      });
      // a couple in the footer corners
      const fy = H - footer / 2;
      drawSticker(ctx, stickerImgs[(boxes.length) % stickerImgs.length], pad * 0.9, fy, 52, -0.25);
      drawSticker(ctx, stickerImgs[(boxes.length + 1) % stickerImgs.length], W - pad * 0.9, fy, 52, 0.25);
    }

    if (th.postmark) drawPostmark(ctx, boxes[0].x + pw - 70, boxes[0].y + ph - 8, th);

    // ----- footer text -----
    let ty = H - footer + 36;
    for (const l of lines) {
      drawRichLine(ctx, l, W / 2, ty + lineH(l) / 2, textW);
      ty += lineH(l);
    }
    return c;
  }

  function drawPhoto(ctx, s, x, y, w, h, border) {
    ctx.save();
    if (border) {
      const bw = border.width;
      const r = border.radius || 0;
      if (border.shadow) { ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3; }
      if (border.glow) { ctx.shadowColor = border.glow; ctx.shadowBlur = 18; }
      ctx.fillStyle = border.color;
      roundRect(ctx, x - bw, y - bw, w + bw * 2, h + bw * 2, r ? r + bw : 0);
      ctx.fill();
      ctx.shadowColor = "transparent";
      if (r) { roundRect(ctx, x, y, w, h, r); ctx.clip(); }
    }
    ctx.drawImage(s, x, y, w, h);
    ctx.restore();
  }

  function drawTag(ctx, img, x, y, size) {
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.shadowColor = "rgba(0,0,0,.25)";
    ctx.shadowBlur = 6;
    roundRect(ctx, x, y, size + 12, size * 0.75 + 8, 8);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.drawImage(img, x + 6, y + 4 - size * 0.125, size, size);
    ctx.restore();
  }

  function drawSticker(ctx, img, cx, cy, size, rot) {
    if (!img) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.shadowColor = "rgba(0,0,0,.28)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  function drawPostmark(ctx, cx, cy, th) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.22);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = th.subInk;
    ctx.fillStyle = th.subInk;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 13px "Space Mono", monospace`;
    ctx.fillText("PAR AVION", 0, -12);
    ctx.font = `700 12px "Space Mono", monospace`;
    ctx.fillText(new Date().toLocaleDateString(undefined, { day: "2-digit", month: "short" }).toUpperCase(), 0, 6);
    ctx.font = `400 10px "Space Mono", monospace`;
    ctx.fillText("✦ BOOTH ✦", 0, 22);
    ctx.restore();
  }

  // Draw a centred line made of text pieces and inline images, shrinking it to fit.
  function drawRichLine(ctx, line, cx, cy, maxW) {
    let size = line.size;
    const fontStr = (sz) => `${line.weight} ${sz}px "${line.font}", "DM Sans", system-ui, sans-serif`;
    const space = () => size * 0.3;
    const measure = () => {
      ctx.font = fontStr(size);
      return line.parts.reduce((w, p, i) => w + (i ? space() : 0) + (typeof p === "string" ? ctx.measureText(p).width : size * (p.small ? 0.9 : 1.15)), 0);
    };
    let total = measure();
    while (total > maxW && size > 12) { size -= 2; total = measure(); }
    ctx.save();
    ctx.font = fontStr(size);
    ctx.fillStyle = line.ink;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    if (line.glow) { ctx.shadowColor = line.glow; ctx.shadowBlur = 16; }
    let x = cx - total / 2;
    line.parts.forEach((p, i) => {
      if (i) x += space();
      if (typeof p === "string") {
        ctx.fillText(p, x, cy);
        x += ctx.measureText(p).width;
      } else {
        const s = size * (p.small ? 0.9 : 1.15);
        ctx.drawImage(p.img, x, cy - s / 2, s, s);
        x += s;
      }
    });
    ctx.restore();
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
