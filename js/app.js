/* CityPulse — Phase 4 working prototype (front end only, mock data + localStorage). */
(function () {
  "use strict";
  const D = window.DATA, I = window.ICONS, STR = window.STR;
  const LS_KEY = "citypulse.v1";
  const qs = new URLSearchParams(location.search);

  /* ---------------- persistent state ---------------- */
  function fresh() {
    return { lang: "en", onboarded: false, profile: { name: "Hamza Ali", area: "gulberg" }, myUpvotes: [], notif: true, nextId: 1042, draft: null, queued: [],
      reports: JSON.parse(JSON.stringify(D.reports)), filters: emptyFilters(), sort: "nearest" };
  }
  function emptyFilters() { return { q: "", cats: [], statuses: [], area: "" }; }
  let P;
  try { P = Object.assign(fresh(), JSON.parse(localStorage.getItem(LS_KEY)) || {}); } catch (e) { P = fresh(); }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(P)); } catch (e) { /* storage full or blocked: keep in memory */ } }

  /* ---------------- demo switches (session only) ---------------- */
  const DEMO = { offline: false, empty: false, slow: false, servererr: false, gpsfail: false, camdeny: false, notifdeny: false, session: false };
  Object.keys(DEMO).forEach((k) => { if (qs.get(k) === "1") DEMO[k] = true; });
  if (qs.get("reset") === "1") { P = fresh(); P.onboarded = qs.get("onboarded") === "1"; }
  if (qs.get("lang")) P.lang = qs.get("lang") === "ur" ? "ur" : "en";
  if (qs.get("onboarded") === "1") P.onboarded = true;
  const CAPTURE = qs.get("capture") === "1";
  const isOffline = () => DEMO.offline || !navigator.onLine;

  /* ---------------- helpers ---------------- */
  const t = (k, ...a) => { const v = (STR[P.lang] && STR[P.lang][k] !== undefined) ? STR[P.lang][k] : STR.en[k]; return typeof v === "function" ? v(...a) : (v === undefined ? k : v); };
  const ic = (n, c = "") => `<svg class="ic ${c}" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path d="${I[n] || ""}"/></svg>`;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const L = (o) => (o ? (o[P.lang] || o.en || "") : "");
  const byId = (id) => P.reports.find((r) => String(r.id) === String(id));
  const area = (id) => D.areas.find((a) => a.id === id);
  const road = (id) => D.roads.find((r) => r.id === id);
  const catIcon = (id) => (D.categories.find((c) => c.id === id) || {}).icon || "more_horiz";
  const photoSrc = (p) => (p && p.startsWith("data:") ? p : `assets/photos/${p || "pothole"}.svg`);
  const distUnits = (r) => Math.hypot(r.x - D.me.x, r.y - D.me.y);
  function fmtDist(u) { const m = u * 4; return m < 1000 ? t("m", Math.max(10, Math.round(m / 10) * 10)) : t("km", (m / 1000).toFixed(1)); }
  function fmtAgo(h) { return h < 1 ? t("ago_now") : h < 24 ? t("ago_h", Math.round(h)) : t("ago_d", Math.round(h / 24)); }
  const MON = { en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], ur: ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"] };
  function fmtDate(hAgo) { const d = new Date(Date.now() - hAgo * 3600e3); const p = (n) => String(n).padStart(2, "0"); return `${d.getDate()} ${MON[P.lang][d.getMonth()]} ${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`; }
  function placeName(r) { const rd = r.road && road(r.road), ar = area(r.area); return [rd && rd[P.lang], ar && ar[P.lang]].filter(Boolean).join(P.lang === "ur" ? "، " : ", "); }
  function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; const tt = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - (ax + tt * dx), py - (ay + tt * dy)); }
  function geocode(x, y) {
    let best = null, bd = 1e9;
    D.roads.forEach((rd) => { for (let i = 0; i < rd.pts.length - 1; i++) { const d = segDist(x, y, ...rd.pts[i], ...rd.pts[i + 1]); if (d < bd) { bd = d; best = rd; } } });
    let ar = null, ad = 1e9; D.areas.forEach((a) => { const d = Math.hypot(a.x - x, a.y - y); if (d < ad) { ad = d; ar = a; } });
    return { road: bd < 40 ? best.id : null, area: ar.id };
  }
  const statusChip = (s) => `<span class="chip st-${s}">${ic(D.statusIcon[s])}${esc(t("st_" + s))}</span>`;

  /* ---------------- report logic ---------------- */
  function addHistory(r, st) { r.history = r.history || []; r.history.push([st, 0, Date.now()]); }
  function histHours(h) { return h[2] ? (Date.now() - h[2]) / 3600e3 : h[1]; }
  function canUpvote(r) { return !r.mine && r.status !== "resolved"; }
  function doUpvote(r, opts = {}) {
    if (DEMO.session) return sessionExpired(() => doUpvote(r, opts));
    if (isOffline()) return toast(t("offlineUpvote"), "wifi_off", true);
    if (!canUpvote(r)) return;
    const i = P.myUpvotes.indexOf(r.id);
    if (i >= 0) {
      P.myUpvotes.splice(i, 1); r.upvotes = Math.max(0, r.upvotes - 1); save(); render();
      toast(t("upvoteWithdrawn"), "undo", false, t("undo"), () => doUpvote(r));
    } else {
      P.myUpvotes.push(r.id); r.upvotes += 1;
      if (r.status === "reported") { r.status = "validated"; addHistory(r, "validated"); }
      if (r.status === "validated" && r.upvotes >= D.threshold) { r.status = "escalated"; addHistory(r, "escalated"); }
      save(); render(); toast(t("upvoteThanks"), "check_circle");
    }
  }

  /* ---------------- UI (session) state ---------------- */
  const UI = { myReady: false, feedReady: false, wtIdx: 0, mapSel: 1041, mapPan: null, report: null, cam: null, issueReady: {}, myFilter: "all", faqOpen: { q1: true }, faqQ: "", fd: null, langFlash: false, dupDismissed: false };
  let navDepth = 0;

  /* ---------------- router ---------------- */
  const TAB_SCREENS = { home: 1, map: 1, my: 1, profile: 1, faq: 1 };
  function parse() { const h = location.hash.replace(/^#\/?/, ""); const [name, ...rest] = h.split("/"); return { name: name || (P.onboarded ? "home" : "welcome"), arg: rest.join("/") }; }
  function go(path) { navDepth++; if (location.hash === "#/" + path) render(); else location.hash = "#/" + path; }
  function back(fallback) { if (navDepth > 0) { navDepth--; history.back(); } else { location.replace("#/" + fallback); } }
  window.addEventListener("hashchange", () => { closeOverlay(true); render(); const s = $(".scroll"); if (s) s.scrollTop = 0; });

  const $ = (s) => document.querySelector(s);
  const app = () => document.getElementById("app");

  /* ---------------- chrome ---------------- */
  function statusbar() {
    const wifi = isOffline() ? ic("wifi_off", "ic-xs") : `<svg viewBox="0 0 24 24"><path d="M12 21 1 9.5C4 6.8 7.8 5.3 12 5.3s8 1.5 11 4.2Z"/></svg>`;
    return `<div class="statusbar" aria-hidden="true"><span>9:41</span><span class="sb-icons"><svg viewBox="0 0 24 24"><path d="M2 22h3v-5H2Zm5 0h3v-9H7Zm5 0h3V8h-3Zm5 0h3V3h-3Z"/></svg>${wifi}<svg viewBox="0 0 28 24" style="width:22px"><rect x="1" y="6" width="22" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="9" width="16" height="6" rx="1"/><rect x="24" y="10" width="2" height="4" rx="1"/></svg></span></div>`;
  }
  function topbar(title, { back: b, close, right = "" } = {}) {
    return `<header class="topbar">${b ? `<button class="iconbtn" data-act="back" data-to="${b}" aria-label="${esc(t("back"))}">${ic("arrow_back", "flip-rtl")}</button>` : `<span style="width:8px"></span>`}
      <h1 class="title">${esc(title)}</h1>${right}${close ? `<button class="iconbtn" data-act="${close}" aria-label="${esc(t("close"))}">${ic("close")}</button>` : ""}</header>`;
  }
  function tabbar(active) {
    const tab = (id, to, icn, label) => `<button class="tab" data-act="nav" data-to="${to}" ${active === id ? 'aria-current="page"' : ""}><span class="pill">${ic(active === id ? icn + "-fill" : icn)}</span>${esc(label)}</button>`;
    return `<nav class="tabbar" aria-label="Main">${tab("home", "home", "home", t("tabHome"))}
      <button class="tab tab-report" data-act="startReport" aria-label="${esc(t("tabReport"))}"><span class="fab">${ic("photo_camera-fill", "ic-lg")}</span>${esc(t("tabReport"))}</button>
      ${tab("my", "my", "assignment", t("tabMy"))}${tab("profile", "profile", "account_circle", t("tabProfile"))}</nav>`;
  }
  function steps(n) {
    const lab = [t("stepPhoto"), t("stepCat"), t("stepSent")];
    return `<ol class="steps" aria-label="Step ${n} of 3">${lab.map((l, i) => {
      const cls = i + 1 < n ? "done" : i + 1 === n ? "now" : "";
      return (i ? `<span class="step-line ${i + 1 <= n ? "done" : ""}"></span>` : "") + `<li class="step ${cls}" ${i + 1 === n ? 'aria-current="step"' : ""}><span class="n">${i + 1 < n ? ic("check", "ic-xs") : i + 1}</span>${esc(l)}</li>`;
    }).join("")}</ol>`;
  }
  const offlineBanner = () => (isOffline() ? `<div class="banner banner-offline" role="status">${ic("wifi_off", "ic-sm")}<span>${esc(t("offlineBanner"))}</span></div>` : "");

  /* ---------------- overlays & toasts ---------------- */
  let overlayOnClose = null;
  function overlay(html, center) {
    closeOverlay(true);
    const el = document.createElement("div"); el.className = "scrim" + (center ? " center" : ""); el.id = "overlay"; el.innerHTML = html;
    el.addEventListener("click", (e) => { if (e.target === el) closeOverlay(); });
    app().appendChild(el);
    const f = el.querySelector("button, input"); if (f) setTimeout(() => f.focus({ preventScroll: true }), 30);
  }
  function closeOverlay(silent) { const o = document.getElementById("overlay"); if (o) o.remove(); if (!silent && overlayOnClose) { const f = overlayOnClose; overlayOnClose = null; f(); } }
  function sheet(title, body) { overlay(`<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div><h2 class="h2" style="margin-bottom:8px">${esc(title)}</h2>${body}</div>`); }
  function dialog({ icon, tone = "neutral", title, body, actions }) {
    overlay(`<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t"><div class="dlg-ic art-${tone}">${ic(icon)}</div><h2 id="dlg-t">${esc(title)}</h2><p>${esc(body)}</p><div class="actions">${actions}</div></div>`, true);
  }
  let toastTimer;
  const toastActs = {};
  function toast(msg, icon = "check_circle", err = false, actLabel, act) {
    const host = document.querySelector(".toast-host"); if (!host) return;
    const id = "t" + Date.now(); if (act) toastActs[id] = act;
    host.innerHTML = `<div class="toast ${err ? "t-err" : ""}" role="status">${ic(icon, "ic-sm")}<span>${esc(msg)}</span>${actLabel ? `<button class="t-act" data-act="toastAct" data-id="${id}">${esc(actLabel)}</button>` : ""}</div>`;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { const h = document.querySelector(".toast-host"); if (h) h.innerHTML = ""; }, CAPTURE ? 60000 : 3000);
  }
  function sessionExpired(retry) {
    dialog({ icon: "lock", tone: "warn", title: t("sessionTitle"), body: t("sessionBody"), actions: `<button class="btn btn-primary" data-act="signIn">${esc(t("signInAgain"))}</button>` });
    UI.afterSignIn = retry;
  }

  /* =========================================================
     SCREENS
     ========================================================= */
  const S = {};

  /* ---- S-02 App Walkthrough ---- */
  S.welcome = () => {
    const slides = [
      { icon: "photo_camera", orbs: [["location_on", 40, 50], ["schedule", 250, 210]], ttl: "wt1Title", body: "wt1Body", safety: true },
      { icon: "arrow_circle_up", orbs: [["account_circle", 46, 200], ["account_circle", 238, 60], ["verified", 250, 200]], ttl: "wt2Title", body: "wt2Body" },
      { icon: "check_circle", orbs: [["notifications", 44, 60], ["construction", 244, 196]], ttl: "wt3Title", body: "wt3Body" },
    ];
    const s = slides[UI.wtIdx], last = UI.wtIdx === 2;
    return `<div class="screen">
      <div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:8px 16px"><span class="caption">${esc(t("wtLangLabel"))}</span>
        <div class="lang-seg" role="group" aria-label="${esc(t("language"))}"><button data-act="setLang" data-lang="en" aria-pressed="${P.lang === "en"}">English</button><button class="ur" data-act="setLang" data-lang="ur" aria-pressed="${P.lang === "ur"}" lang="ur">اردو</button></div></div>
      <div class="scroll" id="wt-swipe">
        <div class="wt-art" aria-hidden="true"><div class="big">${ic(s.icon)}</div>${s.orbs.map(([n, x, y]) => `<span class="orb" style="left:${x}px;top:${y}px;width:52px;height:52px;color:var(--primary)">${ic(n)}</span>`).join("")}</div>
        <div class="dots" aria-label="${UI.wtIdx + 1} / 3">${[0, 1, 2].map((i) => `<i class="${i === UI.wtIdx ? "on" : ""}"></i>`).join("")}</div>
        <div class="pad center-text" style="padding-top:0"><h1 class="h1" style="margin-bottom:8px">${esc(t(s.ttl))}</h1><p class="body muted">${esc(t(s.body))}</p>
        ${s.safety ? `<div class="note-card" style="margin-top:16px;background:var(--warning-tint);color:var(--warning);text-align:start">${ic("warning", "ic-sm")}<span>${esc(t("wtSafety"))}</span></div>` : ""}</div>
      </div>
      <div class="actionbar" style="border:0;background:var(--bg)"><button class="btn btn-primary" data-act="wtNext">${esc(last ? t("getStarted") : t("next"))}${last ? "" : ic("chevron_right", "ic-sm flip-rtl")}</button>
        <button class="btn btn-text" style="align-self:center" data-act="wtSkip">${esc(t("skip"))}</button></div></div>`;
  };

  /* ---- S-05 Home / City Feed ---- */
  function feedList() {
    if (DEMO.empty) return [];
    const f = P.filters, q = f.q.trim().toLowerCase();
    let list = P.reports.filter((r) => !r.retracted).filter((r) =>
      (!f.cats.length || f.cats.includes(r.cat)) && (!f.statuses.length || f.statuses.includes(r.status)) && (!f.area || r.area === f.area) &&
      (!q || [r.title.en, r.title.ur, placeName(r), t("cat_" + r.cat)].join(" ").toLowerCase().includes(q)));
    const sorters = { nearest: (a, b) => distUnits(a) - distUnits(b), newest: (a, b) => a.ago - b.ago, upvoted: (a, b) => b.upvotes - a.upvotes };
    return list.sort(sorters[P.sort] || sorters.nearest);
  }
  const filterCount = () => { const f = P.filters; return f.cats.length + f.statuses.length + (f.area ? 1 : 0) + (f.q.trim() ? 1 : 0); };
  function upvBtn(r) {
    if (r.mine) return `<div class="upv readonly" aria-label="${esc(t("upvotesN", r.upvotes))}"><b>${r.upvotes}</b><span>${esc(P.lang === "ur" ? "اپ ووٹ" : "upvotes")}</span></div>`;
    const used = P.myUpvotes.includes(r.id);
    return `<button class="upv ${used ? "used" : ""}" data-act="upv" data-id="${r.id}" aria-pressed="${used}" aria-label="${esc((used ? t("upvoted") : t("upvote")) + ", " + t("upvotesN", r.upvotes))}" ${r.status === "resolved" ? "disabled style='opacity:.5'" : ""}>${ic(used ? "arrow_circle_up-fill" : "arrow_circle_up", "ic-sm")}<b>${r.upvotes}</b><span>${esc(used ? t("upvoted").split(" ")[0] : t("upvote"))}</span></button>`;
  }
  function card(r, opts = {}) {
    return `<div class="card" role="link" tabindex="0" data-act="${opts.act || "open"}" data-id="${r.id}">
      <img class="thumb" src="${photoSrc(r.photo)}" alt="">
      <div class="info"><div>${statusChip(r.status)}${r.disputed ? ` <span class="chip st-escalated">${ic("report")}!</span>` : ""}</div><div class="ttl">${esc(L(r.title))}</div>
      <div class="meta">${ic("location_on")}<span style="overflow:hidden;text-overflow:ellipsis">${esc(fmtDist(distUnits(r)))} · ${esc(fmtAgo(r.ago))}</span></div></div>
      ${opts.noUpv ? "" : upvBtn(r)}</div>`;
  }
  function skeletonCards(n = 4) { return Array.from({ length: n }, () => `<div class="card" aria-hidden="true"><div class="thumb skel"></div><div class="info"><div class="skel" style="width:80px;height:22px;border-radius:999px"></div><div class="skel" style="height:14px;width:90%"></div><div class="skel" style="height:14px;width:60%"></div></div><div class="skel" style="width:56px;height:64px;border-radius:12px"></div></div>`).join(""); }
  function homeHeader(mode) {
    const n = feedList().length, fc = filterCount();
    return `<div class="home-header"><div class="row"><div><div class="cityname">${ic("location_city")}<h1 class="h1">${esc(t("city"))}</h1></div>
      <div class="caption">${esc(t("openNear", DEMO.empty ? 0 : P.reports.filter((r) => !r.retracted).length))}</div></div>
      <button class="search-pill" data-act="nav" data-to="search">${ic("search", "ic-sm")}${esc(t("searchFilter"))}${fc ? `<span class="dot" aria-label="${esc(t("filtersOn", fc))}"></span>` : ""}</button></div>
      <div class="segmented" role="tablist"><button role="tab" data-act="nav" data-to="home" aria-selected="${mode === "list"}">${ic("view_list", "ic-sm")}${esc(t("list"))}</button><button role="tab" data-act="nav" data-to="map" aria-selected="${mode === "map"}">${ic("map", "ic-sm")}${esc(t("map"))}</button></div></div>`;
  }
  S.home = () => {
    const fc = filterCount(), list = feedList();
    let body;
    if (!UI.feedReady) body = `<div class="feed" aria-busy="true">${skeletonCards()}</div>`;
    else if (DEMO.servererr) body = `<div class="state-block" role="alert"><div class="art art-error">${ic("cloud_off")}</div><h2>${esc(t("feedErrTitle"))}</h2><p>${esc(t("feedErrBody"))}</p><button class="btn btn-primary" data-act="retryFeed">${ic("refresh", "ic-sm")}${esc(t("retry"))}</button></div>`;
    else if (DEMO.empty) body = `<div class="state-block"><div class="art art-neutral">${ic("location_city")}</div><h2>${esc(t("emptyFeedTitle"))}</h2><p>${esc(t("emptyFeedBody"))}</p><button class="btn btn-primary" data-act="startReport">${ic("photo_camera", "ic-sm")}${esc(t("reportIssue"))}</button></div>`;
    else if (!list.length) body = `<div class="state-block"><div class="art art-neutral">${ic("search")}</div><h2>${esc(t("noMatchTitle"))}</h2><p>${esc(t("noMatchBody"))}</p><button class="btn btn-primary" data-act="clearFilters">${esc(t("clearFilters"))}</button><button class="btn btn-text" data-act="nav" data-to="map">${esc(t("switchToMap"))}</button></div>`;
    else body = `<div class="feed">${list.map((r) => card(r)).join("")}</div>`;
    const sortLbl = { nearest: t("sortNearest"), newest: t("sortNewest"), upvoted: t("sortUpvoted") }[P.sort];
    return `<div class="screen">${homeHeader("list")}${offlineBanner()}
      ${P.draft ? `<div class="banner banner-info">${ic("notes", "ic-sm")}<span>${esc(t("draftResume"))}</span><button class="b-act" data-act="resumeDraft">${esc(t("resume"))}</button></div>` : ""}
      ${UI.feedReady && !DEMO.servererr && !DEMO.empty ? `<div style="display:flex;align-items:center;gap:8px;padding:10px 16px 0;flex:none"><span class="caption">${ic("sort", "ic-xs")} ${esc(sortLbl)} · ${list.length}</span>${fc ? `<button class="chip st-inprogress" style="margin-inline-start:auto;height:32px" data-act="clearFilters">${ic("filter_list")}${esc(t("filtersOn", fc))} · ${esc(t("clear"))} ${ic("close")}</button>` : ""}</div>` : ""}
      <div class="scroll">${body}</div></div>${tabbar("home")}`;
  };
  function mountHome() {
    if (!UI.feedReady) setTimeout(() => { UI.feedReady = true; if (parse().name === "home") render(); }, DEMO.slow ? 2500 : 650);
  }

  /* ---- shared map drawing ---- */
  function mapSVG(size) {
    const sc = size / 1000, P2 = (pts) => pts.map(([x, y]) => `${x * sc},${y * sc}`).join(" ");
    let s = `<svg class="map" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><rect width="${size}" height="${size}" fill="#E8EDF1"/>`;
    for (let x = 0; x < 1000; x += 70) for (let y = 0; y < 1000; y += 60) { if ((x * 7 + y * 3) % 5 === 0) continue; s += `<rect x="${(x + 8) * sc}" y="${(y + 8) * sc}" width="${54 * sc}" height="${44 * sc}" rx="${6 * sc}" fill="#DCE3E9"/>`; }
    [[180, 520, 120, 90], [520, 160, 90, 60], [430, 400, 80, 70], [760, 620, 110, 80]].forEach(([x, y, w, h]) => { s += `<rect x="${x * sc}" y="${y * sc}" width="${w * sc}" height="${h * sc}" rx="${14 * sc}" fill="#CFE6CB"/>`; });
    const canal = road("canal");
    s += `<polyline points="${P2(canal.pts.map(([x, y]) => [x, y + 26]))}" fill="none" stroke="#B9DAF0" stroke-width="${22 * sc}" stroke-linecap="round"/>`;
    D.roads.forEach((r) => { s += `<polyline points="${P2(r.pts)}" fill="none" stroke="#C3CCD5" stroke-width="${(r.w + 6) * sc}" stroke-linecap="round" stroke-linejoin="round"/>`; });
    D.roads.forEach((r) => { s += `<polyline id="rd-${r.id}-${size}" points="${P2(r.pts)}" fill="none" stroke="#FFFFFF" stroke-width="${r.w * sc}" stroke-linecap="round" stroke-linejoin="round"/>`; });
    s += `<circle cx="${822 * sc}" cy="${404 * sc}" r="${30 * sc}" fill="#FFFFFF" stroke="#C3CCD5" stroke-width="${3 * sc}"/><circle cx="${822 * sc}" cy="${404 * sc}" r="${14 * sc}" fill="#CFE6CB"/>`;
    const fs = Math.max(9, 15 * sc * 1.4);
    D.roads.forEach((r) => { const [a, b] = [r.pts[1], r.pts[2]]; const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; const fl = ang > 90 || ang < -90 ? ang + 180 : ang; const mx = (a[0] + b[0]) / 2 * sc, my = (a[1] + b[1]) / 2 * sc;
      s += `<text x="${mx}" y="${my}" transform="rotate(${fl} ${mx} ${my})" font-size="${fs}" font-family="Inter, sans-serif" font-weight="600" fill="#5A6573" text-anchor="middle" dominant-baseline="central" ${P.lang === "ur" ? 'style="font-family:Noto Nastaliq Urdu"' : ""}>${esc(r[P.lang])}</text>`; });
    D.areas.forEach((a) => { s += `<text x="${a.x * sc}" y="${a.y * sc}" font-size="${fs * 0.95}" font-family="Inter, sans-serif" font-weight="700" fill="#7B8693" text-anchor="middle" letter-spacing="0.5" ${P.lang === "ur" ? 'style="font-family:Noto Nastaliq Urdu"' : ""}>${esc(P.lang === "ur" ? a.ur : a.en.toUpperCase())}</text>`; });
    return s + "</svg>";
  }

  /* ---- S-06 Map View ---- */
  const MAP_SIZE = 760;
  S.map = () => {
    const sc = MAP_SIZE / 1000, list = feedList();
    const sel = byId(UI.mapSel);
    const pins = (UI.feedReady ? list : []).map((r) => `<button class="pin pin-${r.status} ${sel && sel.id === r.id ? "sel" : ""}" style="left:${r.x * sc}px;top:${r.y * sc}px" data-act="pin" data-id="${r.id}" aria-label="${esc(L(r.title) + ", " + t("st_" + r.status))}"><span class="head">${ic(catIcon(r.cat))}</span></button>`).join("");
    const me = DEMO.gpsfail ? "" : `<span class="me-dot" style="left:${D.me.x * sc}px;top:${D.me.y * sc}px" aria-label="You are here"></span>`;
    const legend = D.statuses.map((s) => `<span><i style="background:${{ reported: "#4B5663", validated: "#0E7C6B", escalated: "#A86400", inprogress: "#0D5690", resolved: "#1E7B34" }[s]}"></i>${esc(t("st_" + s))}</span>`).join("");
    return `<div class="screen">${homeHeader("map")}${offlineBanner()}
      ${DEMO.gpsfail ? `<div class="banner" style="background:var(--warning-tint);color:var(--warning)">${ic("location_on", "ic-sm")}<span><b>${esc(t("locUnavailTitle"))}.</b> ${esc(t("locUnavailBody"))}</span></div>` : ""}
      <div class="mapwrap" id="mapwrap" style="flex:1"><div id="maplayer" style="position:absolute;left:0;top:0;width:${MAP_SIZE}px;height:${MAP_SIZE}px">${mapSVG(MAP_SIZE)}${me}${pins}</div>
        <div class="legend" aria-hidden="true">${legend}</div>
        <div class="map-zoom" style="bottom:${(sel ? 150 : 16) + 60}px"><button data-act="zoomIn" aria-label="Zoom in">${ic("add")}</button><button data-act="zoomOut" aria-label="Zoom out"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="2" rx="1"/></svg></button></div>
        <button class="map-fab" style="bottom:${sel ? 150 : 16}px" data-act="recentre" aria-label="${esc(t("recentre"))}">${ic("my_location")}</button>
        ${UI.feedReady && sel && !DEMO.empty ? `<div style="position:absolute;left:12px;right:12px;bottom:12px">${card(sel)}</div>` : ""}
        ${!UI.feedReady ? `<div class="map-overlay" role="status" aria-busy="true"><span class="spinner"></span>${esc(t("mapLoading"))}</div>` : ""}
        ${UI.feedReady && DEMO.empty ? `<div class="map-empty"><b>${esc(t("emptyFeedTitle"))}</b><span class="caption">${esc(t("emptyFeedBody"))}</span><button class="btn btn-primary" style="min-height:44px" data-act="startReport">${esc(t("reportIssue"))}</button></div>` : ""}
      </div></div>${tabbar("home")}`;
  };
  function mountMap() {
    if (!UI.feedReady) setTimeout(() => { UI.feedReady = true; if (parse().name === "map") render(); }, DEMO.slow ? 2500 : 650);
    const wrap = document.getElementById("mapwrap"), layer = document.getElementById("maplayer"); if (!wrap) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, sc = MAP_SIZE / 1000;
    const minZ = Math.max(W / MAP_SIZE, H / MAP_SIZE), maxZ = 2.5;
    if (!UI.mapZoom) UI.mapZoom = 1;
    if (!UI.mapPan) UI.mapPan = { x: W / 2 - D.me.x * sc * UI.mapZoom, y: H / 2.4 - D.me.y * sc * UI.mapZoom };
    const clamp = () => { const z = UI.mapZoom = Math.min(maxZ, Math.max(minZ, UI.mapZoom)); const s = MAP_SIZE * z; UI.mapPan.x = Math.min(0, Math.max(W - s, UI.mapPan.x)); UI.mapPan.y = Math.min(0, Math.max(H - s, UI.mapPan.y)); };
    const apply = () => { clamp(); layer.style.transformOrigin = "0 0"; layer.style.transform = `translate(${UI.mapPan.x}px, ${UI.mapPan.y}px) scale(${UI.mapZoom})`; layer.style.setProperty("--inv", 1 / UI.mapZoom); };
    const zoomAt = (newZ, cx, cy) => { const oldZ = UI.mapZoom; newZ = Math.min(maxZ, Math.max(minZ, newZ)); UI.mapPan.x = cx - (cx - UI.mapPan.x) * (newZ / oldZ); UI.mapPan.y = cy - (cy - UI.mapPan.y) * (newZ / oldZ); UI.mapZoom = newZ; apply(); };
    MAP_ZOOM.by = (f) => zoomAt(UI.mapZoom * f, W / 2, H / 2);
    apply();
    const pts = new Map(); let drag = null, pinch = null, moved = false;
    const local = (e) => { const r = wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    wrap.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".card, .map-fab, .map-zoom")) return;
      pts.set(e.pointerId, local(e)); moved = false;
      if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, px: UI.mapPan.x, py: UI.mapPan.y };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: UI.mapZoom }; drag = null; }
    });
    wrap.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, local(e));
      if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch.d > 0) { zoomAt(pinch.z * d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); moved = true; } return; }
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 6) moved = true; UI.mapPan.x = drag.px + dx; UI.mapPan.y = drag.py + dy; apply(); }
    });
    const end = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (pts.size === 0) drag = null; else if (pts.size === 1) { const p = [...pts.values()][0]; const r = wrap.getBoundingClientRect(); drag = { x: p.x + r.left, y: p.y + r.top, px: UI.mapPan.x, py: UI.mapPan.y }; } };
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => wrap.addEventListener(ev, end));
    wrap.addEventListener("wheel", (e) => { e.preventDefault(); const p = local(e); zoomAt(UI.mapZoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y); }, { passive: false });
    wrap.addEventListener("click", (e) => { if (e.target.closest(".map-zoom, .map-fab")) { moved = false; return; } if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }
  const MAP_ZOOM = { by: () => {} };

  /* ---- S-07 Photo Capture ---- */
  function newReportState() { return { photo: null, cat: null, pin: null, pinSet: false, note: "", noteOpen: false, sending: false, gpsLoading: false }; }
  S.camera = () => {
    const R = UI.report || (UI.report = newReportState()), C = UI.cam || (UI.cam = { mode: "init", flash: false });
    let vf, controls;
    if (DEMO.camdeny || C.mode === "denied") {
      vf = `<div class="state-block" style="color:#fff;height:100%;justify-content:center"><div class="art art-warn">${ic("photo_camera")}</div><h2>${esc(t("camDeniedTitle"))}</h2><p style="color:rgba(255,255,255,.8)">${esc(t("camDeniedBody"))}</p>
        <button class="btn btn-primary" data-act="allowCam">${esc(t("allowCamera"))}</button><button class="btn btn-text" style="color:#9CC9F5" data-act="demoPhoto">${esc(t("useDemoPhoto"))}</button></div>`;
      controls = `<div class="cam-controls"></div>`;
    } else if (R.photo) {
      const pl = R.pin ? placeName(Object.assign({}, geocode(R.pin.x, R.pin.y))) : t("gpsErr");
      vf = `<img src="${photoSrc(R.photo)}" alt="${esc(t("photo"))}"><span class="loc-chip">${ic(R.pin ? "location_on-fill" : "warning")}${esc(R.pin ? t("locCaptured", pl) : t("locUnavailTitle"))}</span>`;
      controls = `<div class="preview-actions"><button class="btn btn-secondary" data-act="retake">${ic("refresh", "ic-sm")}${esc(t("retake"))}</button><button class="btn btn-primary" data-act="usePhoto">${ic("check", "ic-sm")}${esc(t("usePhoto"))}</button></div>`;
    } else {
      vf = (C.mode === "live" ? `<video id="cam-video" autoplay playsinline muted></video>` : C.mode === "init" ? `<div class="state-block" style="height:100%;justify-content:center;color:#fff"><div class="spinner"></div><p style="color:#fff">${esc(t("cameraStarting"))}</p></div>` : `<img src="assets/photos/pothole.svg" alt="">`) +
        `<div class="vf-grid"></div><span class="safety">${ic("warning")}${esc(t("safetyPill"))}</span>`;
      controls = `<div class="cam-controls"><div><button class="cam-side" data-act="flash" aria-pressed="${C.flash}" aria-label="${esc(t("flash"))}">${ic(C.flash ? "flash_on" : "flash_off")}</button><div class="cam-label">${esc(t("flash"))}</div></div>
        <button class="shutter" data-act="shutter" aria-label="${esc(t("shutter"))}"></button>
        <div><button class="cam-side" data-act="flip" aria-label="${esc(t("flip"))}">${ic("cameraswitch")}</button><div class="cam-label">${esc(t("flip"))}</div></div></div>`;
    }
    return `<div class="screen camera dark-ui">${topbar(t("report"), { back: "home", close: "closeReport" })}${steps(1)}<div class="viewfinder">${vf}</div>${controls}</div>`;
  };
  let stream = null;
  function stopCam() { if (stream) { stream.getTracks().forEach((tr) => tr.stop()); stream = null; } }
  async function mountCamera() {
    const C = UI.cam;
    if (UI.report.photo || DEMO.camdeny) return;
    if (C.mode === "init") {
      const coarse = window.matchMedia && matchMedia("(pointer: coarse)").matches;
      if (!coarse || !navigator.mediaDevices || CAPTURE) { C.mode = "demo"; return render(); }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: C.facing || "environment" }, audio: false }); C.mode = "live"; render(); }
      catch (e) { C.mode = "denied"; render(); }
      return;
    }
    if (C.mode === "live") { const v = document.getElementById("cam-video"); if (v && stream) v.srcObject = stream; else if (!stream) { C.mode = "init"; render(); } }
  }
  function capturePhoto() {
    const R = UI.report, C = UI.cam;
    R.pin = DEMO.gpsfail ? null : { x: D.me.x, y: D.me.y }; R.pinSet = !!R.pin; // GPS + time captured at shutter press
    R.time = Date.now();
    if (C.mode === "live") {
      const v = document.getElementById("cam-video");
      try { const cv = document.createElement("canvas"); const w = 640, h = Math.round(640 * (v.videoHeight || 480) / (v.videoWidth || 640)); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(v, 0, 0, w, h); R.photo = cv.toDataURL("image/jpeg", 0.6); }
      catch (e) { R.photo = "pothole"; }
      stopCam();
    } else R.photo = "pothole";
    render();
  }

  /* ---- S-08 Report (Category Selection & Map Pin) ---- */
  const MINI = 1000; // mini-map px per 1000 units
  S.details = () => {
    const R = UI.report;
    if (!R || !R.photo) { setTimeout(() => location.replace("#/camera")); return `<div class="screen"></div>`; }
    const dup = R.cat === "road" && R.pin && !UI.dupDismissed ? P.reports.find((r) => r.cat === "road" && !r.mine && !r.retracted && Math.hypot(r.x - R.pin.x, r.y - R.pin.y) < 40) : null;
    const g = R.pin ? geocode(R.pin.x, R.pin.y) : null;
    const place = g ? placeName(g) : "";
    const ready = R.cat && R.pinSet;
    const hint = !R.cat ? t("chooseCat") : !R.pinSet ? t("setPin") : "";
    const tiles = D.categories.map((c) => `<button class="cat-tile" role="radio" aria-checked="${R.cat === c.id}" data-act="cat" data-id="${c.id}"><span class="cbox">${ic(c.icon)}</span>${esc(t("cat_" + c.id))}${R.cat === c.id ? `<span class="tick">${ic("check_circle-fill", "ic-sm")}</span>` : ""}</button>`).join("");
    const locBlock = R.gpsLoading
      ? `<div class="mapwrap skel" style="height:168px;border-radius:12px;display:grid;place-items:center"><span class="caption" style="display:flex;gap:8px;align-items:center"><span class="spinner" style="width:20px;height:20px"></span>${esc(t("findingLoc"))}</span></div>`
      : `<div class="mapwrap" id="minimap" style="height:168px;border-radius:12px;border:1px solid var(--border)"><div id="minilayer" style="position:absolute;left:0;top:0;width:${MINI}px;height:${MINI}px">${mapSVG(MINI)}</div>
         <span class="drag-pin" id="dragpin" role="slider" tabindex="0" aria-label="${esc(t("dragHint"))}" aria-valuetext="${esc(place || t("gpsErr"))}">${ic("location_on-fill")}</span></div>
         <div style="display:flex;gap:6px;align-items:flex-start;margin-top:8px">${ic(R.pinSet ? "location_on" : "error", "ic-sm")}<div><div style="font-weight:600" id="placeName">${esc(R.pinSet ? place : t("gpsErr"))}</div><div class="caption">${R.pinSet ? esc(t("gpsAcc")) + " · " : ""}${esc(t("dragHint"))}</div></div></div>`;
    return `<div class="screen">${topbar(t("report"), { back: "camera", close: "closeReport" })}<div style="background:var(--surface);flex:none">${steps(2)}</div>${offlineBanner()}
      <div class="scroll" id="details-scroll"><div class="pad" style="padding-top:12px">
        <div style="display:flex;align-items:center;gap:12px"><img src="${photoSrc(R.photo)}" alt="${esc(t("photo"))}" style="width:72px;height:72px;border-radius:10px;object-fit:cover"><div style="flex:1"><div style="font-weight:600">${esc(t("photo"))}</div><div class="caption">${esc(fmtDate(0))}</div></div><button class="btn btn-text" data-act="retake">${esc(t("retake"))}</button></div>
        <h2 class="section-label" id="cat-lbl">${esc(t("category"))}</h2><div class="cat-grid" role="radiogroup" aria-labelledby="cat-lbl">${tiles}</div>
        ${dup ? `<div class="note-card" style="margin-top:12px;background:var(--warning-tint);color:var(--warning);flex-direction:column" role="status"><div style="display:flex;gap:8px">${ic("info", "ic-sm")}<div><b>${esc(t("dupTitle"))}</b><div>${esc(t("dupBody", dup.id, fmtDist(Math.hypot(dup.x - R.pin.x, dup.y - R.pin.y))))}</div></div></div>
          <div class="btn-row"><button class="btn btn-secondary" style="min-height:44px;font-size:14px" data-act="dupUpvote" data-id="${dup.id}">${esc(t("dupUpvote"))}</button><button class="btn btn-text" style="min-height:44px;font-size:14px;color:var(--warning)" data-act="dupDismiss">${esc(t("dupDismiss"))}</button></div></div>` : ""}
        <h2 class="section-label">${esc(t("location"))}</h2>${locBlock}
        ${R.noteOpen ? `<div class="field" style="margin-top:20px"><label for="note">${esc(t("addNote"))}</label><div class="input ${R.note.length >= 200 ? "err" : ""}"><textarea id="note" maxlength="200" placeholder="${esc(t("notePh"))}">${esc(R.note)}</textarea></div>
          <div class="field-msg ${R.note.length >= 200 ? "err" : ""}" id="noteMsg" style="justify-content:space-between"><span>${R.note.length >= 200 ? esc(t("noteTooLong")) : ""}</span><span id="noteCount">${esc(t("noteCount", R.note.length))}</span></div></div>`
          : `<button class="row" style="margin-top:20px;border:1.5px solid var(--border-strong);border-radius:12px;background:var(--surface)" data-act="openNote">${ic("add")}<span>${esc(t("addNote"))}</span>${ic("chevron_right", "chev flip-rtl")}</button>`}
      </div></div>
      <div class="actionbar"><button class="btn btn-primary" data-act="submit" ${!ready || R.sending ? 'aria-disabled="true"' : ""} ${R.sending ? "disabled" : ""}>${R.sending ? `<span class="spinner"></span>${esc(t("sending"))}` : esc(t("submit"))}</button>
        ${hint ? `<div class="hint" id="submitHint">${ic("info")}${esc(hint)}</div>` : ""}</div></div>`;
  };
  function mountDetails() {
    const R = UI.report; if (!R) return;
    if (UI.detailsScroll) { const s = document.getElementById("details-scroll"); if (s) s.scrollTop = UI.detailsScroll; UI.detailsScroll = 0; }
    const wrap = document.getElementById("minimap"), layer = document.getElementById("minilayer"), pin = document.getElementById("dragpin");
    const note = document.getElementById("note");
    if (note) note.addEventListener("input", () => { R.note = note.value; const n = document.getElementById("noteCount"); if (n) n.textContent = t("noteCount", R.note.length); note.parentElement.classList.toggle("err", R.note.length >= 200); });
    if (!wrap) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, sc = MINI / 1000;
    const base = R.mapCenter || (R.mapCenter = R.pin ? { x: R.pin.x, y: R.pin.y } : { x: D.me.x + 20, y: D.me.y + 10 });
    const ox = W / 2 - base.x * sc, oy = H / 2 - base.y * sc;
    layer.style.transform = `translate(${ox}px, ${oy}px)`;
    const pos = R.pin || base; const place = (p) => { pin.style.left = (p.x * sc + ox) + "px"; pin.style.top = (p.y * sc + oy) + "px"; };
    place(pos);
    let drag = null;
    pin.addEventListener("pointerdown", (e) => { drag = true; pin.setPointerCapture(e.pointerId); e.preventDefault(); });
    pin.addEventListener("pointermove", (e) => {
      if (!drag) return; const rect = wrap.getBoundingClientRect();
      const px = Math.min(W - 8, Math.max(8, e.clientX - rect.left)), py = Math.min(H - 4, Math.max(30, e.clientY - rect.top + 26));
      R.pin = { x: (px - ox) / sc, y: (py - oy) / sc }; place(R.pin);
      const el = document.getElementById("placeName"); if (el) el.textContent = placeName(geocode(R.pin.x, R.pin.y));
    });
    pin.addEventListener("pointerup", () => { if (!drag) return; drag = false; const was = R.pinSet; R.pinSet = true; UI.dupDismissed = false; UI.detailsScroll = document.getElementById("details-scroll").scrollTop; if (!was || R.cat === "road") render(); });
    pin.addEventListener("keydown", (e) => { const k = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]; if (!k) return; e.preventDefault(); R.pin = { x: (R.pin || base).x + k[0], y: (R.pin || base).y + k[1] }; R.pinSet = true; place(R.pin); const el = document.getElementById("placeName"); if (el) el.textContent = placeName(geocode(R.pin.x, R.pin.y)); });
  }
  const CAT_TITLE = {
    road: { en: "Road damage", ur: "سڑک کی خرابی" }, light: { en: "Streetlight not working", ur: "اسٹریٹ لائٹ خراب" }, water: { en: "Water or sewer problem", ur: "پانی یا سیوریج کا مسئلہ" },
    waste: { en: "Rubbish not collected", ur: "کچرا نہیں اٹھایا گیا" }, bus: { en: "Bus stop damaged", ur: "بس اسٹاپ خراب" }, other: { en: "Problem reported", ur: "رپورٹ شدہ مسئلہ" },
  };
  function submitReport() {
    const R = UI.report;
    if (!R.cat || !R.pinSet) { const h = document.getElementById("submitHint"); if (h) { h.classList.add("err"); h.animate && h.animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }], 240); } return; }
    if (DEMO.session) return sessionExpired(submitReport);
    R.sending = true; render();
    setTimeout(() => {
      R.sending = false;
      const g = geocode(R.pin.x, R.pin.y);
      const rp = { cat: R.cat, photo: R.photo, x: R.pin.x, y: R.pin.y, area: g.area, road: g.road, status: "reported", upvotes: 0, ago: 0, mine: true,
        title: { en: `${CAT_TITLE[R.cat].en} — ${road(g.road) ? road(g.road).en : area(g.area).en}`, ur: `${CAT_TITLE[R.cat].ur} — ${road(g.road) ? road(g.road).ur : area(g.area).ur}` },
        desc: { en: R.note, ur: R.note }, history: [["reported", 0, Date.now()]] };
      if (DEMO.servererr) { P.draft = { ...R }; save(); UI.report = null; return go("sent/failed"); }
      if (isOffline()) { rp.queued = true; rp.id = "Q" + Date.now(); P.queued.push(rp); save(); UI.report = null; return go("sent/queued"); }
      rp.id = P.nextId++; P.reports.unshift(rp); P.draft = null; save(); UI.report = null; UI.cam = null; UI.dupDismissed = false;
      go("sent/" + rp.id);
    }, DEMO.slow ? 2600 : 1100);
  }
  function flushQueue() {
    if (!P.queued.length || isOffline()) return;
    const sent = P.queued.splice(0); sent.forEach((rp) => { rp.queued = false; rp.id = P.nextId++; P.reports.unshift(rp); });
    save(); render(); toast(P.lang === "ur" ? `رپورٹ #${sent[sent.length - 1].id} بھیج دی گئی` : `Report #${sent[sent.length - 1].id} sent`, "check_circle");
  }

  /* ---- S-09 Submission Confirmation ---- */
  S.sent = (arg) => {
    let art, title, body, ref = "", primary, secondary;
    if (arg === "queued") {
      art = `<div class="art art-warn">${ic("sync")}</div>`; title = t("queuedTitle"); body = t("queuedBody");
      primary = `<button class="btn btn-primary" data-act="nav" data-to="my">${esc(t("myReports"))}</button>`;
    } else if (arg === "failed") {
      art = `<div class="art art-error">${ic("error")}</div>`; title = t("sendFailTitle"); body = t("sendFailBody");
      primary = `<button class="btn btn-primary" data-act="resumeDraft">${ic("refresh", "ic-sm")}${esc(t("retry"))}</button>`;
    } else {
      const r = byId(arg); if (!r) { setTimeout(() => location.replace("#/home")); return `<div class="screen"></div>`; }
      art = `<div class="art art-success">${ic("check_circle-fill")}</div>`; title = t("reportSent"); body = t("sentBody");
      ref = `<div class="ref-card" style="margin-top:16px;text-align:start"><div><div class="caption">${esc(t("refLabel"))}</div><div class="num">#${r.id}</div></div><button class="copybtn" data-act="copy" data-ref="${r.id}">${ic("content_copy", "ic-sm")}${esc(t("copy"))}</button></div>
        <ul class="next-steps" style="margin-top:12px"><li style="font-weight:700">${esc(t("whatNext"))}</li><li>${ic("verified")}${esc(t("next1"))}</li><li>${ic("trending_up")}${esc(t("next2"))}</li><li>${ic("notifications")}${esc(t("next3"))}</li></ul>`;
      primary = `<button class="btn btn-primary" data-act="nav" data-to="timeline/${r.id}">${esc(t("trackReport"))}</button>`;
    }
    secondary = `<button class="btn btn-text" style="align-self:center" data-act="nav" data-to="home">${esc(t("backToFeed"))}</button>`;
    return `<div class="screen">${topbar("", { close: "toHome" })}<div style="background:var(--surface);flex:none">${steps(arg === "failed" ? 2 : 3)}</div>
      <div class="scroll"><div class="state-block" style="padding:24px 20px 8px">${art}<h1 class="h1">${esc(title)}</h1><p style="margin-bottom:0">${esc(body)}</p><div style="width:100%">${ref}</div></div></div>
      <div class="actionbar" style="border:0;background:var(--bg)">${primary}${secondary}</div></div>`;
  };

  /* ---- S-10 Issue Detail & Upvote ---- */
  S.issue = (id) => {
    const r = byId(id);
    const tb = topbar(t("issueDetail"), { back: "home" });
    if (!r || DEMO.servererr) return `<div class="screen">${tb}<div class="state-block" role="alert" style="margin:auto"><div class="art art-error">${ic("cloud_off")}</div><h2>${esc(t("issueErrTitle"))}</h2><p>${esc(t("issueErrBody"))}</p><button class="btn btn-primary" data-act="retryIssue">${ic("refresh", "ic-sm")}${esc(t("retry"))}</button></div></div>`;
    if (!UI.issueReady[id]) return `<div class="screen">${tb}<div class="scroll" aria-busy="true"><div class="skel" style="height:210px;border-radius:0"></div><div class="pad stack"><div class="skel" style="width:160px;height:28px;border-radius:999px"></div><div class="skel" style="height:22px;width:85%"></div><div class="skel" style="height:14px;width:60%"></div><div class="skel" style="height:14px;width:95%"></div><div class="skel" style="height:14px;width:80%"></div></div></div>
      <div class="actionbar"><button class="btn" disabled>${esc(t("upvote"))}</button><div class="hint">${esc(t("upvoteCaption"))}</div></div></div>`;
    const used = P.myUpvotes.includes(r.id), need = Math.max(0, D.threshold - r.upvotes);
    const pre = r.status === "reported" || r.status === "validated";
    let btn, hint;
    if (r.mine) { btn = `<button class="btn" disabled>${ic("arrow_circle_up", "ic-sm")}${esc(t("upvote"))} (${r.upvotes})</button>`; hint = `<div class="hint">${ic("info")}${esc(t("ownReportNote"))}</div>`; }
    else if (r.status === "resolved") { btn = `<button class="btn" disabled>${ic("check_circle", "ic-sm")}${esc(t("st_resolved"))} (${r.upvotes})</button>`; hint = `<div class="hint">${esc(t("stDesc_resolved"))}</div>`; }
    else if (isOffline()) { btn = `<button class="btn" disabled>${ic("wifi_off", "ic-sm")}${esc(t("upvote"))} (${r.upvotes})</button>`; hint = `<div class="hint">${esc(t("offlineUpvote"))}</div>`; }
    else if (used) { btn = `<button class="btn btn-success" data-act="upvDetail" data-id="${r.id}" aria-pressed="true">${ic("check_circle-fill", "ic-sm")}${esc(t("upvoted"))} (${r.upvotes})</button>`; hint = `<div class="hint">${esc(t("withdrawHint"))}</div>`; }
    else { btn = `<button class="btn btn-primary" data-act="upvDetail" data-id="${r.id}" aria-pressed="false">${ic("arrow_circle_up", "ic-sm")}${esc(t("upvote"))} (${r.upvotes})</button>`; hint = `<div class="hint">${esc(r.upvotes === 0 ? t("beFirst") + " · " : "")}${esc(t("upvoteCaption"))}</div>`; }
    const desc = L(r.desc);
    return `<div class="screen">${tb}${offlineBanner()}<div class="scroll">
      <img src="${photoSrc(r.photo)}" alt="${esc(L(r.title))}" style="width:100%;height:210px;object-fit:cover">
      <div class="pad stack" style="gap:10px"><div style="display:flex;gap:8px;flex-wrap:wrap"><span class="chip chip-cat">${ic(catIcon(r.cat))}${esc(t("cat_" + r.cat))}</span>${statusChip(r.status)}</div>
        <h2 class="h2" style="font-size:20px;line-height:28px">${esc(L(r.title))}</h2>
        <div class="caption" style="display:grid;gap:4px"><span style="display:flex;gap:6px;align-items:center">${ic("location_on", "ic-xs")}${esc(placeName(r))} · ${esc(fmtDist(distUnits(r)))}</span><span style="display:flex;gap:6px;align-items:center">${ic("schedule", "ic-xs")}${esc(t("reportedOn", fmtAgo(r.ago)))}</span><span style="display:flex;gap:6px;align-items:center">${ic("account_circle", "ic-xs")}${esc(t("reporterAnon"))}</span></div>
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px"><div style="font-weight:700;margin-bottom:4px">${esc(t("description"))}</div><div class="${desc ? "" : "muted"}" style="font-size:15px">${esc(desc || t("noDetails"))}</div></div>
        ${r.note ? `<div class="note-card">${ic("info", "ic-sm")}<div><b>${esc(t("officialNote"))}</b><div>${esc(L(r.note))}</div></div></div>` : ""}
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px">${pre ? `<div style="display:flex;justify-content:space-between;font-weight:600;font-size:14px;margin-bottom:6px"><span>${esc(t("upvotesN", r.upvotes))}</span><span class="muted">${r.upvotes}/${D.threshold}</span></div><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${D.threshold}" aria-valuenow="${r.upvotes}"><i style="width:${Math.min(100, r.upvotes / D.threshold * 100)}%"></i></div><div class="caption" style="margin-top:6px">${esc(t("toEscalate", need))}</div>` : `<div style="display:flex;gap:8px;font-size:14px">${ic("trending_up", "ic-sm")}<span><b>${esc(t("upvotesN", r.upvotes))}</b> — ${esc(t("escalatedNote"))}</span></div>`}</div>
        <button class="btn btn-text" style="align-self:center;color:var(--text-2);font-size:14px" data-act="spam" data-id="${r.id}">${ic("report", "ic-sm")}${esc(t("reportSpam"))}</button>
      </div></div>
      <div class="actionbar">${btn}${hint}</div></div>`;
  };
  function mountIssue(id) { if (!UI.issueReady[id]) setTimeout(() => { UI.issueReady[id] = true; if (parse().name === "issue") render(); }, DEMO.slow ? 2500 : 450); }

  /* ---- S-11 My Reports ---- */
  S.my = () => {
    const mine = DEMO.empty ? [] : P.reports.filter((r) => r.mine && !r.retracted);
    const q = DEMO.empty ? [] : P.queued;
    const f = UI.myFilter;
    const list = mine.filter((r) => f === "all" || (f === "resolved" ? r.status === "resolved" : r.status !== "resolved"));
    const chips = [["all", t("all")], ["progress", t("inProgress")], ["resolved", t("resolved")]].map(([k, l]) => `<button class="filter-chip" aria-pressed="${f === k}" data-act="myFilter" data-k="${k}">${esc(l)}</button>`).join("");
    let body;
    if (!UI.myReady) body = `<div class="feed" aria-busy="true">${skeletonCards(3)}</div>`;
    else if (DEMO.servererr) body = `<div class="state-block" role="alert"><div class="art art-error">${ic("cloud_off")}</div><h2>${esc(t("myErrTitle"))}</h2><p>${esc(t("feedErrBody"))}</p><button class="btn btn-primary" data-act="retryMy">${ic("refresh", "ic-sm")}${esc(t("retry"))}</button></div>`;
    else if (!mine.length && !q.length) body = `<div class="state-block"><div class="art art-neutral">${ic("assignment")}</div><h2>${esc(t("myEmptyTitle"))}</h2><p>${esc(t("myEmptyBody"))}</p><button class="btn btn-primary" data-act="startReport">${ic("photo_camera", "ic-sm")}${esc(t("reportIssue"))}</button></div>`;
    else body = `<div class="feed">${q.map((r) => `<div class="card"><img class="thumb" src="${photoSrc(r.photo)}" alt=""><div class="info"><div><span class="chip st-escalated">${ic("sync")}${esc(P.lang === "ur" ? "بھیجنے کا انتظار" : "Waiting to send")}</span></div><div class="ttl">${esc(L(r.title))}</div><div class="meta">${ic("wifi_off")}${esc(t("queuedTitle"))}</div></div></div>`).join("")}
      ${list.length ? list.map((r) => card(r, { act: "openTimeline" })).join("") : `<p class="caption center-text" style="padding:24px">${esc(t("myFilterEmpty"))}</p>`}</div>`;
    return `<div class="screen"><div class="home-header"><h1 class="h1">${esc(t("myReports"))}</h1><div class="chip-wrap" style="margin-top:10px">${chips}</div></div>${offlineBanner()}<div class="scroll">${body}</div></div>${tabbar("my")}`;
  };

  /* ---- S-12 Report Status Timeline ---- */
  S.timeline = (id) => {
    const r = byId(id);
    if (!r) { setTimeout(() => location.replace("#/my")); return `<div class="screen"></div>`; }
    const idx = D.statuses.indexOf(r.status);
    const histFor = (st) => { const h = (r.history || []).filter((x) => x[0] === st).pop(); return h ? fmtDate(histHours(h)) : ""; };
    const items = D.statuses.map((st, i) => {
      const cls = i < idx ? "done" : i === idx ? "now" : "pending";
      return `<li class="tl-item ${cls}"><span class="tl-dot">${i <= idx ? ic(i < idx ? "check" : D.statusIcon[st]) : ""}</span><div class="tl-body"><div class="h"><span>${esc(t("st_" + st))}${i === idx ? ` <span class="chip st-${st}" style="height:22px;font-size:11px;margin-inline-start:4px">${esc(t("current"))}</span>` : ""}</span><small>${i <= idx ? esc(histFor(st)) : esc(t("pending"))}</small></div><div class="caption">${esc(t("stDesc_" + st))}</div></div></li>`;
    }).join("");
    let actions = "";
    if (r.status === "resolved" && r.awaitingConfirm) actions = `<div style="font-weight:700">${esc(t("isFixed"))}</div><div class="caption" style="margin-bottom:6px">${esc(t("isFixedBody"))}</div><button class="btn btn-primary" data-act="confirmFixed" data-id="${r.id}">${ic("check_circle", "ic-sm")}${esc(t("confirmFixed"))}</button><button class="btn btn-secondary" data-act="dispute" data-id="${r.id}">${ic("report", "ic-sm")}${esc(t("stillNotFixed"))}</button>`;
    else if (r.status === "reported") actions = `<button class="btn btn-secondary" data-act="changeCat" data-id="${r.id}">${ic("edit", "ic-sm")}${esc(t("changeCat"))}</button><button class="btn btn-text btn-danger-text" style="align-self:center" data-act="retract" data-id="${r.id}">${esc(t("retract"))}</button>`;
    else if (r.status === "validated") actions = `<button class="btn btn-secondary" data-act="changeCat" data-id="${r.id}">${ic("edit", "ic-sm")}${esc(t("changeCat"))}</button><div class="hint">${ic("notifications")}${esc(t("notifyInfo"))}</div>`;
    else actions = `<div class="hint" style="padding:6px 0">${ic("notifications")}${esc(r.status === "resolved" ? t("fixedThanks") : t("notifyInfo"))}</div>`;
    return `<div class="screen">${topbar(t("timeline"), { back: "my" })}${isOffline() ? `<div class="banner banner-offline">${ic("wifi_off", "ic-sm")}<span>${esc(t("cachedLabel", fmtDate(0.4)))}</span></div>` : ""}
      <div class="scroll"><div class="pad stack">
        <div class="ref-card" style="border-style:solid;border-color:var(--border)"><img src="${photoSrc(r.photo)}" alt="" style="width:60px;height:60px;border-radius:10px;object-fit:cover"><div style="min-width:0;flex:1"><div class="num" style="font-size:22px">#${r.id}</div><div class="caption" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(L(r.title))}</div></div><button class="copybtn" data-act="copy" data-ref="${r.id}" aria-label="${esc(t("copy"))}">${ic("content_copy", "ic-sm")}</button></div>
        ${r.disputed ? `<div class="note-card" style="background:var(--warning-tint);color:var(--warning)">${ic("report", "ic-sm")}<span>${esc(t("disputed"))}</span></div>` : ""}
        ${r.note ? `<div class="note-card">${ic("info", "ic-sm")}<div><b>${esc(t("officialNote"))}</b><div>${esc(L(r.note))}</div></div></div>` : ""}
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:16px 16px 0"><ol class="tl" style="list-style:none">${items}</ol></div>
        <div class="caption center-text">${ic("arrow_circle_up", "ic-xs")} ${esc(t("upvotesN", r.upvotes))}</div>
      </div></div><div class="actionbar">${actions}</div></div>`;
  };

  /* ---- S-14 Search & Filter ---- */
  function countWith(f) { const saved = P.filters; P.filters = f; const n = feedList().length; P.filters = saved; return n; }
  S.search = () => {
    const f = UI.fd || (UI.fd = JSON.parse(JSON.stringify(P.filters)));
    UI.fdSort = UI.fdSort || P.sort;
    const n = countWith(f);
    const catChips = D.categories.map((c) => `<button class="filter-chip" aria-pressed="${f.cats.includes(c.id)}" data-act="fCat" data-id="${c.id}">${ic(c.icon, "ic-sm")}${esc(t("cat_" + c.id))}</button>`).join("");
    const stChips = D.statuses.map((s) => `<button class="filter-chip" aria-pressed="${f.statuses.includes(s)}" data-act="fSt" data-id="${s}">${esc(t("st_" + s))}</button>`).join("");
    const sortChips = [["nearest", t("sortNearest")], ["newest", t("sortNewest")], ["upvoted", t("sortUpvoted")]].map(([k, l]) => `<button class="filter-chip" role="radio" aria-pressed="${UI.fdSort === k}" data-act="fSort" data-k="${k}">${esc(l)}</button>`).join("");
    const ar = f.area && area(f.area);
    return `<div class="screen">${topbar(t("searchFilter"), { back: "home" })}<div class="scroll"><div class="pad">
      <div class="input">${ic("search", "ic-sm")}<input id="fq" type="search" placeholder="${esc(t("searchPh"))}" value="${esc(f.q)}" aria-label="${esc(t("searchPh"))}">${f.q ? `<button class="iconbtn" style="width:40px;height:40px" data-act="fClearQ" aria-label="${esc(t("searchClear"))}">${ic("close", "ic-sm")}</button>` : ""}</div>
      <h2 class="section-label">${esc(t("category"))}</h2><div class="chip-wrap">${catChips}</div>
      <h2 class="section-label">${esc(t("status"))}</h2><div class="chip-wrap">${stChips}</div>
      <h2 class="section-label">${esc(t("area"))}</h2><button class="row" style="border:1.5px solid var(--border-strong);border-radius:12px;background:var(--surface)" data-act="fArea">${ic("location_on")}<span>${esc(ar ? ar[P.lang] : t("allAreas"))}</span>${ic("chevron_right", "chev flip-rtl")}</button>
      <h2 class="section-label">${esc(t("sortBy"))}</h2><div class="chip-wrap" role="radiogroup">${sortChips}</div>
      ${n === 0 ? `<div class="state-block" style="padding:24px 8px 0"><div class="art art-neutral" style="width:64px;height:64px">${ic("search")}</div><h2>${esc(t("noMatchTitle"))}</h2><p>${esc(t("noMatchBody"))}</p></div>` : ""}
      </div></div>
      <div class="actionbar"><button class="btn btn-primary" data-act="applyFilters" ${n === 0 ? 'aria-disabled="true" disabled' : ""}>${esc(t("showResults", n))}</button><button class="btn btn-text" style="align-self:center" data-act="fClearAll">${esc(t("clearAll"))}</button></div></div>`;
  };
  function mountSearch() {
    const q = document.getElementById("fq"); if (!q) return;
    q.addEventListener("input", () => { UI.fd.q = q.value; const n = countWith(UI.fd); const b = document.querySelector('[data-act="applyFilters"]'); if (b) { b.textContent = t("showResults", n); b.disabled = n === 0; } });
    q.addEventListener("change", () => render());
  }

  /* ---- S-16 Profile & Settings ---- */
  const displayName = () => (P.profile.name === "Hamza Ali" && P.lang === "ur" ? "حمزہ علی" : P.profile.name);
  const initials = () => P.profile.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
  S.profile = () => {
    const mine = P.reports.filter((r) => r.mine && !r.retracted).length;
    const curLang = P.lang === "ur" ? "اردو" : "English";
    const row = (icn, label, act, extra = "", cls = "") => `<button class="row ${cls}" data-act="${act}">${ic(icn)}<span>${esc(label)}</span>${extra || ic("chevron_right", "chev flip-rtl")}</button>`;
    return `<div class="screen">${UI.langFlash ? `<div class="banner banner-success" role="status">${ic("check_circle", "ic-sm")}<span>${esc(t("langChanged"))}</span></div>` : ""}
      <div class="home-header"><h1 class="h1">${esc(t("profile"))}</h1></div><div class="scroll"><div class="pad stack">
      <div class="list" style="display:flex;align-items:center;gap:14px;padding:16px"><span class="avatar">${esc(initials())}</span><div><div class="h2">${esc(displayName())}</div><div class="caption">${esc((area(P.profile.area) || {})[P.lang] || t("city"))} · ${esc(t("contrib", mine, P.myUpvotes.length + 11))}</div></div></div>
      <div class="list">${row("edit", t("editProfile"), "editProfile")}${row("location_city", t("changeCity"), "changeCity", `<span class="val">${esc(t("city"))}</span>${ic("chevron_right", "chev flip-rtl")}`)}
        <button class="row" data-act="langSheet">${ic("translate")}<span>${esc(t("language"))} — <b>${curLang}</b></span>${ic("chevron_right", "chev flip-rtl")}</button>
        <div class="row">${ic("notifications")}<span id="notif-lbl">${esc(t("pushNotif"))}</span><button class="switch" role="switch" aria-labelledby="notif-lbl" aria-checked="${P.notif}" data-act="notif"></button></div></div>
      <div class="list">${row("play_circle", t("walkthrough"), "replayWt")}${row("help", t("faq"), "nav")}${row("privacy_tip", t("privacy"), "privacy")}</div>
      <div class="list">${row("logout", t("logout"), "logout", "", "danger")}</div>
      <p class="caption center-text">CityPulse · Phase 4 prototype · v0.4</p></div></div></div>${tabbar("profile")}`.replace('data-act="nav">', 'data-act="nav" data-to="faq">');
  };

  /* ---- S-17 FAQ ---- */
  S.faq = () => {
    const qs2 = ["q1", "q2", "q3", "q4", "q5"].filter((k) => !UI.faqQ || (t(k) + " " + t("a" + k.slice(1))).toLowerCase().includes(UI.faqQ.toLowerCase()));
    return `<div class="screen">${topbar(t("faqTitle"), { back: "profile" })}<div class="scroll"><div class="pad stack">
      <div class="input">${ic("search", "ic-sm")}<input id="faqq" type="search" placeholder="${esc(t("searchHelp"))}" aria-label="${esc(t("searchHelp"))}" value="${esc(UI.faqQ)}"></div>
      ${qs2.length ? `<div class="acc">${qs2.map((k) => `<button class="acc-q" aria-expanded="${!!UI.faqOpen[k]}" data-act="faqT" data-k="${k}">${esc(t(k))}${ic("keyboard_arrow_down")}</button>${UI.faqOpen[k] ? `<div class="acc-a">${esc(t("a" + k.slice(1)))}</div>` : ""}`).join("")}</div>`
        : `<div class="state-block"><div class="art art-neutral">${ic("help")}</div><h2>${esc(t("faqNoResults"))}</h2></div>`}
      </div></div></div>${tabbar("profile")}`;
  };
  function mountFaq() { const q = document.getElementById("faqq"); if (q) q.addEventListener("change", () => { UI.faqQ = q.value; render(); setTimeout(() => { const n = document.getElementById("faqq"); if (n) n.focus(); }); }); }

  /* ---- Design-exploration B versions (Section 3.2) — not linked from the app ---- */
  S["b-home"] = () => {
    const list = feedList(), sc = 440 / 1000;
    const pins = list.map((r) => `<span class="pin pin-${r.status}" style="left:${r.x * sc}px;top:${r.y * sc}px"><span class="head">${ic(catIcon(r.cat))}</span></span>`).join("");
    const row = (r) => `<div class="card" style="padding:8px"><img class="thumb" style="width:56px;height:56px" src="${photoSrc(r.photo)}" alt=""><div class="info"><div class="ttl" style="-webkit-line-clamp:1">${esc(L(r.title))}</div><div class="meta">${esc(t("st_" + r.status))} · ${esc(fmtDist(distUnits(r)))}</div></div><div class="upv" style="min-height:48px;width:48px">${ic("arrow_circle_up", "ic-xs")}<b style="font-size:14px">${r.upvotes}</b></div></div>`;
    return `<div class="screen"><div class="home-header" style="display:flex;align-items:center;gap:8px"><div class="cityname">${ic("location_city")}<h1 class="h1">${esc(t("city"))}</h1></div><button class="btn btn-primary" style="width:auto;min-height:44px;margin-inline-start:auto;padding:0 14px">${ic("add", "ic-sm")}${esc(t("report"))}</button><button class="iconbtn">${ic("search")}</button></div>
      <div class="mapwrap" style="height:270px;flex:none"><div style="position:absolute;left:-40px;top:-40px;width:440px;height:440px">${mapSVG(440)}<span class="me-dot" style="left:${D.me.x * sc}px;top:${D.me.y * sc}px"></span>${pins}</div></div>
      <div style="background:var(--surface);border-radius:20px 20px 0 0;margin-top:-16px;position:relative;flex:1;display:flex;flex-direction:column;min-height:0"><div class="grab" style="width:40px;height:4px;border-radius:2px;background:var(--border);margin:8px auto"></div><div class="caption" style="padding:0 16px 6px">${esc(t("openNear", list.length))}</div>
      <div class="scroll"><div class="feed" style="padding-top:0;gap:8px">${list.map(row).join("")}</div></div></div></div>
      <nav class="tabbar" style="grid-template-columns:repeat(4,1fr)">${[["home-fill", t("tabHome"), 1], ["map", t("map")], ["assignment", t("tabMy")], ["account_circle", t("tabProfile")]].map(([i, l, a]) => `<span class="tab" ${a ? 'aria-current="page"' : ""}><span class="pill">${ic(i)}</span>${esc(l)}</span>`).join("")}</nav>`;
  };
  S["b-details"] = () => {
    const R = UI.report || (UI.report = Object.assign(newReportState(), { photo: "pothole", pin: { x: D.me.x, y: D.me.y }, pinSet: true }));
    return `<div class="screen">${topbar(t("report"), { back: "home", close: "toHome" })}<div style="background:var(--surface);flex:none;padding:0 16px 10px"><div class="caption">${P.lang === "ur" ? "مرحلہ 2 از 3" : "Step 2 of 3"}</div><div class="progress" style="margin-top:6px"><i style="width:66%;background:var(--primary)"></i></div></div>
      <div class="scroll"><div class="mapwrap" style="height:230px"><div style="position:absolute;left:0;top:0;width:1000px;height:1000px;transform:translate(-300px,-185px)">${mapSVG(1000)}</div><span class="drag-pin" style="left:50%;top:118px">${ic("location_on-fill")}</span></div>
      <div class="pad stack"><div style="display:flex;gap:6px;align-items:center">${ic("location_on", "ic-sm")}<b>${esc(placeName(geocode(R.pin.x, R.pin.y)))}</b></div>
        <div class="field"><label>${esc(t("category"))}</label><div class="input" style="justify-content:space-between"><span class="muted">${P.lang === "ur" ? "فہرست سے قسم منتخب کریں" : "Select a category from the list"}</span>${ic("keyboard_arrow_down")}</div></div>
        <div class="field"><label>${esc(t("description"))}</label><div class="input"><textarea placeholder="${esc(t("notePh"))}"></textarea></div></div>
        <div style="display:flex;align-items:center;gap:12px"><img src="${photoSrc(R.photo)}" alt="" style="width:56px;height:56px;border-radius:8px;object-fit:cover"><span class="caption">${esc(t("photo"))} · ${esc(fmtDate(0))}</span></div></div></div>
      <div class="actionbar"><button class="btn btn-primary">${esc(t("submit"))}</button></div></div>`;
  };
  S["b-issue"] = (id) => {
    const r = byId(id || 1041);
    return `<div class="screen">${topbar(t("issueDetail"), { back: "home" })}<div class="scroll"><div class="pad stack" style="gap:10px">
      <div style="display:flex;gap:12px;align-items:flex-start"><div style="flex:1"><h2 class="h2">${esc(L(r.title))}</h2><div class="caption">${esc(placeName(r))} · ${esc(fmtAgo(r.ago))}</div></div>
        <button class="upv" style="width:64px;min-height:72px">${ic("arrow_circle_up")}<b>${r.upvotes}</b><span>${esc(P.lang === "ur" ? "میں بھی" : "Me too")}</span></button></div>
      <div style="display:flex;gap:8px">${statusChip(r.status)}<span class="chip chip-cat">${ic(catIcon(r.cat))}${esc(t("cat_" + r.cat))}</span></div>
      <p class="body">${esc(L(r.desc))}</p>
      <img src="${photoSrc(r.photo)}" alt="" style="width:100%;height:150px;object-fit:cover;border-radius:12px">
      <div class="caption">${esc(t("upvotesN", r.upvotes))} · ${esc(t("toEscalate", Math.max(0, D.threshold - r.upvotes)))}</div>
      <button class="btn btn-text" style="align-self:flex-start;padding:0;color:var(--text-2)">${esc(t("reportSpam"))}</button></div></div>${tabbar("home")}</div>`;
  };

  /* =========================================================
     ACTIONS (event delegation)
     ========================================================= */
  const A = {
    back: (el) => back(el.dataset.to || "home"),
    nav: (el) => { if (el.dataset.to === "home") { UI.mapPan = null; } go(el.dataset.to); },
    toHome: () => go("home"),
    toastAct: (el) => { const f = toastActs[el.dataset.id]; document.querySelector(".toast-host").innerHTML = ""; if (f) f(); },
    signIn: () => { DEMO.session = false; syncDemoPanel(); closeOverlay(true); toast(t("signedIn"), "check_circle"); const f = UI.afterSignIn; UI.afterSignIn = null; if (f) f(); },
    closeOverlay: () => closeOverlay(),
    // walkthrough
    setLang: (el) => { P.lang = el.dataset.lang; save(); applyLang(); render(); },
    wtNext: () => { if (UI.wtIdx < 2) { UI.wtIdx++; render(); } else A.wtSkip(); },
    wtSkip: () => { P.onboarded = true; UI.wtIdx = 0; save(); go("home"); },
    replayWt: () => { UI.wtIdx = 0; go("welcome"); },
    // feed
    open: (el) => { UI.mapSel = +el.dataset.id || UI.mapSel; go("issue/" + el.dataset.id); },
    openTimeline: (el) => go("timeline/" + el.dataset.id),
    upv: (el) => { const r = byId(el.dataset.id); if (r) doUpvote(r); },
    upvDetail: (el) => { const r = byId(el.dataset.id); if (r) doUpvote(r); },
    retryFeed: () => { DEMO.servererr = false; syncDemoPanel(); UI.feedReady = false; render(); },
    retryIssue: () => { DEMO.servererr = false; syncDemoPanel(); render(); },
    clearFilters: () => { P.filters = emptyFilters(); UI.fd = null; save(); render(); },
    resumeDraft: () => { if (P.draft) { UI.report = Object.assign(newReportState(), P.draft, { sending: false }); UI.cam = { mode: "demo" }; P.draft = null; save(); go("details"); } else go("camera"); },
    // map
    pin: (el) => { UI.mapSel = +el.dataset.id; render(); },
    recentre: () => { UI.mapPan = null; UI.mapZoom = 1; render(); },
    zoomIn: () => MAP_ZOOM.by(1.3),
    zoomOut: () => MAP_ZOOM.by(1 / 1.3),
    // report flow
    startReport: () => {
      if (P.draft) {
        sheet(t("draftResume"), `<div class="stack" style="margin-top:8px"><button class="btn btn-primary" data-act="resumeDraft">${esc(t("resume"))}</button><button class="btn btn-secondary" data-act="discardDraft">${esc(t("discard"))}</button></div>`);
        return;
      }
      UI.report = newReportState(); UI.cam = null; UI.dupDismissed = false; go("camera");
    },
    discardDraft: () => { P.draft = null; save(); closeOverlay(true); A.startReport(); },
    shutter: () => capturePhoto(),
    retake: () => { UI.report.photo = null; UI.report.cat = UI.report.cat; UI.cam = null; if (parse().name !== "camera") go("camera"); else render(); },
    usePhoto: () => go("details"),
    demoPhoto: () => { DEMO.camdeny = false; syncDemoPanel(); UI.cam = { mode: "demo" }; render(); },
    allowCam: () => { DEMO.camdeny = false; syncDemoPanel(); UI.cam = { mode: "init" }; render(); },
    flash: () => { UI.cam.flash = !UI.cam.flash; if (stream) { try { stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: UI.cam.flash }] }); } catch (e) { /* no torch */ } } render(); },
    flip: () => { if (UI.cam.mode === "live") { stopCam(); UI.cam.facing = UI.cam.facing === "user" ? "environment" : "user"; UI.cam.mode = "init"; render(); } else toast(t("flip"), "cameraswitch"); },
    closeReport: () => {
      const R = UI.report;
      if (R && R.photo) dialog({ icon: "notes", title: t("discardTitle"), body: t("discardBody"), actions: `<button class="btn btn-primary" data-act="saveDraftLeave">${esc(t("saveDraftLeave"))}</button><button class="btn btn-secondary" data-act="closeOverlay">${esc(t("keepEditing"))}</button>` });
      else { stopCam(); UI.report = null; go("home"); }
    },
    saveDraftLeave: () => { const R = UI.report; P.draft = { ...R, sending: false }; save(); stopCam(); UI.report = null; closeOverlay(true); go("home"); setTimeout(() => toast(t("draftSaved"), "notes"), 50); },
    cat: (el) => { UI.report.cat = el.dataset.id; UI.dupDismissed = false; UI.detailsScroll = document.getElementById("details-scroll").scrollTop; render(); },
    dupDismiss: () => { UI.dupDismissed = true; UI.detailsScroll = document.getElementById("details-scroll").scrollTop; render(); },
    dupUpvote: (el) => { const r = byId(el.dataset.id); P.draft = null; UI.report = null; go("issue/" + r.id); setTimeout(() => { if (!P.myUpvotes.includes(r.id)) { UI.issueReady[r.id] = true; doUpvote(r); } }, 80); },
    openNote: () => { UI.report.noteOpen = true; UI.detailsScroll = document.getElementById("details-scroll").scrollTop + 120; render(); setTimeout(() => { const n = document.getElementById("note"); if (n) n.focus(); }); },
    submit: () => submitReport(),
    copy: (el) => { const v = "#" + el.dataset.ref; try { navigator.clipboard && navigator.clipboard.writeText(v); } catch (e) { /* ignore */ } toast(t("copied"), "content_copy"); },
    // issue
    spam: (el) => {
      overlayOnClose = null;
      sheet(t("spamTitle"), `<p class="muted" style="margin-bottom:8px">${esc(t("spamBody"))}</p><div role="radiogroup">${["spam1", "spam2", "spam3"].map((k, i) => `<button class="radio-row" role="radio" aria-checked="${i === 0}" data-act="radioPick">${'<span class="rb"></span>'}${esc(t(k))}</button>`).join("")}</div>
        <div class="stack" style="margin-top:12px"><button class="btn btn-primary" data-act="flagSend">${esc(t("sendFlag"))}</button><button class="btn btn-text" style="align-self:center" data-act="closeOverlay">${esc(t("cancel"))}</button></div>`);
    },
    radioPick: (el) => { el.parentElement.querySelectorAll(".radio-row").forEach((b) => b.setAttribute("aria-checked", b === el)); },
    flagSend: () => { closeOverlay(true); toast(t("flagSent"), "check_circle"); },
    // my reports & timeline
    myFilter: (el) => { UI.myFilter = el.dataset.k; render(); },
    retract: (el) => dialog({ icon: "delete", tone: "error", title: t("retractTitle"), body: t("retractBody"), actions: `<button class="btn btn-primary" style="background:var(--error)" data-act="retractYes" data-id="${el.dataset.id}">${esc(t("retractYes"))}</button><button class="btn btn-secondary" data-act="closeOverlay">${esc(t("cancel"))}</button>` }),
    retractYes: (el) => { const r = byId(el.dataset.id); r.retracted = true; save(); closeOverlay(true); go("my"); setTimeout(() => toast(t("retracted"), "delete", false, t("undo"), () => { r.retracted = false; save(); render(); }), 60); },
    changeCat: (el) => {
      const r = byId(el.dataset.id);
      sheet(t("changeCat"), `<div class="cat-grid" role="radiogroup" style="margin:8px 0 16px">${D.categories.map((c) => `<button class="cat-tile" role="radio" aria-checked="${r.cat === c.id}" data-act="catPick" data-id="${c.id}" data-r="${r.id}"><span class="cbox">${ic(c.icon)}</span>${esc(t("cat_" + c.id))}</button>`).join("")}</div>`);
    },
    catPick: (el) => { const r = byId(el.dataset.r); r.cat = el.dataset.id; const nm = road(r.road) || area(r.area); r.title = { en: `${CAT_TITLE[r.cat].en} — ${nm.en}`, ur: `${CAT_TITLE[r.cat].ur} — ${nm.ur}` }; save(); closeOverlay(true); render(); toast(t("catChanged"), "edit"); },
    confirmFixed: (el) => { const r = byId(el.dataset.id); r.awaitingConfirm = false; save(); render(); toast(t("fixedThanks"), "check_circle"); },
    dispute: (el) => dialog({ icon: "report", tone: "warn", title: t("disputeTitle"), body: t("disputeBody"), actions: `<button class="btn btn-primary" data-act="disputeYes" data-id="${el.dataset.id}">${esc(t("disputeYes"))}</button><button class="btn btn-secondary" data-act="closeOverlay">${esc(t("cancel"))}</button>` }),
    disputeYes: (el) => { const r = byId(el.dataset.id); r.status = "escalated"; r.disputed = true; r.awaitingConfirm = false; addHistory(r, "escalated"); save(); closeOverlay(true); render(); toast(t("disputed"), "report"); },
    // search & filter
    fCat: (el) => { const a = UI.fd.cats, i = a.indexOf(el.dataset.id); i >= 0 ? a.splice(i, 1) : a.push(el.dataset.id); render(); },
    fSt: (el) => { const a = UI.fd.statuses, i = a.indexOf(el.dataset.id); i >= 0 ? a.splice(i, 1) : a.push(el.dataset.id); render(); },
    fSort: (el) => { UI.fdSort = el.dataset.k; render(); },
    fClearQ: () => { UI.fd.q = ""; render(); },
    fClearAll: () => { UI.fd = emptyFilters(); UI.fdSort = "nearest"; render(); },
    fArea: () => sheet(t("area"), `<div role="radiogroup">${[["", t("allAreas")]].concat(D.areas.map((a) => [a.id, a[P.lang]])).map(([id, l]) => `<button class="radio-row" role="radio" aria-checked="${UI.fd.area === id}" data-act="fAreaPick" data-id="${id}"><span class="rb"></span>${esc(l)}</button>`).join("")}</div>`),
    fAreaPick: (el) => { UI.fd.area = el.dataset.id; closeOverlay(true); render(); },
    applyFilters: () => { const q = document.getElementById("fq"); if (q) UI.fd.q = q.value; P.filters = UI.fd; P.sort = UI.fdSort; UI.fd = null; UI.fdSort = null; save(); go("home"); },
    // profile
    langSheet: () => sheet(t("chooseLang"), `<div role="radiogroup">${[["en", "English"], ["ur", "اردو (Urdu)"]].map(([k, l]) => `<button class="radio-row" role="radio" aria-checked="${P.lang === k}" data-act="langPick" data-lang="${k}" ${k === "ur" ? 'lang="ur" style="font-family:var(--font-ur)"' : ""}><span class="rb"></span>${l}</button>`).join("")}</div>`),
    langPick: (el) => { const changed = P.lang !== el.dataset.lang; P.lang = el.dataset.lang; save(); applyLang(); closeOverlay(true); UI.langFlash = changed; render(); if (changed) setTimeout(() => { UI.langFlash = false; if (parse().name === "profile") render(); }, CAPTURE ? 60000 : 5000); },
    notif: () => {
      if (!P.notif && DEMO.notifdeny) return dialog({ icon: "notifications", tone: "warn", title: t("notifOffTitle"), body: t("notifOffBody"), actions: `<button class="btn btn-primary" data-act="closeOverlay">${esc(t("openSettings"))}</button><button class="btn btn-secondary" data-act="closeOverlay">${esc(t("notNow"))}</button>` });
      P.notif = !P.notif; save(); render(); toast(t("saved"), "check_circle");
    },
    changeCity: () => sheet(t("cityTitle"), `<div role="radiogroup">${[["Faisalabad", 1], ["Lahore", 0], ["Islamabad", 0], ["Gujrat", 0]].map(([c, on]) => `<button class="radio-row" role="radio" aria-checked="${!!on}" ${on ? 'data-act="closeOverlay"' : 'aria-disabled="true"'}><span class="rb"></span>${c === "Faisalabad" ? esc(t("city")) : c}${on ? "" : `<span class="caption" style="margin-inline-start:auto">${esc(t("comingSoon"))}</span>`}</button>`).join("")}</div>`),
    notYet: () => toast(t("notInPrototype"), "info"),
    retryMy: () => { DEMO.servererr = false; syncDemoPanel(); UI.myReady = false; render(); },
    editProfile: () => {
      UI.pfArea = P.profile.area;
      sheet(t("editProfile"), `<div class="stack" style="margin-top:8px">
        <div class="field"><label for="pf-name">${esc(t("pfName"))}</label><div class="input" id="pf-wrap"><input id="pf-name" autocomplete="name" maxlength="40" value="${esc(P.profile.name)}"></div><div class="field-msg err" id="pf-err" hidden>${ic("error")}<span>${esc(t("pfNameErr"))}</span></div></div>
        <div class="field"><label>${esc(t("pfPhone"))}</label><div class="input disabled">${ic("lock", "ic-sm")}<span style="flex:1;direction:ltr;text-align:start">+92 300 1234567</span><span class="chip st-validated">${ic("verified")}${esc(t("pfVerified"))}</span></div><div class="caption">${esc(t("pfPhoneNote"))}</div></div>
        <div class="field"><label>${esc(t("pfArea"))}</label><div class="chip-wrap" role="radiogroup">${D.areas.map((a) => `<button class="filter-chip" style="height:40px" role="radio" aria-pressed="${a.id === UI.pfArea}" data-act="pfArea" data-id="${a.id}">${esc(a[P.lang])}</button>`).join("")}</div></div>
        <button class="btn btn-primary" data-act="pfSave">${esc(t("pfSave"))}</button><button class="btn btn-text" style="align-self:center" data-act="closeOverlay">${esc(t("cancel"))}</button></div>`);
    },
    pfArea: (el) => { UI.pfArea = el.dataset.id; el.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b === el)); },
    pfSave: () => {
      const inp = document.getElementById("pf-name"); const v = (inp.value || "").trim().replace(/\s+/g, " ");
      if (!/^[\p{L}][\p{L} .'-]{1,39}$/u.test(v)) { document.getElementById("pf-wrap").classList.add("err"); document.getElementById("pf-err").hidden = false; inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
      P.profile = { name: v, area: UI.pfArea || P.profile.area }; save(); closeOverlay(true); render(); toast(t("pfSaved"), "check_circle");
    },
    privacy: () => sheet(t("privacy"), `<div class="caption" style="margin-bottom:8px">${esc(t("ppUpdated"))}</div>${[1, 2, 3, 4, 5, 6].map((i) => `<h3 class="h2" style="font-size:16px;margin-top:12px">${esc(t("pp" + i + "h"))}</h3><p class="muted" style="font-size:15px">${esc(t("pp" + i))}</p>`).join("")}<button class="btn btn-primary" style="margin-top:16px" data-act="closeOverlay">${esc(t("ok"))}</button>`),
    logout: () => dialog({ icon: "logout", tone: "error", title: t("logoutTitle"), body: t("logoutBody"), actions: `<button class="btn btn-primary" style="background:var(--error)" data-act="logoutYes">${esc(t("logoutYes"))}</button><button class="btn btn-secondary" data-act="closeOverlay">${esc(t("cancel"))}</button>` }),
    logoutYes: () => { closeOverlay(true); P.onboarded = false; save(); UI.wtIdx = 0; go("welcome"); },
    faqT: (el) => { UI.faqOpen[el.dataset.k] = !UI.faqOpen[el.dataset.k]; render(); },
  };

  /* ---------------- render ---------------- */
  function applyLang() { document.documentElement.lang = P.lang; document.documentElement.dir = P.lang === "ur" ? "rtl" : "ltr"; document.title = P.lang === "ur" ? "سٹی پلس" : "CityPulse"; }
  const MOUNT = { my: () => { if (!UI.myReady) setTimeout(() => { UI.myReady = true; if (parse().name === "my") render(); }, DEMO.slow ? 2500 : 450); }, home: mountHome, map: mountMap, camera: mountCamera, details: mountDetails, issue: mountIssue, search: mountSearch, faq: mountFaq };
  function render() {
    const { name, arg } = parse();
    if (!P.onboarded && name !== "welcome") { location.replace("#/welcome"); return; }
    if (name !== "camera") stopCam();
    if (name !== "search" && UI.fd && name !== "home") { /* keep draft filters only while on search */ }
    if (name !== "profile") UI.langFlash = UI.langFlash && name === "profile";
    const fn = S[name] || S.home;
    const root = app();
    const keepToast = root.querySelector(".toast-host") ? root.querySelector(".toast-host").innerHTML : "";
    const ov = document.getElementById("overlay");
    root.className = "app" + (name === "camera" ? " dark-ui" : "");
    root.style.background = name === "camera" ? "#0E1116" : "";
    root.innerHTML = statusbar() + fn(arg) + `<div class="toast-host" aria-live="polite">${keepToast}</div>`;
    if (ov) root.appendChild(ov);
    if (MOUNT[name]) MOUNT[name](arg);
    syncDemoPanel();
  }

  /* ---------------- events ---------------- */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]"); if (!el || !document.getElementById("app").contains(el)) return;
    if (el.getAttribute("aria-disabled") === "true" && el.dataset.act !== "submit") return;
    const f = A[el.dataset.act]; if (f) { e.preventDefault(); f(el, e); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.getElementById("overlay")) closeOverlay();
    if ((e.key === "Enter" || e.key === " ") && e.target.matches('.card[role="link"]')) { e.preventDefault(); e.target.click(); }
  });
  window.addEventListener("online", () => { render(); flushQueue(); });
  window.addEventListener("offline", () => render());

  /* ---------------- demo panel (outside the phone frame) ---------------- */
  const DEMO_LABELS = { offline: "No internet", empty: "Empty city (no reports)", slow: "Slow network (long loading)", servererr: "Server error", gpsfail: "GPS / location unavailable", camdeny: "Camera permission denied", notifdeny: "Notifications blocked", session: "Session expired (on next upvote/submit)" };
  function buildDemoPanel() {
    const host = document.getElementById("demo"); if (!host || CAPTURE) return;
    host.innerHTML = `<h2 style="font-size:15px;margin:12px 0 6px">Demo states</h2><p class="caption" style="margin-bottom:6px">Switch on a situation to see how each screen handles it.</p>` +
      Object.keys(DEMO).map((k) => `<label style="display:flex;gap:8px;align-items:center;min-height:30px;font-size:14px"><input type="checkbox" data-demo="${k}"> ${DEMO_LABELS[k]}</label>`).join("") +
      `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="filter-chip" style="height:36px;font-size:13px" id="demo-reset">Reset all data</button><button class="filter-chip" style="height:36px;font-size:13px" id="demo-wt">Open walkthrough</button></div>`;
    host.addEventListener("change", (e) => { const k = e.target.dataset.demo; if (!k) return; DEMO[k] = e.target.checked; if (k === "offline" && !DEMO.offline) setTimeout(flushQueue, 300); if (k === "camdeny") UI.cam = null; render(); });
    document.getElementById("demo-reset").onclick = () => { try { localStorage.removeItem(LS_KEY); } catch (e) { /* */ } location.href = location.pathname; };
    document.getElementById("demo-wt").onclick = () => { UI.wtIdx = 0; go("welcome"); };
  }
  function syncDemoPanel() { document.querySelectorAll("[data-demo]").forEach((c) => { c.checked = !!DEMO[c.dataset.demo]; }); }

  /* ---------------- boot ---------------- */
  if (CAPTURE) document.documentElement.classList.add("capture");
  if (qs.get("feedReady") === "0") UI.feedReady = false; else if (CAPTURE) UI.feedReady = true; if (CAPTURE && qs.get("myLoading") !== "1") UI.myReady = true;
  if (CAPTURE && qs.get("issueLoading") !== "1") UI.issueReady = new Proxy({}, { get: () => true });
  if (qs.get("wt")) UI.wtIdx = +qs.get("wt");
  if (qs.get("photo") === "1") { UI.report = newReportState(); capturePhotoInit(); }
  function capturePhotoInit() { const R = UI.report; R.photo = "pothole"; R.pin = DEMO.gpsfail ? null : { x: D.me.x, y: D.me.y }; R.pinSet = !!R.pin; if (qs.get("cat")) R.cat = qs.get("cat"); if (qs.get("note")) { R.noteOpen = true; R.note = qs.get("note"); } UI.cam = { mode: "demo" }; }
  if (qs.get("mapsel")) UI.mapSel = +qs.get("mapsel");
  if (qs.get("langflash") === "1") UI.langFlash = true;
  if (qs.get("myfilter")) UI.myFilter = qs.get("myfilter");
  if (qs.get("sending") === "1" && UI.report) UI.report.sending = true;
  if (qs.get("gpsloading") === "1" && UI.report) UI.report.gpsLoading = true;
  window.CP = { P, UI, DEMO, render, A, toast, dialog, sheet, go };
  applyLang(); buildDemoPanel(); save(); render();
})();
