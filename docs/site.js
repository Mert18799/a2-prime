// A2 PRIME website: language switch, Download label and patch notes from GitHub's releases (in the visitor's browser).
// The pure functions are exported for tools/dev/test-site.cjs.
"use strict";
const DONATE_URL = ""; // the owner's donation page; empty = every [data-donate] element stays hidden
const DL_URL = "https://github.com/Mert18799/a2-prime/releases/latest/download/A2-PRIME.exe";
const API_URL = "https://api.github.com/repos/Mert18799/a2-prime/releases?per_page=30";
const RELEASES_URL = "https://github.com/Mert18799/a2-prime/releases";
const LANG_KEY = "a2site.lang";

const safeStore = {
  get(k) { try { return globalThis.localStorage ? globalThis.localStorage.getItem(k) : null; } catch { return null; } },
  set(k, v) { try { if (globalThis.localStorage) globalThis.localStorage.setItem(k, v); } catch { /* private mode: this visit only */ } },
};

function pickLang(stored, navLang) {
  if (stored === "en" || stored === "tr") return stored;
  return /^tr\b/i.test(String(navLang || "")) ? "tr" : "en";
}

// the release notes as the app reads them (notesNodes in app.src.html): "- Turkish point" + "  *English line*" under it
function parseNotes(body, lang) {
  const plain = t => t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1$2").replace(/`([^`]+)`/g, "$1").trim();
  // each point keeps every line under it: italic lines are its English, the rest belong to both languages
  const items = []; let cur = null;
  for (const raw of String(body || "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { cur = null; continue; }
    if (/^\s*\*\*[^*]+\*\*\s*$/.test(line) && !items.length) continue; // a title line
    const m = /^\s*[-*]\s+(.*)$/.exec(line);
    if (m && !/^\s+[-*]/.test(line)) { cur = { tr: [plain(m[1])], en: [] }; items.push(cur); continue; }
    const it = /^\s*\*[^*](.*[^*])?\*\s*$/.test(line); // a whole italic line = the English of the point
    const sub = !it && /^\s+[-*]\s+(.*)$/.exec(line);  // a sub-point: part of the point's text
    const text = plain(sub ? sub[1] : line);
    if (!cur) { items.push({ tr: [text], en: [] }); continue; }
    if (it) cur.en.push(text);
    else if (cur.en.length) { cur.tr.push(text); cur.en.push(text); } // after the English: both languages
    else cur.tr.push(text);                                            // before it: the Turkish point goes on
  }
  return items.map(i => (lang === "en" && i.en.length ? i.en : i.tr).join(" ")).filter(Boolean);
}

// versions like 2.0.0 / 2.0.0-beta.16: a release outranks its betas
function verCmp(a, b) {
  const p = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-[a-z]*\.?(\d+))?/i.exec(String(v)) || []; return [+m[1] || 0, +m[2] || 0, +m[3] || 0, m[4] == null ? Infinity : +m[4]]; };
  const x = p(a), y = p(b);
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

// GitHub lists the releases by their tag's commit date (the betas share one): newest version first
function releaseInfo(list) {
  if (!Array.isArray(list)) return { version: null, beta: false, notes: [] };
  const rel = list.filter(r => r && !r.draft && r.tag_name).sort((a, b) => verCmp(b.tag_name, a.tag_name));
  const top = rel[0];
  return {
    version: top ? String(top.tag_name).replace(/^v/i, "") : null,
    beta: !!top && /-beta/i.test(top.tag_name),
    notes: rel.slice(0, 3).map(r => ({ name: r.name || r.tag_name, date: r.published_at || "", body: r.body || "" })),
  };
}
const verLabel = v => String(v || "").replace(/-.*$/, "");

// ?api=<url> points the page at a test answer, only on the PC (file: / localhost): a shared link to the public page
// must never show someone else's "patch notes"
function apiFrom(search, loc) {
  const local = loc && (loc.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname || ""));
  const v = local ? new URLSearchParams(search || "").get("api") : null;
  return v || API_URL;
}

if (typeof module !== "undefined") module.exports = { DONATE_URL, DL_URL, API_URL, RELEASES_URL, safeStore, pickLang, parseNotes, releaseInfo, verCmp, verLabel, apiFrom };

if (typeof document !== "undefined") (function () {
  const q = new URLSearchParams(location.search);
  const T = () => I18N[lang];
  let lang = pickLang(q.get("lang") || safeStore.get(LANG_KEY), navigator.language);
  let info = null, failed = false;

  function setText() {
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll("[data-i18n]")) { const v = T()[el.dataset.i18n]; if (v != null) el.textContent = v; }
    for (const el of document.querySelectorAll("[data-i18n-alt]")) { const v = T()[el.dataset.i18nAlt]; if (v != null) el.alt = v; }
    for (const b of document.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    const d = document.querySelector('meta[name="description"]'); if (d) d.content = T().metaDesc;
    drawDownload(); drawNotes();
  }
  function drawDownload() {
    for (const el of document.querySelectorAll("[data-dl-label]"))
      el.textContent = info && info.version ? T().dlVer.replace("{v}", verLabel(info.version)) : T().dl;
    for (const el of document.querySelectorAll("[data-beta]")) el.hidden = !(info && info.beta);
  }
  function drawNotes() {
    const box = document.getElementById("notes-list"); if (!box) return;
    box.textContent = "";
    if (!info || !info.notes.length) {
      const p = document.createElement("p"); p.className = "muted";
      if (failed || info) { const a = document.createElement("a"); a.href = RELEASES_URL; a.textContent = T().notesFail; p.append(a); }
      else p.textContent = T().notesLoading;
      box.append(p); return;
    }
    for (const n of info.notes) {
      const card = document.createElement("article"); card.className = "note";
      const h = document.createElement("h3"); h.textContent = n.name;
      const t = new Date(n.date);
      if (!isNaN(t)) { const s = document.createElement("small"); s.textContent = t.toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", { year: "numeric", month: "long", day: "numeric" }); h.append(" ", s); }
      const ul = document.createElement("ul");
      for (const line of parseNotes(n.body, lang)) { const li = document.createElement("li"); li.textContent = line; ul.append(li); }
      card.append(h, ul); box.append(card);
    }
    const more = document.createElement("p"); const a = document.createElement("a"); a.href = RELEASES_URL; a.textContent = T().notesAll; more.append(a); box.append(more);
  }

  for (const b of document.querySelectorAll("[data-lang]"))
    b.addEventListener("click", () => { lang = b.dataset.lang; safeStore.set(LANG_KEY, lang); setText(); });
  for (const a of document.querySelectorAll("[data-dl]")) a.href = DL_URL;
  for (const el of document.querySelectorAll("[data-donate]")) { el.hidden = !DONATE_URL; if (DONATE_URL && el.tagName === "A") el.href = DONATE_URL; }
  setText();

  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => ctl && ctl.abort(), 6000);
  fetch(apiFrom(location.search, location), { signal: ctl ? ctl.signal : undefined, headers: { Accept: "application/vnd.github+json" } })
    .then(r => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))
    .then(j => { info = releaseInfo(j); if (!info.version) failed = true; })
    .catch(() => { failed = true; info = null; })
    .finally(() => { clearTimeout(timer); drawDownload(); drawNotes(); });
})();
