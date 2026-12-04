/* Vibe mode, level 3: personality.
 * Bolt the robot buddy (reacts to your progress, naps when you go quiet, sweats before interviews),
 * a daily outreach streak, XP levels, a live interview countdown, a rain-then-sun moment for rejections,
 * and a disco mode (type "disco" or the Konami code).
 * Needs fx/vibe.js. The countdown always shows; everything else hides when Vibe is off.
 */
(() => {
  "use strict";
  const V = window.VIBE, JH = window.JH;
  if (!V || !JH) return;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const DAY = 86400000;
  const dayStr = (d) => d.toISOString().slice(0, 10);

  /* ---------- stats from the CRM ---------- */
  const XP = {follow: 1, comment: 3, connect: 2, message: 5, accepted: 4, reply: 10, interview: 25, application: 8, note: 0};
  const OUTREACH = new Set(["comment", "connect", "message", "application", "interview"]);
  const TITLES = ["Lurker", "Networker", "Connector", "Closer", "Headhunted", "Recruiter Magnet", "Offer Collector", "Legend"];
  const need = (n) => 25 * n * (n + 1); // XP needed to finish level n
  function stats() {
    const crm = JH.crm;
    let xp = crm.interactions.reduce((a, i) => a + (XP[i.type] ?? 1), 0);
    xp += crm.applications.filter((a) => a.stage === "Offer").length * 100;
    let level = 1; while (xp >= need(level)) level++;
    const floor = need(level - 1), ceil = need(level);
    const days = new Set(crm.interactions.filter((i) => OUTREACH.has(i.type)).map((i) => i.date));
    const t = new Date(JH.today() + "T00:00:00Z");
    let d = days.has(dayStr(t)) ? t : new Date(t - DAY), streak = 0;
    while (days.has(dayStr(d))) { streak++; d = new Date(d - DAY); }
    const lastDate = crm.interactions.reduce((m, i) => (i.date > m ? i.date : m), "");
    const idleDays = lastDate ? Math.floor((t - new Date(lastDate + "T00:00:00Z")) / DAY) : 99;
    return {xp, level, title: TITLES[Math.min(level, TITLES.length) - 1], pct: (xp - floor) / (ceil - floor), toNext: ceil - xp,
      streak, todayDone: days.has(JH.today()), idleDays, interview: nextInterview()};
  }
  function nextInterview() {
    const now = Date.now();
    return JH.crm.applications.map((a) => {
      const m = `${a.next_step || ""}`.match(/(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})/);
      if (!m) return null;
      // dates in next_step are Amman time (UTC+3, no DST)
      const at = Date.parse(`${m[1]}T${m[2].padStart(2, "0")}:${m[3]}:00+03:00`);
      return {at, company: a.company};
    }).filter((x) => x && x.at > now - 2 * 3600e3).sort((a, b) => a.at - b.at)[0] || null;
  }

  /* ---------- dock ---------- */
  const dock = document.createElement("div");
  dock.className = "buddy-dock";
  dock.innerHTML = `
    <div class="buddy-card" id="buddy-card" hidden>
      <div class="bc-line" aria-live="polite"></div>
      <div class="bc-row"><span class="flame" aria-hidden="true">${flameSvg()}</span><span><b class="bc-streak"></b><small class="bc-streak-sub"></small></span></div>
      <div class="bc-row bc-level"><span class="lvl-badge"></span><span style="flex:1"><b class="bc-title"></b><span class="xpbar"><i></i></span><small class="bc-xp"></small></span></div>
      <button class="btn sm bc-tuck" type="button">Tuck Bolt away</button>
    </div>
    <div class="buddy-pills" aria-hidden="true"><span class="pill streak-pill"><span class="flame">${flameSvg()}</span><b></b></span><span class="pill lvl-pill"></span></div>
    <button class="buddy" type="button" aria-label="Bolt, your job hunt buddy. Show streak and level" aria-expanded="false" aria-controls="buddy-card">${robotSvg()}</button>
    <div class="bubble" aria-hidden="true"></div>`;
  document.body.appendChild(dock);
  const bot = dock.querySelector(".buddy"), card = dock.querySelector(".buddy-card"), bubble = dock.querySelector(".bubble");
  const svg = bot.querySelector("svg");

  function flameSvg() {
    return '<svg viewBox="0 0 24 32" width="18" height="24"><path class="fl-o" d="M12 1C14 8 21 11 21 20a9 9 0 0 1-18 0c0-5 3-7 4-11 1 3 2 4 3 4 0-5 1-8 2-12z"/><path class="fl-i" d="M12 14c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 1 1 2 2 2 2 0-3 0-4 1-6z"/></svg>';
  }
  function robotSvg() {
    return `<svg viewBox="0 0 120 130" width="76" height="82" aria-hidden="true">
      <g class="b-body">
        <line x1="60" y1="20" x2="60" y2="8" class="b-stroke"/><circle cx="60" cy="7" r="5.5" class="b-bulb"/>
        <rect x="18" y="20" width="84" height="64" rx="22" class="b-head"/>
        <rect x="28" y="32" width="64" height="40" rx="14" class="b-screen"/>
        <g class="b-eyes"><rect x="41" y="44" width="10" height="14" rx="5" class="b-eye"/><rect x="69" y="44" width="10" height="14" rx="5" class="b-eye"/></g>
        <path d="M50 63 Q60 70 70 63" class="b-mouth"/>
        <ellipse cx="35" cy="64" rx="5" ry="3" class="b-blush"/><ellipse cx="85" cy="64" rx="5" ry="3" class="b-blush"/>
        <path d="M94 34 q5 7 0 11 q-5 -4 0 -11z" class="b-sweat"/>
        <rect x="38" y="86" width="44" height="30" rx="12" class="b-torso"/><circle cx="60" cy="101" r="5" class="b-core"/>
        <path d="M38 94 Q24 98 20 110" class="b-arm b-arm-l b-stroke"/><path d="M82 94 Q96 98 100 110" class="b-arm b-arm-r b-stroke"/>
      </g>
      <g class="b-zz"><text x="92" y="24">z</text><text x="100" y="12">Z</text></g>
    </svg>`;
  }

  /* ---------- buddy brain ---------- */
  const SAY = {
    idle: ["Every DM is a lottery ticket with better odds.", "Recruiters love a Flutter lead. Just saying.", "Hydrate. Then network.", "You're one reply away from a plot twist.", "I believe in you. I'm a robot, I can't lie."],
    sleep: ["zzz… wake me when you send a DM…", "It's been quiet. Too quiet."],
    nervous: ["Interview soon! Fill those prep blanks!", "Deep breaths. You know BLoC better than they do.", "Don't forget the salary number!"],
    cheer: ["LET'S GOOO", "That's my human!", "Beep boop, hired energy."],
    sad: ["Their loss. Genuinely.", "Rejection is just redirection.", "Next one's yours."],
    pet: ["Hehe.", "Again!", "I'm not ticklish. I'm a robot.", "*happy beeps*"],
  };
  let mood = "idle", moodTimer = 0, sayTimer = 0;
  function baseMood() {
    const s = stats();
    if (s.interview && s.interview.at - Date.now() < DAY && s.interview.at > Date.now()) return "nervous";
    if (s.idleDays >= 2) return "sleep";
    return "idle";
  }
  function setMood(m, ms) {
    mood = m; svg.setAttribute("class", "mood-" + m);
    clearTimeout(moodTimer);
    if (ms) moodTimer = setTimeout(() => setMood(baseMood()), ms);
  }
  function say(text, ms = 3200) {
    if (!card.hidden) return;
    bubble.textContent = text; bubble.classList.add("show");
    clearTimeout(sayTimer); sayTimer = setTimeout(() => bubble.classList.remove("show"), ms);
  }
  function hop(h = 18) { bot.animate([{transform: "translateY(0)"}, {transform: `translateY(-${h}px)`, offset: 0.4}, {transform: "translateY(0)"}], {duration: 520, easing: "cubic-bezier(.34,1.56,.64,1)"}); }
  V.buddy = {setMood, say, hop};

  // eyes follow the pointer
  addEventListener("pointermove", (e) => {
    if (mood === "sleep" || !V.on()) return;
    const r = bot.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.35), d = Math.hypot(dx, dy) || 1;
    svg.style.setProperty("--ex", (dx / d) * Math.min(4, d / 40) + "px"); svg.style.setProperty("--ey", (dy / d) * Math.min(3, d / 50) + "px");
  }, {passive: true});

  let pets = 0, petTimer = 0;
  bot.addEventListener("click", () => {
    if (document.documentElement.classList.contains("disco")) { disco(false); say("Party's over. Back to work."); return; }
    if (dock.classList.contains("tucked")) { dock.classList.remove("tucked"); localStorage.removeItem("jh-buddy"); hop(); say("I'm back!"); return; }
    pets++; clearTimeout(petTimer); petTimer = setTimeout(() => { pets = 0; }, 1200);
    if (pets >= 4) {
      pets = 0; const r = bot.getBoundingClientRect();
      for (let i = 0; i < 14; i++) V.add({kind: "glyph", text: "♥", x: r.left + r.width / 2 + rnd(-20, 20), y: r.top + 20, vx: rnd(-2, 2), vy: rnd(-5, -2.5), g: -0.02, drag: 0.98, rot: 0, vr: rnd(-0.1, 0.1), size: rnd(14, 24), color: pick(["#f472b6", "#fb7185", "#f43f5e"]), life: 1.6, fade: 0.8});
      setMood("cheer", 1500); say(pick(SAY.pet)); hop(24); return;
    }
    const open = card.hidden; card.hidden = !open; bot.setAttribute("aria-expanded", String(open));
    if (open) bubble.classList.remove("show");
    hop(10);
    if (open) { paint(); card.querySelector(".bc-line").textContent = pick(SAY[mood] || SAY.idle); }
  });
  card.querySelector(".bc-tuck").addEventListener("click", () => { card.hidden = true; dock.classList.add("tucked"); localStorage.setItem("jh-buddy", "tucked"); });
  if (localStorage.getItem("jh-buddy") === "tucked") dock.classList.add("tucked");
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !card.hidden) { card.hidden = true; bot.setAttribute("aria-expanded", "false"); } });

  /* ---------- paint stats ---------- */
  let prev = null;
  function paint() {
    const s = stats();
    dock.querySelector(".bc-streak").textContent = s.streak ? `${s.streak}-day streak` : "No streak yet";
    dock.querySelector(".bc-streak-sub").textContent = s.streak && !s.todayDone ? " · log a touch today to keep it" : s.todayDone ? " · today counted" : " · send one DM to start";
    dock.querySelector(".lvl-badge").textContent = s.level;
    dock.querySelector(".bc-title").textContent = `Level ${s.level} · ${s.title}`;
    dock.querySelector(".xpbar i").style.width = Math.round(s.pct * 100) + "%";
    dock.querySelector(".bc-xp").textContent = `${s.xp} XP · ${s.toNext} to level ${s.level + 1}`;
    dock.querySelector(".streak-pill b").textContent = s.streak;
    dock.querySelector(".streak-pill").classList.toggle("cold", !s.streak);
    dock.querySelector(".streak-pill").classList.toggle("risk", !!s.streak && !s.todayDone);
    dock.querySelector(".lvl-pill").textContent = `Lv ${s.level}`;
    dock.style.setProperty("--flame", String(Math.min(1, 0.55 + s.streak * 0.06)));
    if (prev && V.on()) {
      if (s.level > prev.level) { V.fireworks(4); V.toast(`LEVEL UP: ${s.title}`, {sub: `Level ${s.level}`, tone: "win", big: true}); setMood("cheer", 3000); say("LEVEL UP!"); }
      else if (s.streak > prev.streak) { const r = dock.querySelector(".streak-pill").getBoundingClientRect(); V.burst({x: r.left + r.width / 2, y: r.top}, {count: 40, power: 8, colors: ["#f59e0b", "#ea580c", "#fde047"]}); V.toast(`${s.streak}-day streak`, {sub: "Keep the fire going"}); }
    }
    prev = s;
    if (!moodTimer || mood === "idle" || mood === "sleep" || mood === "nervous") setMood(baseMood());
    return s;
  }
  document.addEventListener("jh:ready", () => { paint(); const m = baseMood(); setTimeout(() => say(pick(SAY[m])), 900); });
  document.addEventListener("jh:change", paint);

  /* ---------- reactions ---------- */
  const on = (name, fn) => document.addEventListener("jh:" + name, (e) => { if (V.on()) fn(e.detail || {}); });
  on("stage", (d) => {
    if (d.to === "closed") return rejection(d.name);
    if (d.up && ["replied", "interviewing"].includes(d.to)) { setMood("cheer", 2600); hop(26); say(pick(SAY.cheer)); }
  });
  on("appstage", (d) => {
    if (d.to === "Rejected") return rejection(d.company);
    if (d.to === "Offer" || /Interview|Final/.test(d.to)) { setMood("cheer", 3500); hop(30); say(pick(SAY.cheer)); }
  });
  on("taskdone", () => { hop(8); });
  on("inboxzero", () => { setMood("cheer", 3000); say("Inbox zero?! Who ARE you?"); });

  const cloud = document.createElement("div"); cloud.className = "fx-cloud"; cloud.setAttribute("aria-hidden", "true");
  cloud.innerHTML = '<svg viewBox="0 0 200 90" width="260"><path d="M50 80h110a30 30 0 0 0 0-60 40 40 0 0 0-75-8A32 32 0 0 0 50 80z"/></svg>';
  const sun = document.createElement("div"); sun.className = "fx-sun"; sun.setAttribute("aria-hidden", "true");
  sun.innerHTML = '<svg viewBox="0 0 200 200" width="220"><g class="rays">' + Array.from({length: 12}, (_, i) => `<rect x="96" y="6" width="8" height="34" rx="4" transform="rotate(${i * 30} 100 100)"/>`).join("") + '</g><circle cx="100" cy="100" r="46"/><path d="M80 104 q20 22 40 0" class="smile"/><circle cx="84" cy="92" r="5" class="eye"/><circle cx="116" cy="92" r="5" class="eye"/></svg>';
  document.body.append(cloud, sun);
  function rejection(who) {
    setMood("sad", 2600); say(pick(SAY.sad));
    cloud.animate([{transform: "translate(-50%,-140%)", opacity: 0}, {transform: "translate(-50%,0)", opacity: 1, offset: 0.15}, {transform: "translate(-50%,0)", opacity: 1, offset: 0.8}, {transform: "translate(-50%,-140%)", opacity: 0}], {duration: 3000, easing: "ease-in-out"});
    V.rain(2.4);
    setTimeout(() => {
      sun.animate([{transform: "translate(-50%,60%) scale(.4) rotate(-40deg)", opacity: 0}, {transform: "translate(-50%,0) scale(1) rotate(0)", opacity: 1, offset: 0.25}, {transform: "translate(-50%,0) scale(1) rotate(25deg)", opacity: 1, offset: 0.8}, {transform: "translate(-50%,-30%) scale(.8) rotate(40deg)", opacity: 0}], {duration: 2600, easing: "cubic-bezier(.16,1,.3,1)"});
      V.toast("Their loss. Next!", {sub: who || "", tone: "spark"});
      setMood("cheer", 1500);
    }, 2500);
  }

  /* ---------- interview countdown in the overview hero ---------- */
  let tick = 0;
  document.addEventListener("jh:render", (e) => {
    clearInterval(tick);
    if (e.detail.view !== "overview") return;
    const hero = document.querySelector(".hero"), when = hero?.querySelector(".when");
    const iv = nextInterview();
    if (!hero || !iv) return;
    const el = document.createElement("div"); el.className = "countdown"; el.setAttribute("aria-live", "off");
    when.after(el);
    const upd = () => {
      const ms = iv.at - Date.now();
      hero.dataset.heat = ms <= 0 ? "now" : ms < 2 * 3600e3 ? "blazing" : ms < DAY ? "hot" : ms < 3 * DAY ? "warm" : "cool";
      if (ms <= 0) { el.textContent = "Happening now. You've got this."; return; }
      const d = Math.floor(ms / DAY), h = Math.floor(ms / 3600e3) % 24, m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60;
      el.innerHTML = [[d, "d"], [h, "h"], [m, "m"], [s, "s"]].map(([v, u]) => `<span><b>${String(v).padStart(2, "0")}</b>${u}</span>`).join("");
    };
    upd(); tick = setInterval(upd, 1000);
  });

  /* ---------- disco mode ---------- */
  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  let seq = [], typed = "";
  const ball = document.createElement("div"); ball.className = "disco-ball"; ball.setAttribute("aria-hidden", "true");
  ball.innerHTML = '<span class="string"></span><svg viewBox="0 0 100 100" width="90"><defs><pattern id="tiles" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#e5e7eb"/><rect width="4" height="4" fill="#fff"/></pattern></defs><circle cx="50" cy="50" r="46" fill="url(#tiles)" stroke="#9ca3af"/></svg>';
  const lights = document.createElement("div"); lights.className = "disco-lights"; lights.setAttribute("aria-hidden", "true");
  lights.innerHTML = "<i></i><i></i><i></i><i></i><i></i>";
  document.body.append(ball, lights);
  function disco(onOff) {
    const html = document.documentElement, now = onOff ?? !html.classList.contains("disco");
    if (now && !V.on()) return;
    html.classList.toggle("disco", now);
    if (now) { setMood("dance"); say("DISCO MODE!"); V.toast("Disco mode", {sub: "Tap Bolt or press Esc to stop"}); V.shower(160); }
    else setMood(baseMood());
  }
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.documentElement.classList.contains("disco")) return disco(false);
    seq = [...seq, e.key].slice(-KONAMI.length);
    if (seq.join() === KONAMI.join()) { seq = []; return disco(); }
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    typed = (typed + e.key.toLowerCase()).slice(-5);
    if (typed === "disco") { typed = ""; disco(); }
  });

  V.onToggle((v) => { if (!v) disco(false); });
  // idle chatter every few minutes
  setInterval(() => { if (V.on() && mood === "idle" && card.hidden && !dock.classList.contains("tucked") && Math.random() < 0.5) { say(pick(SAY.idle)); hop(8); } }, 150000);
})();
