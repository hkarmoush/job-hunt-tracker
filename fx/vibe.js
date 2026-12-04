/* Vibe mode, level 1: celebrations.
 * Listens to jh:* events from index.html and answers real progress with confetti, fireworks and toasts.
 * Off when the user turns Vibe off or the system asks for reduced motion.
 * Exposes window.VIBE so later layers can reuse the particle engine.
 */
(() => {
  "use strict";
  const KEY = "jh-vibe";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const listeners = new Set();

  const VIBE = (window.VIBE = {
    on: () => !reduce.matches && localStorage.getItem(KEY) !== "off",
    onToggle: (fn) => listeners.add(fn),
  });

  /* ---------- toggle ---------- */
  function syncToggle() {
    const on = VIBE.on();
    root.dataset.vibe = on ? "on" : "off";
    document.querySelectorAll(".vibe-btn").forEach((b) => {
      b.setAttribute("aria-pressed", String(on));
      b.disabled = reduce.matches;
      b.title = reduce.matches ? "Your system asks for reduced motion" : on ? "Vibe mode on" : "Vibe mode off";
    });
    listeners.forEach((fn) => fn(on));
  }
  document.querySelectorAll(".vibe-btn").forEach((b) => b.addEventListener("click", () => {
    localStorage.setItem(KEY, VIBE.on() ? "off" : "on");
    syncToggle();
    if (VIBE.on()) { burst(center(b), {count: 40, power: 7}); toast("Vibe mode on", {sub: "Wins get loud now."}); }
  }));
  reduce.addEventListener?.("change", syncToggle);

  /* ---------- where did the user act? ---------- */
  let lastPt = null;
  addEventListener("pointerdown", (e) => { lastPt = {x: e.clientX, y: e.clientY, t: performance.now()}; }, true);
  addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && document.activeElement) { const c = center(document.activeElement); lastPt = {...c, t: performance.now()}; }
  }, true);
  function center(el) { const r = el.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; }
  function origin() { return lastPt && performance.now() - lastPt.t < 4000 ? lastPt : {x: innerWidth / 2, y: innerHeight * 0.4}; }
  VIBE.origin = origin;

  /* ---------- particle engine ---------- */
  const canvas = document.createElement("canvas");
  canvas.className = "vibe-canvas"; canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  let dpr = 1;
  function resize() { dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; }
  resize(); addEventListener("resize", resize);

  const P = [];
  const emitters = [];
  let raf = 0, last = 0;
  function palette() {
    const cs = getComputedStyle(root);
    return ["--c1", "--c2", "--c3", "--c4", "--c5", "--c6", "--c7"].map((v) => cs.getPropertyValue(v).trim() || "#14b8a6");
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];

  function add(p) { if (P.length < 1400) P.push(p); kick(); }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    for (let i = emitters.length - 1; i >= 0; i--) if (emitters[i](dt, now) === false) emitters.splice(i, 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0 || p.y > innerHeight + 40) { P.splice(i, 1); continue; }
      if (p.update) p.update(p, dt);
      p.vx *= Math.pow(p.drag, dt * 60); p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.g * dt * 60;
      p.px = p.x; p.py = p.y; p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; p.rot += p.vr * dt * 60;
      const a = Math.min(1, p.life / p.fade);
      ctx.globalAlpha = a;
      DRAW[p.kind](p);
    }
    ctx.globalAlpha = 1;
    if (P.length || emitters.length) raf = requestAnimationFrame(tick);
    else { raf = 0; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  const DRAW = {
    confetti(p) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.rot * 1.7 + p.seed));
      ctx.fillStyle = p.color;
      if (p.shape === 0) ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      else { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    },
    spark(p) {
      ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(p.px ?? p.x, p.py ?? p.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    },
    dot(p) { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); },
    rain(p) { ctx.strokeStyle = p.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2, p.y - p.vy * 2); ctx.stroke(); },
    glyph(p) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot * 0.2); ctx.font = `${p.size}px system-ui`; ctx.fillStyle = p.color; ctx.textAlign = "center"; ctx.fillText(p.text, 0, 0); ctx.restore(); },
  };
  VIBE.add = add; VIBE.addEmitter = (fn) => { emitters.push(fn); kick(); }; VIBE.palette = palette; VIBE.DRAW = DRAW;

  function burst(at, {count = 120, power = 13, spread = Math.PI * 2, angle = -Math.PI / 2, colors = palette(), life = [2.2, 3.6]} = {}) {
    for (let i = 0; i < count; i++) {
      const a = angle + rnd(-spread / 2, spread / 2), v = rnd(power * 0.35, power);
      add({kind: "confetti", x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.32, drag: 0.965, rot: rnd(0, 6), vr: rnd(-0.25, 0.25),
        seed: rnd(0, 6), size: rnd(6, 11), shape: Math.random() < 0.7 ? 0 : 1, color: pick(colors), life: rnd(...life), fade: 0.8});
    }
  }
  function cannons(power = 20) {
    const c = palette();
    burst({x: -10, y: innerHeight + 10}, {count: 110, power, spread: 0.55, angle: -Math.PI / 3, colors: c});
    burst({x: innerWidth + 10, y: innerHeight + 10}, {count: 110, power, spread: 0.55, angle: -Math.PI * 2 / 3, colors: c});
  }
  function shower(count = 240) {
    const c = palette(); let left = count;
    VIBE.addEmitter(() => {
      for (let i = 0; i < 8 && left > 0; i++, left--) add({kind: "confetti", x: rnd(0, innerWidth), y: -12, vx: rnd(-1.5, 1.5), vy: rnd(1, 3), g: 0.06, drag: 0.99,
        rot: rnd(0, 6), vr: rnd(-0.2, 0.2), seed: rnd(0, 6), size: rnd(6, 11), shape: 0, color: pick(c), life: 6, fade: 1});
      return left > 0;
    });
  }
  function sparks(at, {count = 18, power = 6, colors = palette()} = {}) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, Math.PI * 2), v = rnd(power * 0.4, power);
      add({kind: "spark", x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.05, drag: 0.92, rot: 0, vr: 0, size: 2.2, color: pick(colors), life: rnd(0.4, 0.8), fade: 0.4});
    }
  }
  function fireworks(seconds = 5) {
    const c = palette(); let t = 0, next = 0;
    VIBE.addEmitter((dt) => {
      t += dt;
      if (t >= next && t < seconds) {
        next = t + rnd(0.18, 0.45);
        const x = rnd(innerWidth * 0.15, innerWidth * 0.85), apex = rnd(innerHeight * 0.12, innerHeight * 0.45), color = pick(c);
        add({kind: "dot", x, y: innerHeight + 5, vx: rnd(-0.6, 0.6), vy: -Math.sqrt(2 * 0.18 * (innerHeight - apex)), g: 0.18, drag: 1, rot: 0, vr: 0, size: 2.6, color, life: 4, fade: 0.1,
          update(p) {
            if (Math.random() < 0.7) add({kind: "dot", x: p.x, y: p.y, vx: rnd(-0.3, 0.3), vy: rnd(0, 0.6), g: 0.02, drag: 0.95, rot: 0, vr: 0, size: 1.4, color: p.color, life: 0.45, fade: 0.45});
            if (p.vy >= -0.4) { p.life = 0; explode(p.x, p.y, p.color); }
          }});
      }
      return t < seconds + 0.1;
    });
  }
  function explode(x, y, color) {
    const n = 70, ring = Math.random() < 0.35, alt = pick(palette());
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.05, 0.05), v = ring ? 6.5 : rnd(1.5, 7.5);
      add({kind: "spark", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.07, drag: 0.955, rot: 0, vr: 0, size: 2.1, color: i % 3 ? color : alt, life: rnd(1, 1.7), fade: 0.7});
    }
  }
  function rain(seconds = 2.5) {
    let t = 0;
    VIBE.addEmitter((dt) => {
      t += dt;
      for (let i = 0; i < 6; i++) add({kind: "rain", x: rnd(-40, innerWidth), y: -10, vx: 1.2, vy: rnd(10, 14), g: 0.2, drag: 1, rot: 0, vr: 0, size: 1, color: "rgba(120,160,200,.7)", life: 2, fade: 0.2});
      return t < seconds;
    });
  }
  Object.assign(VIBE, {burst, cannons, shower, sparks, fireworks, rain});

  /* ---------- flash, pop, toast ---------- */
  const flashEl = document.createElement("div"); flashEl.className = "vibe-flash"; document.body.appendChild(flashEl);
  VIBE.flash = () => flashEl.animate([{opacity: 0}, {opacity: 1, offset: 0.15}, {opacity: 0}], {duration: 900, easing: "ease-out"});
  VIBE.pop = (el, scale = 1.25) => el && el.animate([{transform: "scale(1)"}, {transform: `scale(${scale})`}, {transform: "scale(1)"}], {duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)"});

  const toasts = document.createElement("div"); toasts.className = "vibe-toasts"; toasts.setAttribute("role", "status"); toasts.setAttribute("aria-live", "polite");
  document.body.appendChild(toasts);
  const ICONS = {
    win: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
    spark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.5l-1.9-5.9L4 10.7l6.1-1.9z"/></svg>',
  };
  function toast(text, {sub = "", tone = "spark", big = false, ms = 2800} = {}) {
    const el = document.createElement("div");
    el.className = `vibe-toast ${tone}${big ? " big" : ""}`;
    el.innerHTML = `<span class="vt-icon">${ICONS[tone] || ICONS.spark}</span><span></span>`;
    const body = el.lastElementChild; body.textContent = text;
    if (sub) { const s = document.createElement("small"); s.textContent = sub; body.appendChild(s); }
    toasts.appendChild(el);
    el.animate([{opacity: 0, transform: "translateY(-16px) scale(.9)"}, {opacity: 1, transform: "translateY(0) scale(1)"}], {duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)"});
    setTimeout(() => el.animate([{opacity: 1}, {opacity: 0, transform: "translateY(-10px)"}], {duration: 260, easing: "ease-in"}).finished.then(() => el.remove()), ms);
  }
  VIBE.toast = toast;

  /* ---------- reactions to real progress ---------- */
  const LINES = {
    replied: ["They replied! You 1, Silence 0.", "A human answered. Frame this moment.", "Reply unlocked."],
    interviewing: ["Interview mode: ON", "They want to talk to you. Of course they do.", "Calendar invite energy."],
    applied: ["Application launched.", "Shot taken. Can't score without shooting."],
    inbox: ["Inbox zero. Absolute legend.", "Every reply sorted. Go touch grass."],
  };
  let lastBig = 0;
  const big = () => { lastBig = performance.now(); };
  const on = (name, fn) => document.addEventListener("jh:" + name, (e) => { if (VIBE.on()) fn(e.detail || {}); });

  on("stage", (d) => {
    if (!d.up) return;
    if (d.to === "replied") { big(); burst(origin(), {count: 140}); toast(pick(LINES.replied), {sub: d.name, tone: "win"}); }
    else if (d.to === "interviewing") { big(); burst(origin(), {count: 160}); cannons(); toast(pick(LINES.interviewing), {sub: d.name, tone: "win", big: true}); }
  });
  on("appstage", (d) => {
    if (d.to === "Offer") { big(); VIBE.flash(); fireworks(6); cannons(24); toast("OFFER!!!", {sub: `${d.company} · ${d.role}`, tone: "win", big: true, ms: 5000}); }
    else if (/Interview|Final|Screening/.test(d.to)) { big(); burst(origin(), {count: 150}); cannons(); toast(pick(LINES.interviewing), {sub: d.company, tone: "win"}); }
    else if (!d.from || d.to === "Applied") { big(); burst(origin(), {count: 90, power: 10}); toast(pick(LINES.applied), {sub: d.company}); }
  });
  on("taskdone", (d) => {
    big(); burst(origin(), {count: 36, power: 7});
    setTimeout(() => {
      const box = document.querySelector(`[data-task="${CSS.escape(d.id)}"]`);
      if (box) { VIBE.pop(box, 1.5); box.closest("li")?.classList.add("just-done"); }
    }, 0);
  });
  on("inboxzero", () => { big(); shower(260); toast(pick(LINES.inbox), {tone: "win", big: true}); });
  on("decide", (d) => { if (d.decision) sparks(origin(), {count: 16}); });
  on("logged", () => { setTimeout(() => { if (performance.now() - lastBig > 300) sparks(origin(), {count: 22, power: 7}); }, 0); });

  syncToggle();
})();
