/* Vibe mode, level 2: life on load.
 * Count-up numbers, growing funnel and chart bars, staggered page entrances,
 * a sliding nav indicator, 3D tilt with glare, magnetic primary buttons and click ripples.
 * Needs fx/vibe.js (window.VIBE). Does nothing when Vibe is off.
 */
(() => {
  "use strict";
  const V = window.VIBE;
  if (!V) return;
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const SPRING = "cubic-bezier(.34,1.56,.64,1)";
  const OUT = "cubic-bezier(.16,1,.3,1)";
  const fine = matchMedia("(pointer: fine)");
  let lastView = null;

  /* ---------- entrances ---------- */
  function countUp(el, delay = 0) {
    const raw = el.textContent.trim(), m = raw.match(/^(-?\d[\d,]*)(%?)$/);
    if (!m) return;
    const target = +m[1].replace(/,/g, ""), suffix = m[2], t0 = performance.now() + delay, dur = 1100;
    el.textContent = "0" + suffix;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(2, -10 * k);
      el.textContent = Math.round(target * (k >= 1 ? 1 : e)).toLocaleString() + suffix;
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function enter(els, {y = 14, gap = 45, dur = 520, start = 0} = {}) {
    els.forEach((el, i) => el.animate([{opacity: 0, transform: `translateY(${y}px)`}, {opacity: 1, transform: "none"}],
      {duration: dur, delay: start + i * gap, easing: OUT, fill: "backwards"}));
  }
  function growFunnel() {
    $$(".fbar").forEach((b, i) => b.animate([{transform: "scaleX(0)"}, {transform: "scaleX(1)"}],
      {duration: 900, delay: 250 + i * 70, easing: SPRING, fill: "backwards"}));
  }
  function growChart() {
    const rects = $$('#daily svg rect:not([fill="transparent"])');
    rects.forEach((r) => r.animate([{transform: "scaleY(0)"}, {transform: "scaleY(1)"}],
      {duration: 700, delay: 300 + (+r.dataset.i || 0) * 28, easing: SPRING, fill: "backwards"}));
    $$("#daily svg text").forEach((t) => t.animate([{opacity: 0}, {opacity: 1}], {duration: 400, delay: 700, fill: "backwards"}));
  }

  document.addEventListener("jh:render", (e) => {
    const view = e.detail.view, changed = view !== lastView;
    lastView = view;
    moveIndicator(!changed);
    if (!V.on() || !changed) return;
    const main = document.getElementById("main");
    enter([...main.children].slice(0, 2), {gap: 70});
    if (view === "overview") {
      enter($$(".kpis > *"), {start: 120, gap: 55});
      $$(".kpi .value").forEach((el, i) => countUp(el, 150 + i * 55));
      enter($$(".grid.two > .card, .grid > .card:last-child"), {start: 300, gap: 90});
      growFunnel(); growChart();
    } else {
      enter($$("tbody tr, .rcard, .tasks li").slice(0, 18), {start: 120, gap: 30, y: 10});
      $$(".chips .chip").forEach((c, i) => c.animate([{opacity: 0, transform: "scale(.8)"}, {opacity: 1, transform: "none"}], {duration: 380, delay: 80 + i * 25, easing: SPRING, fill: "backwards"}));
    }
  });

  /* ---------- sliding nav indicator ---------- */
  const nav = document.querySelector("nav.side");
  const ind = document.createElement("div");
  ind.className = "nav-ind"; ind.setAttribute("aria-hidden", "true");
  nav.prepend(ind);
  function moveIndicator(animate) {
    const active = nav.querySelector('.navlink[aria-current="page"]:not(.secondary-hidden)') || nav.querySelector(".more-btn.active");
    const visible = active && active.offsetParent !== null ? active : nav.querySelector(".more-btn.active");
    if (!visible || visible.offsetParent === null) { ind.style.opacity = "0"; return; }
    const n = nav.getBoundingClientRect(), r = visible.getBoundingClientRect();
    const to = `translate(${r.left - n.left + nav.scrollLeft}px, ${r.top - n.top + nav.scrollTop}px)`;
    const from = ind.style.transform;
    Object.assign(ind.style, {width: r.width + "px", height: r.height + "px", transform: to, opacity: "1"});
    if (animate !== false && from && V.on()) ind.animate([{transform: from}, {transform: to}], {duration: 450, easing: SPRING});
    document.documentElement.classList.add("has-nav-ind");
  }
  addEventListener("resize", () => moveIndicator(false));

  /* ---------- tilt + glare ---------- */
  const TILT = ".kpi, .hero, .rcard, .grid.two > .card";
  let tiltEl = null;
  document.addEventListener("pointermove", (e) => {
    if (!V.on() || !fine.matches) return;
    const el = e.target.closest?.(TILT);
    if (tiltEl && tiltEl !== el) resetTilt(tiltEl);
    tiltEl = el;
    if (!el || document.getElementById("drawer")?.classList.contains("open")) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const max = r.height > 220 ? 2.5 : 7;
    el.classList.add("tilting");
    el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * max}deg) rotateY(${(x - 0.5) * max}deg) translateZ(0)`;
    el.style.setProperty("--gx", x * 100 + "%"); el.style.setProperty("--gy", y * 100 + "%");
  }, {passive: true});
  function resetTilt(el) { el.style.transform = ""; el.classList.remove("tilting"); }
  document.addEventListener("pointerleave", () => tiltEl && resetTilt(tiltEl));

  /* ---------- magnetic primary buttons ---------- */
  document.addEventListener("pointermove", (e) => {
    if (!V.on() || !fine.matches) return;
    $$(".btn.primary").forEach((b) => {
      const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = e.clientX - cx, dy = e.clientY - cy;
      const d = Math.hypot(dx, dy), reach = Math.max(r.width, r.height) * 0.9;
      b.style.transform = d < reach ? `translate(${dx * 0.18}px, ${dy * 0.25}px)` : "";
    });
  }, {passive: true});

  /* ---------- ripples ---------- */
  document.addEventListener("pointerdown", (e) => {
    if (!V.on()) return;
    const b = e.target.closest?.(".btn, .chip, .seg button, .navlink");
    if (!b) return;
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2.2, dot = document.createElement("span");
    dot.className = "ripple";
    Object.assign(dot.style, {width: s + "px", height: s + "px", left: e.clientX - r.left - s / 2 + "px", top: e.clientY - r.top - s / 2 + "px"});
    b.appendChild(dot);
    dot.animate([{transform: "scale(0)", opacity: 0.35}, {transform: "scale(1)", opacity: 0}], {duration: 600, easing: "ease-out"}).finished.then(() => dot.remove());
  });

  V.onToggle((on) => { if (!on) $$(TILT + ", .btn.primary").forEach((el) => { el.style.transform = ""; }); });
})();
