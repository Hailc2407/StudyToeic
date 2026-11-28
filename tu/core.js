/* ==========================================================================
   core.js: small helpers for the vocabulary page (DOM, storage, speech).
   Same shape as the Deutsch Room core, trimmed for English.
   ========================================================================== */
(() => {
  "use strict";
  const TU = (window.TU = window.TU || {});

  const $ = (sel, root = document) => root.querySelector(sel);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const btn = (label, onclick, cls = "btn", title) =>
    h("button", { type: "button", class: cls, onclick, title: title || null, "aria-label": title || null }, label);
  const shuffle = (a) => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /* Example sentences carry <b>…</b> around the key word and nothing else.
     Build nodes by hand instead of innerHTML. */
  const B_RE = /<b>(.*?)<\/b>/g;
  function rich(html, mark) {
    const out = [];
    let at = 0, m;
    B_RE.lastIndex = 0;
    while ((m = B_RE.exec(html))) {
      if (m.index > at) out.push(html.slice(at, m.index));
      out.push(mark ? mark(m[1]) : h("b", {}, m[1]));
      at = m.index + m[0].length;
    }
    if (at < html.length) out.push(html.slice(at));
    return out;
  }
  const plain = (html) => String(html).replace(/<[^>]+>/g, "");

  /* Loose comparison for typed answers: case, accents, punctuation, hyphens. */
  function fold(s) {
    return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d")
      .replace(/[’‘`´]/g, "'")
      .replace(/[-–—]/g, " ")
      .replace(/[.,!?;:"“”()…]/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  const tight = (s) => fold(s).replace(/[\s']/g, "");
  function check(input, answers) {
    const v = tight(input);
    if (!v) return { ok: false };
    for (const a of answers) if (tight(a) === v) return { ok: true, exact: fold(a) === fold(input) };
    return { ok: false };
  }

  let toastTimer = 0;
  function toast(text, ms = 2600) {
    let t = $(".toast");
    if (!t) t = document.body.appendChild(h("div", { class: "toast", role: "status" }));
    t.textContent = text;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), ms);
  }

  const PREFIX = "toeic.";
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(PREFIX + k);
        return v == null ? d : JSON.parse(v);
      } catch (e) { return d; }
    },
    set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(PREFIX + k); } catch (e) {} },
    dump() {
      const out = {};
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(PREFIX)) out[k] = localStorage.getItem(k);
        }
      } catch (e) {}
      return out;
    },
    load(obj) {
      for (const [k, v] of Object.entries(obj || {})) {
        if (k.startsWith(PREFIX) && typeof v === "string") try { localStorage.setItem(k, v); } catch (e) {}
      }
    },
  };

  const pad = (n) => String(n).padStart(2, "0");
  const dayStr = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const today = () => dayStr(new Date());

  /* ---------- Speech (browser TTS, US or UK voice) ---------- */
  const LANG = { us: "en-US", uk: "en-GB" };
  const ROBOTIC = /eloquence|grandma|grandpa|rocko|shelley|sandy|reed|eddy|flo\b|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|fred|kathy/i;
  let warned = false;
  const Speech = {
    supported: "speechSynthesis" in window,
    voices: [],
    en: [],
    chosen: null,
    accent: store.get("accent", "us") === "uk" ? "uk" : "us",
    rate: store.get("rate", 0.9),
    load() {
      if (!this.supported) return;
      this.voices = speechSynthesis.getVoices() || [];
      const all = this.voices.filter((v) => /^en([-_]|$)/i.test(v.lang || ""));
      const want = LANG[this.accent].toLowerCase().replace("_", "-");
      const exact = all.filter((v) => (v.lang || "").toLowerCase().replace("_", "-") === want);
      this.en = exact.length ? exact : all;
      const saved = store.get("voice." + this.accent, "");
      this.chosen = this.en.find((v) => v.voiceURI === saved) || this.best(this.en) || null;
    },
    setAccent(a) {
      this.accent = a === "uk" ? "uk" : "us";
      store.set("accent", this.accent);
      this.load();
    },
    score(v) {
      let s = 0;
      if (/natural|neural|online/i.test(v.name)) s += 6;
      if (/google/i.test(v.name)) s += 5;
      if (/premium|enhanced|siri/i.test(v.name)) s += 4;
      if (/samantha|daniel|karen|moira|serena|aria|jenny|guy|libby|ryan|sonia/i.test(v.name)) s += 2;
      if (ROBOTIC.test(v.name)) s -= 10;
      return s;
    },
    best(list) { return list.slice().sort((a, b) => this.score(b) - this.score(a))[0]; },
    say(text, opts = {}) {
      return new Promise((resolve) => {
        if (!this.supported) { if (!warned) { warned = true; toast("Trình duyệt này không có giọng đọc."); } return resolve(false); }
        if (!this.voices.length) this.load();
        const said = plain(text).replace(/…/g, " ").replace(/\s+/g, " ").trim();
        if (!said) return resolve(true);
        const u = new SpeechSynthesisUtterance(said);
        const v = this.chosen;
        u.lang = (v && v.lang) || LANG[this.accent];
        if (v) u.voice = v;
        u.rate = opts.slow ? 0.6 : this.rate;
        let done = false;
        const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
        u.onend = () => finish(true);
        u.onerror = () => finish(false);
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
        setTimeout(() => finish(true), 3000 + (said.length * 110) / u.rate);
      });
    },
    stop() { if (this.supported) speechSynthesis.cancel(); },
  };
  if (Speech.supported) {
    Speech.load();
    speechSynthesis.addEventListener("voiceschanged", () => Speech.load());
  }
  const sayBtns = (text, slowToo = true) => h("span", { class: "say" },
    btn("🔊", (e) => { e.stopPropagation(); Speech.say(text); }, "icon-btn", "Nghe"),
    slowToo ? btn("🐢", (e) => { e.stopPropagation(); Speech.say(text, { slow: true }); }, "icon-btn", "Nghe chậm") : null);

  Object.assign(TU, { $, h, btn, shuffle, rich, plain, fold, check, toast, store, today, Speech, sayBtns });
})();
