/* ==========================================================================
   app.js: TOEIC vocabulary by topic, with spaced review.
   Routes: #/  #/t/<topic>  #/l/<lesson>  #/review[/hard|/star]  #/book  #/search  #/settings
   Progress lives in localStorage under "toeic.tu.*".
   ========================================================================== */
(() => {
  "use strict";
  const TU = window.TU;
  const { $, h, btn, shuffle, rich, fold, check, toast, store, today, Speech, sayBtns } = TU;

  const MIN = 60000, DAY = 86400000;
  const INTERVAL = { 1: 10 * MIN, 2: DAY, 3: 3 * DAY, 4: 7 * DAY, 5: 15 * DAY };
  const MASTER = 30 * DAY;
  const REVIEW_BATCH = 15;
  const AUTO_NEXT = 4000;
  const LV = ["Chưa học", "Cấp 1 · mới", "Cấp 2", "Cấp 3", "Cấp 4", "Cấp 5 · vững"];

  let D = null;
  let tok = 0;
  const CANCEL = { cancelled: true };
  const alive = (my) => { if (my !== tok) throw CANCEL; };
  const sayLater = (text, ms = 250) => { const my = tok; setTimeout(() => { if (my === tok) Speech.say(text); }, ms); };
  let ALL = [];
  const TOPIC_OF = {};
  const BY_KIND = {};

  let prog = store.get("tu.prog", {});
  let done = store.get("tu.done", {});
  let log = store.get("tu.log", {});
  const settings = Object.assign({ goal: 10, unlockAll: false, autoplay: true }, store.get("tu.set", {}));
  const saveProg = () => { store.set("tu.prog", prog); refreshBadge(); };
  const saveDone = () => store.set("tu.done", done);
  const saveSet = () => store.set("tu.set", settings);

  /* ---------- SRS ---------- */
  function bump(field, n = 1) {
    const d = (log[today()] = log[today()] || { n: 0, r: 0 });
    d[field] = (d[field] || 0) + n;
    store.set("tu.log", log);
  }
  const lvOf = (k) => (prog[k] ? prog[k].lv : 0);
  function learn(keys) {
    let fresh = 0;
    const now = Date.now();
    for (const k of keys) {
      if (!prog[k]) { prog[k] = { lv: 1, due: now + INTERVAL[1], n: 0, w: 0, t: now }; fresh++; }
    }
    saveProg();
    return fresh;
  }
  function grade(k, ok) {
    const p = prog[k];
    if (!p) return;
    const now = Date.now();
    p.n = (p.n || 0) + 1;
    if (ok) {
      if (p.lv >= 5) p.due = now + MASTER; else { p.lv++; p.due = now + INTERVAL[p.lv]; }
    } else {
      p.w = (p.w || 0) + 1;
      p.lv = Math.max(1, p.lv - 2);
      p.due = now + INTERVAL[1];
    }
    saveProg();
  }
  function noteWrong(k) { if (prog[k]) { prog[k].w = (prog[k].w || 0) + 1; saveProg(); } }
  const dueKeys = () => Object.keys(prog).filter((k) => D.words[k] && prog[k].due <= Date.now()).sort((a, b) => prog[a].due - prog[b].due);
  const hardKeys = () => Object.keys(prog).filter((k) => D.words[k] && (prog[k].w || 0) >= 2 && prog[k].lv <= 3).sort((a, b) => prog[b].w - prog[a].w);
  const starKeys = () => Object.keys(prog).filter((k) => D.words[k] && prog[k].star);
  function streak() {
    let n = 0;
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    const pad = (x) => String(x).padStart(2, "0");
    const day = (x) => x.getFullYear() + "-" + pad(x.getMonth() + 1) + "-" + pad(x.getDate());
    const active = (x) => { const e = log[day(x)]; return e && (e.n || 0) + (e.r || 0) > 0; };
    if (!active(d)) d.setDate(d.getDate() - 1);
    while (active(d)) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function refreshBadge() {
    const b = $("#due-badge");
    if (!b || !D) return;
    const n = dueKeys().length;
    b.hidden = n === 0;
    b.textContent = n > 99 ? "99+" : n;
  }
  function untilText(ms) {
    if (ms < 90 * MIN) return Math.max(1, Math.round(ms / MIN)) + " phút";
    if (ms < 36 * 3600000) return Math.round(ms / 3600000) + " giờ";
    return Math.round(ms / DAY) + " ngày";
  }

  /* ---------- Small views ---------- */
  const topicOf = (id) => D.topics.find((t) => t.id === id);
  const lessonOf = (lid) => {
    const i = String(lid).lastIndexOf("-");
    const t = topicOf(String(lid).slice(0, i));
    return t ? { t, l: t.lessons.find((l) => l.id === lid) } : null;
  };
  function unlocked(t, l) {
    if (settings.unlockAll || l.n === 1) return true;
    return Boolean(done[t.id + "-" + (l.n - 1)]);
  }
  const topicStats = (t) => {
    let seen = 0, solid = 0;
    for (const l of t.lessons) for (const k of l.words) { const v = lvOf(k); if (v) seen++; if (v >= 4) solid++; }
    return { seen, solid, total: t.count };
  };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const bar = (p, cls = "") => h("div", { class: "bar-prog " + cls }, h("span", { style: "width:" + Math.min(100, p) + "%" }));
  const lvDots = (lv) => h("span", { class: "tu-lv", title: LV[lv], "aria-label": LV[lv] }, [1, 2, 3, 4, 5].map((i) => h("i", { class: i <= lv ? "on l" + lv : "" })));
  const mount = (...kids) => { $("#app").replaceChildren(...kids.flat(Infinity).filter(Boolean)); };
  const say = (text, slowToo = true) => sayBtns(text, slowToo);
  const W = (k) => D.words[k];
  const label = (w) => h("span", { class: "wl", lang: "en" }, w.w);
  const ipaPos = (w) => h("div", { class: "tu-ipa" },
    w.ipa ? h("span", { class: "ipa" }, w.ipa) : null,
    w.pos ? h("span", { class: "pos" }, w.pos) : null);
  const synLine = (w) => (w.syn ? h("div", { class: "tu-syn", title: "Từ đồng nghĩa hay dùng để paraphrase" }, "≈ ", h("span", { lang: "en" }, w.syn)) : null);
  const exOk = (e) => /<b>/.test(e);
  const fillable = (k) => W(k).ex.some(exOk);

  function exLine(w, all = false) {
    const list = all ? w.ex : w.ex.slice(0, 1);
    if (!list.length) return null;
    return h("div", { class: "tu-exs" }, list.map((e) =>
      h("div", { class: "tu-ex" }, h("span", { class: "tu-ex-en", lang: "en" }, rich(e)), " ", say(e, false))));
  }
  function tags(w) {
    return h("span", { class: "tu-tags" },
      w.src.map((s) => h("span", { class: "tu-tag" + (/^TOEIC/.test(s) ? " toeic" : "") }, s)),
      w.adv ? h("span", { class: "tu-tag adv", title: "Từ khó hơn, hay gặp trong đề mới" }, "B2+") : null);
  }
  const emo = (w, cls = "tu-big-emo") => (w.emoji ? h("div", { class: cls, "aria-hidden": "true" }, w.emoji) : null);
  function reveal(w, withEx = true) {
    return h("div", { class: "tu-reveal" },
      h("div", { class: "tu-reveal-top" }, w.emoji ? h("span", { class: "tu-emo" }, w.emoji) : null, label(w), " ", say(w.say)),
      ipaPos(w), h("div", { class: "tu-vi" }, w.vi), synLine(w), withEx ? exLine(w) : null);
  }

  function row(k, opts = {}) {
    const w = W(k), p = prog[k];
    const star = btn(p && p.star ? "★" : "☆", () => {
      if (!prog[k]) { toast("Học từ này trước rồi mới đánh dấu được."); return; }
      prog[k].star = prog[k].star ? 0 : 1;
      saveProg();
      star.textContent = prog[k].star ? "★" : "☆";
      star.classList.toggle("on", Boolean(prog[k].star));
    }, "icon-btn tiny tu-star" + (p && p.star ? " on" : ""), "Đánh dấu từ khó");
    return h("div", { class: "tu-row" },
      h("div", { class: "tu-row-main" },
        w.emoji ? h("span", { class: "tu-emo" }, w.emoji) : h("span", { class: "tu-emo ph" }, "·"),
        h("div", { class: "tu-row-text" },
          h("div", { class: "tu-en" }, label(w), w.ipa ? h("span", { class: "ipa small" }, " " + w.ipa) : null, w.toeic ? h("span", { class: "tu-g", title: "Có trong bài TOEIC" }, " 🎯") : null),
          h("div", { class: "tu-vi" }, w.vi, w.syn ? h("span", { class: "muted small", lang: "en" }, "  ≈ " + w.syn) : null),
          opts.ex && w.ex[0] ? h("div", { class: "tu-ex-en small muted", lang: "en" }, rich(w.ex[0])) : null,
          opts.topic ? h("span", { class: "tu-tag" }, topicOf(opts.topic).emoji + " " + topicOf(opts.topic).title) : null)),
      h("div", { class: "tu-row-act" }, lvDots(lvOf(k)), say(w.say, false), star));
  }

  /* ---------- Home ---------- */
  function home() {
    const nDue = dueKeys().length;
    const todayN = (log[today()] || {}).n || 0;
    const st = streak();
    const known = ALL.filter((k) => lvOf(k)).length;
    const toeic = ALL.filter((k) => W(k).toeic);
    const toeicSeen = toeic.filter((k) => lvOf(k)).length;
    let next = null;
    const last = Object.entries(done).sort((a, b) => b[1].at - a[1].at)[0];
    if (last) { const f = lessonOf(last[0]); const nl = f && f.l && f.t.lessons[f.l.n]; if (nl && !done[nl.id]) next = { t: f.t, l: nl }; }
    if (!next) for (const t of D.topics) { const l = t.lessons.find((x) => !done[x.id] && unlocked(t, x)); if (l) { next = { t, l }; break; } }

    const stat = (emoji, val, text, p) => h("div", { class: "tu-stat" },
      h("div", { class: "tu-stat-top" }, h("span", { "aria-hidden": "true" }, emoji), h("b", {}, String(val))),
      h("div", { class: "small muted" }, text), p != null ? bar(p) : null);
    const topicCard = (t) => {
      const s = topicStats(t);
      const lessonsDone = t.lessons.filter((l) => done[l.id]).length;
      return h("a", { class: "tu-topic" + (lessonsDone === t.lessons.length ? " full" : ""), href: "#/t/" + t.id },
        h("div", { class: "tu-topic-top" }, h("span", { class: "tu-topic-emo", "aria-hidden": "true" }, t.emoji), h("span", { class: "tu-topic-n" }, lessonsDone + "/" + t.lessons.length + " bài")),
        h("h3", {}, t.title), h("p", { class: "small muted" }, t.desc),
        bar(pct(s.seen, s.total)), h("div", { class: "small muted" }, s.seen + "/" + s.total + " từ đã học" + (s.solid ? " · " + s.solid + " từ vững" : "")));
    };

    mount(
      h("section", { class: "tu-hero" },
        h("p", { class: "kicker" }, "English Room · TOEIC"),
        h("h1", {}, "Từ vựng TOEIC theo chủ đề"),
        h("p", { class: "muted" }, "Học mỗi bài 5–8 từ: xem thẻ, nghe, làm bài tập. Từ đã học sẽ quay lại đúng lúc sắp quên (10 phút → 1 → 3 → 7 → 15 ngày)."),
        h("div", { class: "tu-stats" },
          stat("🔥", st, "ngày liên tiếp"),
          stat("🎯", todayN + "/" + settings.goal, "từ mới hôm nay", pct(todayN, settings.goal)),
          stat("🔁", nDue, "từ cần ôn"),
          stat("📚", known + "/" + ALL.length, "từ đã học", pct(known, ALL.length))),
        h("div", { class: "actions" },
          nDue ? h("a", { class: "btn big", href: "#/review" }, "🔁 Ôn " + nDue + " từ") : null,
          next ? h("a", { class: "btn big" + (nDue ? " ghost" : ""), href: "#/l/" + next.l.id }, "▶ Học tiếp: " + next.t.emoji + " " + next.t.title + " · Bài " + next.l.n) : null),
        h("p", { class: "small muted" }, "🎯 Từ trong 7 Part của sách TOEIC: ", h("b", {}, toeicSeen + "/" + toeic.length), " đã học", bar(pct(toeicSeen, toeic.length)))),
      D.groups.map((g) => [
        h("div", { class: "tu-group" }, h("h2", {}, g.title), h("p", { class: "small muted" }, g.desc)),
        h("div", { class: "tu-grid" }, D.topics.filter((t) => t.group === g.id).map(topicCard)),
      ]));
  }

  /* ---------- Topic ---------- */
  function topicPage(tid) {
    const t = topicOf(tid);
    if (!t) return notFound();
    const s = topicStats(t);
    const all = h("details", { class: "tu-all" }, h("summary", {}, "Xem cả " + t.count + " từ"), h("div", { class: "tu-list" }, t.lessons.flatMap((l) => l.words).map((k) => row(k))));
    mount(
      h("p", { class: "crumb" }, h("a", { href: "#/" }, "← Tất cả chủ đề")),
      h("section", { class: "tu-hero slim" },
        h("h1", {}, t.emoji + " " + t.title), h("p", { class: "muted" }, t.desc),
        bar(pct(s.seen, s.total)), h("div", { class: "small muted" }, s.seen + "/" + s.total + " từ đã học · " + s.solid + " từ vững")),
      h("div", { class: "tu-lessons" }, t.lessons.map((l) => {
        const open = unlocked(t, l), d = done[l.id];
        const prev = l.words.slice(0, 5).map((k) => W(k).w).join(" · ") + (l.words.length > 5 ? " …" : "");
        const solid = l.words.filter((k) => lvOf(k) >= 3).length;
        return h("div", { class: "tu-lesson" + (open ? "" : " locked") + (d ? " done" : "") },
          h("div", { class: "tu-lesson-n" }, d ? "✓" : open ? String(l.n) : "🔒"),
          h("div", { class: "tu-lesson-body" }, h("h3", {}, "Bài " + l.n, h("span", { class: "muted small" }, " · " + l.words.length + " từ")),
            h("p", { class: "small muted" }, open ? h("span", { lang: "en" }, prev) : "Học xong bài " + (l.n - 1) + " để mở"),
            d ? h("div", { class: "small" }, "Lần trước đúng " + d.acc + "% · " + solid + "/" + l.words.length + " từ từ cấp 3 trở lên") : null),
          open ? h("a", { class: "btn" + (d ? " ghost" : ""), href: "#/l/" + l.id }, d ? "Học lại" : "Học") : null);
      })),
      all);
  }

  /* ---------- Exercise stage ---------- */
  function makeStage(title, onExit) {
    const fill = h("span", { class: "tu-prog-fill" });
    const num = h("span", { class: "tu-prog-label small muted" });
    const q = h("div", { class: "tu-q" });
    const el = h("div", { class: "tu-stage" },
      h("div", { class: "tu-stage-bar" }, btn("✕", onExit, "icon-btn", "Thoát"), h("div", { class: "tu-prog" }, fill), num),
      h("div", { class: "tu-stage-title muted small" }, title), q);
    return {
      el, q,
      set(n, total) { fill.style.width = pct(n, total) + "%"; num.textContent = n + "/" + total; },
      show(...kids) { q.replaceChildren(...kids.flat().filter(Boolean)); window.scrollTo({ top: 0 }); },
    };
  }
  function keyHandler(map) {
    const my = tok;
    const fn = (e) => {
      if (my !== tok) { document.removeEventListener("keydown", fn); return; }
      if (e.target && /^(input|textarea|select)$/i.test(e.target.tagName) && e.key !== "Enter") return;
      const f = map[e.key];
      if (f) { e.preventDefault(); f(); }
    };
    document.addEventListener("keydown", fn);
    return () => document.removeEventListener("keydown", fn);
  }
  const listenBox = (text) => h("div", { class: "tu-listen" }, btn("🔊 Nghe", () => Speech.say(text), "btn big"), btn("🐢", () => Speech.say(text, { slow: true }), "icon-btn", "Nghe chậm"));

  function mcQ(st, o) {
    return new Promise((res) => {
      let locked = false, off = null, timer = 0;
      const fb = h("div", { class: "tu-fb", hidden: true });
      const opts = o.options.map((op, i) => {
        const b = h("button", { type: "button", class: "tu-opt", onclick: () => pick(b, op) }, h("span", { class: "tu-opt-n" }, String(i + 1)), op.node);
        b._val = op.val;
        return b;
      });
      function finish(ok) { clearTimeout(timer); if (off) off(); res(ok); }
      function pick(b, op) {
        if (locked) return;
        locked = true;
        const ok = op.val === o.correct;
        b.classList.add(ok ? "ok" : "bad");
        if (!ok) opts.find((x) => x._val === o.correct).classList.add("ok");
        opts.forEach((x) => { x.disabled = true; });
        fb.hidden = false;
        fb.className = "tu-fb " + (ok ? "good" : "miss");
        fb.replaceChildren(h("div", { class: "tu-fb-title" }, ok ? "✅ Chính xác!" : "❌ Chưa đúng"), o.after || null, reveal(o.w, !o.after), btn("Tiếp →", () => finish(ok), "btn"));
        Speech.say(o.w.say);
        if (ok) { const my = tok; timer = setTimeout(() => { if (my === tok) finish(true); }, AUTO_NEXT); }
      }
      const map = { Enter: () => { if (locked) finish(fb.classList.contains("good")); } };
      opts.forEach((b, i) => { map[String(i + 1)] = () => b.click(); });
      off = keyHandler(map);
      st.show(h("div", { class: "tu-prompt" }, o.head), o.say ? listenBox(o.say) : null,
        h("div", { class: "tu-opts" + (o.cols ? " cols" : "") }, opts), fb);
      if (o.say) sayLater(o.say);
    });
  }

  function typeQ(st, o) {
    return new Promise((res) => {
      let off = null, hinted = false, locked = false, ended = false;
      const input = h("input", { type: "text", class: "tu-input", lang: "en", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", "aria-label": "Gõ từ tiếng Anh", placeholder: "Gõ từ tiếng Anh…" });
      const fb = h("div", { class: "tu-fb", hidden: true });
      const hintBox = h("div", { class: "tu-hint small muted" });
      const go = btn("Kiểm tra", submit, "btn");
      const hintBtn = btn("💡 Gợi ý", () => {
        hinted = true;
        const a = o.answers[0];
        const shown = a.split(" ").map((x) => x.slice(0, Math.min(2, x.length)) + "·".repeat(Math.max(0, x.length - 2))).join("  ");
        hintBox.textContent = "Gợi ý: " + shown + "  (" + a.replace(/\s/g, "").length + " chữ cái)";
        input.focus();
      }, "btn ghost small");
      const skip = btn("Không biết", () => finishWith(false, "skip"), "btn ghost small");
      function finish(ok) { if (ended) return; ended = true; if (off) off(); res(ok); }
      function finishWith(ok, why) {
        if (locked) return;
        locked = true;
        input.disabled = true; go.disabled = true; hintBtn.disabled = true; skip.disabled = true;
        const good = ok && !hinted;
        fb.hidden = false;
        fb.className = "tu-fb " + (good ? "good" : "miss");
        fb.replaceChildren(
          h("div", { class: "tu-fb-title" }, ok ? (hinted ? "👍 Đúng (có dùng gợi ý, sẽ ôn lại)" : "✅ Chính xác!") : why === "skip" ? "Đáp án là:" : "❌ Chưa đúng. Đáp án là:"),
          reveal(o.w), btn("Tiếp →", () => finish(good), "btn"));
        Speech.say(o.w.say);
        if (good) { const my = tok; setTimeout(() => { if (my === tok) finish(true); }, AUTO_NEXT); }
      }
      function submit() {
        if (locked || !input.value.trim()) return;
        finishWith(check(input.value, o.answers).ok, "wrong");
      }
      off = keyHandler({ Enter: () => { if (locked) finish(fb.classList.contains("good")); else submit(); } });
      st.show(h("div", { class: "tu-prompt" }, o.head), o.say ? listenBox(o.say) : null,
        input, h("div", { class: "actions" }, go, hintBtn, skip), hintBox, fb);
      setTimeout(() => input.focus(), 50);
      if (o.say) sayLater(o.say);
    });
  }

  function pairsQ(st, keys) {
    return new Promise((res) => {
      const errors = new Set();
      let sel = null, left = keys.length;
      const mk = (k, side) => {
        const w = W(k);
        const b = h("button", { type: "button", class: "tu-pair " + side, onclick: () => click(b) }, side === "l" ? label(w) : w.vi);
        b._k = k;
        return b;
      };
      const lb = shuffle(keys).map((k) => mk(k, "l")), rb = shuffle(keys).map((k) => mk(k, "r"));
      function click(b) {
        if (b.classList.contains("done")) return;
        if (b.classList.contains("l")) {
          lb.forEach((x) => x.classList.remove("sel"));
          sel = b; b.classList.add("sel");
          Speech.say(W(b._k).say);
          return;
        }
        if (!sel) { toast("Chọn một từ tiếng Anh ở cột trái trước."); return; }
        if (sel._k === b._k) {
          sel.classList.remove("sel"); sel.classList.add("done"); b.classList.add("done");
          sel = null; left--;
          if (!left) { fin.hidden = false; fin.focus(); }
        } else {
          errors.add(sel._k); errors.add(b._k);
          b.classList.add("bad"); sel.classList.add("bad");
          const a = sel;
          setTimeout(() => { b.classList.remove("bad"); a.classList.remove("bad"); }, 450);
        }
      }
      const fin = btn("Tiếp →", () => res(errors), "btn big");
      fin.hidden = true;
      st.show(h("div", { class: "tu-prompt" }, h("div", { class: "tu-cap" }, "Ghép từ với nghĩa")),
        h("div", { class: "tu-pairs" }, h("div", { class: "col" }, lb), h("div", { class: "col" }, rb)), h("div", { class: "actions center" }, fin));
    });
  }

  /* ---------- Question types ---------- */
  function distractors(w, n, get, pool) {
    const seen = new Set([fold(get(w))]);
    const out = [];
    for (const list of [pool.filter((k) => W(k).kind === w.kind), BY_KIND[w.kind] || [], ALL]) {
      for (const k of shuffle(list)) {
        if (out.length >= n) break;
        if (k === w.key) continue;
        const v = fold(get(W(k)));
        if (seen.has(v)) continue;
        seen.add(v); out.push(k);
      }
      if (out.length >= n) break;
    }
    return out;
  }
  const viOf = (w) => w.vi;
  const enOf = (w) => w.w;
  const cap = (text) => h("div", { class: "tu-cap" }, text);

  function qMeaning(st, k, pool) {
    const w = W(k);
    const opts = shuffle([k, ...distractors(w, 3, viOf, pool)]).map((x) => ({ val: x, node: h("span", {}, W(x).vi) }));
    return mcQ(st, { head: [cap("Từ này nghĩa là gì?"), emo(w), h("div", { class: "tu-big" }, label(w), " ", say(w.say, false)), ipaPos(w)], options: opts, correct: k, w });
  }
  function qReverse(st, k, pool) {
    const w = W(k);
    const opts = shuffle([k, ...distractors(w, 3, enOf, pool)]).map((x) => ({ val: x, node: label(W(x)) }));
    return mcQ(st, { head: [cap("Chọn từ tiếng Anh đúng"), emo(w), h("div", { class: "tu-big vi" }, w.vi)], options: opts, correct: k, w });
  }
  function qListen(st, k, pool) {
    const w = W(k);
    const opts = shuffle([k, ...distractors(w, 3, enOf, pool)]).map((x) => ({ val: x, node: label(W(x)) }));
    return mcQ(st, { head: cap("Nghe và chọn từ bạn nghe được"), say: w.say, options: opts, correct: k, w, cols: true });
  }
  /* Part 5 style: the example sentence with the key word blanked out. */
  function qFill(st, k, pool) {
    const w = W(k);
    const ex = shuffle(w.ex.filter(exOk))[0];
    const sentence = h("div", { class: "tu-fill", lang: "en" }, rich(ex, () => h("span", { class: "blank" }, "_____")));
    const opts = shuffle([k, ...distractors(w, 3, enOf, pool)]).map((x) => ({ val: x, node: label(W(x)) }));
    const after = h("div", { class: "tu-fill done", lang: "en" }, rich(ex), " ", say(ex, false));
    const hint = h("div", { class: "tu-sub muted" });
    const hintBtn = btn("💡 Xem nghĩa", () => { hint.textContent = "Nghĩa: " + w.vi; hintBtn.remove(); }, "btn ghost small");
    return mcQ(st, { head: [cap("Điền từ vào chỗ trống (kiểu Part 5)"), sentence, hintBtn, hint], options: opts, correct: k, w, after });
  }
  function qType(st, k) {
    const w = W(k);
    return typeQ(st, { head: [cap("Gõ từ tiếng Anh"), emo(w), h("div", { class: "tu-big vi" }, w.vi), w.pos ? h("div", { class: "tu-sub muted" }, w.pos) : null], answers: w.answers, w });
  }
  function qTypeListen(st, k) {
    const w = W(k);
    return typeQ(st, { head: cap("Nghe và gõ lại từ"), say: w.say, answers: w.answers, w });
  }
  const canSpeak = () => Speech.supported;

  async function runQueue(st, tasks, offset, total, onFirst, my) {
    const queue = tasks.slice();
    let n = offset;
    while (queue.length) {
      const t = queue.shift();
      st.set(n, total);
      const ok = await t.run(st);
      alive(my);
      if (!t.tries) { t.tries = 0; if (onFirst) onFirst(t, ok); }
      t.tries++;
      if (ok || t.tries >= 2) n++; else queue.push(t);
    }
  }

  /* ---------- Lesson ---------- */
  async function lessonPage(lid) {
    const f = lessonOf(lid);
    if (!f || !f.l) return notFound();
    const { t, l } = f;
    if (!unlocked(t, l)) { toast("Học xong bài trước để mở bài này."); location.hash = "#/t/" + t.id; return; }
    const my = tok;
    const keys = l.words.slice();
    const pool = t.lessons.flatMap((x) => x.words);
    const st = makeStage(t.emoji + " " + t.title + " · Bài " + l.n, () => { if (confirm("Thoát bài học? Tiến độ bài này sẽ không được lưu.")) location.hash = "#/t/" + t.id; });
    mount(st.el);

    let loopOn = false;
    for (let i = 0; i < keys.length; i++) {
      st.set(i, keys.length);
      await new Promise((go) => {
        const w = W(keys[i]);
        const card = h("div", { class: "tu-card" },
          emo(w), h("div", { class: "tu-big" }, label(w), " ", say(w.say)), ipaPos(w),
          h("div", { class: "tu-vi big" }, w.vi), synLine(w),
          w.note ? h("div", { class: "why" }, w.note) : null,
          exLine(w, true), tags(w));
        let off = null, loopTimer = 0;
        const stopLoop = () => clearInterval(loopTimer);
        const startLoop = () => { stopLoop(); const me = tok; loopTimer = setInterval(() => { if (me !== tok || !loopBtn.isConnected) stopLoop(); else Speech.say(w.say); }, 2500); };
        const paintLoop = () => { loopBtn.classList.toggle("on", loopOn); loopBtn.setAttribute("aria-pressed", String(loopOn)); loopBtn.textContent = loopOn ? "🔁 Đang đọc lặp" : "🔁 Đọc lặp"; };
        const loopBtn = btn("", () => {
          loopOn = !loopOn; paintLoop();
          if (loopOn) { Speech.say(w.say); startLoop(); } else { stopLoop(); Speech.stop(); }
        }, "btn ghost tu-loop");
        paintLoop();
        const next = btn(i === keys.length - 1 ? "Làm bài tập →" : "Từ tiếp →", () => { stopLoop(); off(); go(); }, "btn big");
        const prev = i ? btn("← Trước", () => { stopLoop(); off(); i -= 2; go(); }, "btn ghost") : null;
        off = keyHandler({ Enter: () => next.click(), ArrowRight: () => next.click(), ArrowLeft: () => prev && prev.click(), r: () => loopBtn.click() });
        st.show(cap("Thẻ " + (i + 1) + "/" + keys.length), card, h("div", { class: "actions center" }, loopBtn), h("div", { class: "actions center" }, prev, next));
        if (loopOn) { sayLater(w.say); startLoop(); }
        else if (settings.autoplay) sayLater(w.say);
      });
      alive(my);
    }

    const fills = keys.filter(fillable);
    const pairGroups = [];
    { const ks = shuffle(keys); while (ks.length) { let n = ks.length === 6 ? 3 : Math.min(5, ks.length); if (ks.length - n === 1) n++; pairGroups.push(ks.splice(0, n)); } }
    const total = keys.length * (canSpeak() ? 5 : 4) + fills.length;
    const stat = { n: 0, ok: 0 };
    const wrongKeys = new Set();
    const onFirst = (t_, ok) => { stat.n++; if (ok) stat.ok++; else wrongKeys.add(t_.key); };
    let at = 0;
    const round = async (tasks) => { if (!tasks.length) return; await runQueue(st, tasks, at, total, onFirst, my); at += tasks.length; };
    const mk = (fn) => (k) => ({ key: k, run: (s) => fn(s, k, pool) });
    await round(shuffle(keys).map(mk(qMeaning)));
    if (canSpeak()) await round(shuffle(keys).map(mk(qListen)));
    for (const g of pairGroups) {
      const errs = await pairsQ(st, g);
      alive(my);
      stat.n += g.length; stat.ok += g.length - errs.size; errs.forEach((k) => wrongKeys.add(k));
      at += g.length; st.set(Math.min(at, total), total);
    }
    await round(shuffle(fills).map(mk(qFill)));
    await round(shuffle(keys).map(mk(qReverse)));
    await round(shuffle(keys).map(mk(qType)));

    const fresh = learn(keys);
    wrongKeys.forEach(noteWrong);
    const acc = pct(stat.ok, stat.n);
    done[l.id] = { at: Date.now(), acc };
    saveDone();
    if (fresh) bump("n", fresh);
    const nextL = t.lessons[l.n];
    mount(h("section", { class: "tu-summary" },
      h("div", { class: "tu-big-emo" }, acc >= 85 ? "🎉" : acc >= 60 ? "👍" : "💪"),
      h("h1", {}, "Xong bài " + l.n + " · " + t.title),
      h("p", { class: "score " + (acc >= 85 ? "good" : acc >= 60 ? "mid" : "low") }, "Đúng ngay lần đầu: " + acc + "% (" + stat.ok + "/" + stat.n + ")"),
      h("p", { class: "muted" }, fresh ? "Đã thêm " + fresh + " từ vào lịch ôn. Lần ôn đầu tiên sau 10 phút." : "Các từ này đã có trong lịch ôn."),
      wrongKeys.size ? h("div", {}, h("h3", {}, "Từ cần chú ý"), h("div", { class: "tu-list" }, Array.from(wrongKeys).map((k) => row(k)))) : null,
      h("div", { class: "actions center" },
        nextL ? h("a", { class: "btn big", href: "#/l/" + nextL.id }, "Bài " + nextL.n + " →") : h("a", { class: "btn big", href: "#/t/" + t.id }, "🏁 Xong chủ đề!"),
        h("a", { class: "btn ghost", href: "#/t/" + t.id }, "Về chủ đề"), h("a", { class: "btn ghost", href: "#/" }, "Tất cả chủ đề"))));
  }

  /* ---------- Review ---------- */
  function reviewTask(k, pool) {
    const lv = lvOf(k);
    const r = Math.random();
    let fn;
    if (lv <= 1) fn = qMeaning;
    else if (lv === 2) fn = canSpeak() && r < 0.5 ? qListen : qReverse;
    else if (lv === 3) fn = fillable(k) && r < 0.65 ? qFill : qReverse;
    else if (lv === 4) fn = qType;
    else fn = canSpeak() && r < 0.5 ? qTypeListen : fillable(k) && r < 0.75 ? qFill : qType;
    return { key: k, run: (s) => fn(s, k, pool) };
  }
  async function reviewPage(mode) {
    let keys;
    if (mode === "hard") keys = hardKeys();
    else if (mode === "star") keys = starKeys();
    else keys = dueKeys();
    if (!keys.length) {
      const future = Object.keys(prog).filter((k) => D.words[k]).map((k) => prog[k].due).sort((a, b) => a - b)[0];
      mount(h("section", { class: "tu-hero slim center" }, h("div", { class: "tu-big-emo" }, "✅"),
        h("h1", {}, mode === "hard" ? "Chưa có từ khó" : mode === "star" ? "Chưa đánh dấu từ nào" : "Chưa có từ nào cần ôn"),
        h("p", { class: "muted" }, mode ? "Từ sai từ 2 lần trở lên (và chưa lên cấp 4) sẽ vào nhóm từ khó. Bấm ☆ ở sổ tay để đánh dấu từ."
          : future ? "Lượt ôn tiếp theo sau khoảng " + untilText(future - Date.now()) + "." : "Học một bài trước, rồi từ sẽ được đưa vào lịch ôn."),
        h("div", { class: "actions center" }, h("a", { class: "btn big", href: "#/" }, "Chọn chủ đề"))));
      return;
    }
    const my = tok;
    const batch = keys.slice(0, mode ? 20 : REVIEW_BATCH);
    const st = makeStage("🔁 Ôn tập", () => { if (confirm("Dừng ôn? Các câu đã trả lời vẫn được lưu.")) location.hash = "#/"; });
    mount(st.el);
    const stat = { n: 0, ok: 0 };
    const tasks = shuffle(batch).map((k) => reviewTask(k, ALL));
    await runQueue(st, tasks, 0, batch.length, (t, ok) => { stat.n++; if (ok) stat.ok++; grade(t.key, ok); bump("r"); }, my);
    const rest = mode ? 0 : dueKeys().length;
    const acc = pct(stat.ok, stat.n);
    mount(h("section", { class: "tu-summary" },
      h("div", { class: "tu-big-emo" }, "🔁"),
      h("h1", {}, "Đã ôn " + batch.length + " từ"),
      h("p", { class: "score " + (acc >= 85 ? "good" : acc >= 60 ? "mid" : "low") }, "Đúng ngay: " + acc + "% (" + stat.ok + "/" + stat.n + ")"),
      h("div", { class: "tu-list" }, batch.map((k) => row(k))),
      h("div", { class: "actions center" },
        rest ? h("a", { class: "btn big", href: "#/review" }, "Ôn tiếp (" + rest + " từ)") : null,
        h("a", { class: "btn ghost", href: "#/" }, "Trang chủ"), h("a", { class: "btn ghost", href: "#/book" }, "Xem sổ tay"))));
  }

  /* ---------- Notebook ---------- */
  const bookState = { scope: "all", sel: "due" };
  function bookPage() {
    const scoped = ALL.filter((k) => bookState.scope === "all" || W(k).toeic);
    const count = [0, 0, 0, 0, 0, 0];
    scoped.forEach((k) => count[lvOf(k)]++);
    const mx = Math.max(1, ...count.slice(1));
    const inScope = new Set(scoped);
    const sets = {
      due: { label: "Cần ôn", keys: dueKeys().filter((k) => inScope.has(k)) },
      hard: { label: "Từ khó", keys: hardKeys().filter((k) => inScope.has(k)) },
      star: { label: "Đã đánh dấu", keys: starKeys().filter((k) => inScope.has(k)) },
      l0: { label: "Chưa học", keys: scoped.filter((k) => lvOf(k) === 0) },
    };
    for (let i = 1; i <= 5; i++) sets["l" + i] = { label: LV[i], keys: scoped.filter((k) => lvOf(k) === i) };
    const cur = sets[bookState.sel] || sets.due;
    const chips = (list, key) => h("div", { class: "chips" }, list.map(([id, text]) => h("button", { type: "button", class: "chip" + (bookState[key] === id ? " on" : ""), onclick: () => { bookState[key] = id; bookPage(); } }, text)));
    const shown = cur.keys.slice(0, 150);
    mount(
      h("section", { class: "tu-hero slim" }, h("h1", {}, "📒 Sổ tay từ vựng"),
        h("p", { class: "muted" }, "Mỗi cột là một cấp nhớ. Trả lời đúng thì lên cấp, sai thì lùi 2 cấp. Bấm vào cột để xem các từ."),
        chips([["all", "Tất cả (" + ALL.length + ")"], ["toeic", "🎯 Từ bài TOEIC (" + ALL.filter((k) => W(k).toeic).length + ")"]], "scope")),
      h("div", { class: "tu-bars", role: "group", "aria-label": "Số từ theo cấp" }, [1, 2, 3, 4, 5].map((i) =>
        h("button", { type: "button", class: "tu-barcol" + (bookState.sel === "l" + i ? " on" : ""), onclick: () => { bookState.sel = "l" + i; bookPage(); } },
          h("span", { class: "tu-barnum" }, String(count[i])), h("span", { class: "tu-barfill l" + i, style: "height:" + Math.max(4, Math.round((count[i] / mx) * 100)) + "%" }), h("span", { class: "tu-barlab" }, LV[i])))),
      h("p", { class: "small muted" }, count[0] + " từ chưa học · " + sets.due.keys.length + " từ cần ôn · " + sets.hard.keys.length + " từ khó"),
      chips([["due", "🔁 Cần ôn (" + sets.due.keys.length + ")"], ["hard", "⚠️ Từ khó (" + sets.hard.keys.length + ")"], ["star", "★ Đánh dấu (" + sets.star.keys.length + ")"], ["l0", "Chưa học (" + count[0] + ")"]], "sel"),
      h("h3", {}, cur.label + " · " + cur.keys.length + " từ"),
      cur.keys.length && (bookState.sel === "hard" || bookState.sel === "star") ? h("div", { class: "actions" }, h("a", { class: "btn small", href: "#/review/" + bookState.sel }, "Ôn các từ này")) : null,
      h("div", { class: "tu-list" }, shown.length ? shown.map((k) => row(k, { topic: TOPIC_OF[k] })) : h("p", { class: "muted" }, "Chưa có từ nào ở đây."),
        cur.keys.length > 150 ? h("p", { class: "muted small" }, "Đang hiện 150 từ đầu.") : null));
  }

  /* ---------- Search ---------- */
  const searchState = { q: "", scope: "all" };
  let searchIndex = null;
  const SCOPES = [["all", "Tất cả"], ["learned", "Đã học"], ["P1", "Part 1"], ["P2", "Part 2"], ["P3", "Part 3"], ["P4", "Part 4"], ["P5", "Part 5"], ["P6", "Part 6"], ["P7", "Part 7"], ["G", "Grammar"]];
  function inScope(k, scope) {
    const w = W(k);
    if (scope === "all") return true;
    if (scope === "learned") return lvOf(k) > 0;
    if (scope === "G") return w.src.some((s) => s.startsWith("Grammar"));
    return w.src.includes("TOEIC Part " + scope.slice(1));
  }
  function searchPage() {
    if (!searchIndex) searchIndex = ALL.map((k) => { const w = W(k); return [k, fold([w.w, w.vi, w.syn || "", w.ex.join(" ").replace(/<[^>]+>/g, "")].join(" "))]; });
    const out = h("div", { class: "tu-list" });
    const info = h("p", { class: "small muted" });
    const input = h("input", { type: "search", class: "tu-input", value: searchState.q, placeholder: "Tìm từ tiếng Anh hoặc nghĩa tiếng Việt…", "aria-label": "Tìm từ" });
    const chips = h("div", { class: "chips" });
    const paint = () => {
      const q = fold(searchState.q.trim());
      chips.replaceChildren(...SCOPES.map(([id, text]) => h("button", { type: "button", class: "chip" + (searchState.scope === id ? " on" : ""), onclick: () => { searchState.scope = id; paint(); } }, text)));
      const hits = searchIndex.filter(([k, s]) => (!q || s.includes(q)) && inScope(k, searchState.scope));
      if (q) hits.sort((a, b) => (fold(W(a[0]).w).startsWith(q) ? 0 : 1) - (fold(W(b[0]).w).startsWith(q) ? 0 : 1));
      info.textContent = hits.length + " từ";
      out.replaceChildren(...hits.slice(0, 100).map(([k]) => row(k, { ex: true, topic: TOPIC_OF[k] })));
    };
    let timer = 0;
    input.addEventListener("input", () => { searchState.q = input.value; clearTimeout(timer); timer = setTimeout(paint, 120); });
    mount(h("section", { class: "tu-hero slim" }, h("h1", {}, "🔎 Tìm từ"), input, chips), info, out);
    paint();
    setTimeout(() => input.focus(), 30);
  }

  /* ---------- Settings ---------- */
  function settingsPage() {
    const accentSel = h("div", { class: "chips", role: "group", "aria-label": "Giọng đọc" }, [["us", "🇺🇸 Anh–Mỹ (US)"], ["uk", "🇬🇧 Anh–Anh (UK)"]].map(([id, text]) =>
      h("button", { type: "button", class: "chip" + (Speech.accent === id ? " on" : ""), "aria-pressed": String(Speech.accent === id), onclick: () => { setAccent(id); settingsPage(); Speech.say("Welcome to the TOEIC vocabulary room."); } }, text)));
    const voices = Speech.en;
    const voiceSel = h("select", { class: "tu-input", "aria-label": "Giọng" }, voices.length ? voices.map((v) => h("option", { value: v.voiceURI, selected: Speech.chosen && Speech.chosen.voiceURI === v.voiceURI }, v.name + " (" + v.lang + ")")) : [h("option", {}, "Không tìm thấy giọng tiếng Anh")]);
    voiceSel.addEventListener("change", () => { store.set("voice." + Speech.accent, voiceSel.value); Speech.load(); Speech.say("Your reservation is confirmed."); });
    const rate = h("input", { type: "range", min: "0.6", max: "1.2", step: "0.05", value: String(Speech.rate), "aria-label": "Tốc độ đọc" });
    rate.addEventListener("change", () => { Speech.rate = Number(rate.value); store.set("rate", Speech.rate); Speech.say("The shipment will arrive on Monday."); });
    const goal = h("select", { class: "tu-input", "aria-label": "Mục tiêu mỗi ngày" }, [5, 10, 15, 20, 30].map((n) => h("option", { value: n, selected: n === settings.goal }, n + " từ mới mỗi ngày")));
    goal.addEventListener("change", () => { settings.goal = Number(goal.value); saveSet(); toast("Đã lưu mục tiêu."); });
    const unlock = h("input", { type: "checkbox", checked: settings.unlockAll });
    unlock.addEventListener("change", () => { settings.unlockAll = unlock.checked; saveSet(); });
    const auto = h("input", { type: "checkbox", checked: settings.autoplay });
    auto.addEventListener("change", () => { settings.autoplay = auto.checked; saveSet(); });
    const file = h("input", { type: "file", accept: "application/json", hidden: true });
    file.addEventListener("change", async () => {
      try {
        const obj = JSON.parse(await file.files[0].text());
        if (!confirm("Khôi phục từ file này? Tiến độ hiện tại trên máy sẽ bị ghi đè.")) return;
        store.load(obj);
        toast("Đã khôi phục. Đang tải lại…");
        setTimeout(() => location.reload(), 700);
      } catch (e) { toast("File không hợp lệ."); }
    });
    mount(h("section", { class: "tu-hero slim" }, h("h1", {}, "⚙️ Cài đặt")),
      h("div", { class: "tu-set" },
        h("label", {}, h("span", {}, "Mục tiêu mỗi ngày"), goal),
        h("label", { class: "inline" }, unlock, h("span", {}, "Mở khoá mọi bài (không cần học theo thứ tự)")),
        h("label", { class: "inline" }, auto, h("span", {}, "Tự đọc từ khi lật thẻ")),
        h("div", { class: "tu-set-row" }, h("span", {}, "Giọng đọc"), accentSel),
        h("label", {}, h("span", {}, "Giọng cụ thể"), voiceSel),
        h("label", {}, h("span", {}, "Tốc độ đọc"), rate),
        h("p", { class: "small muted" }, "Giọng đọc lấy từ trình duyệt và hệ điều hành. Đề TOEIC có cả giọng Mỹ, Anh, Úc, Canada, nên thỉnh thoảng hãy đổi giọng để quen tai. Nếu không có giọng UK: trên iPhone vào Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói; trên Windows vào Settings → Time & language → Speech."),
        TU.Sync ? TU.Sync.panel() : null,
        h("h3", {}, "Sao lưu tiến độ"),
        h("p", { class: "small muted" }, "Nếu chưa bật đồng bộ, tiến độ chỉ nằm trên trình duyệt này. File sao lưu giúp bạn giữ một bản riêng hoặc chuyển máy."),
        h("div", { class: "actions" },
          btn("⬇ Tải file sao lưu", () => {
            const obj = {};
            Object.entries(store.dump()).forEach(([k, v]) => { if (k.startsWith("toeic.tu.")) obj[k] = v; });
            const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" })), download: "toeic-tu-vung-" + today() + ".json" });
            document.body.append(a); a.click(); a.remove();
          }, "btn ghost"),
          btn("⬆ Khôi phục", () => file.click(), "btn ghost"), file,
          btn("Xoá tiến độ", () => {
            if (!confirm("Xoá toàn bộ tiến độ học từ vựng? Không thể hoàn tác.")) return;
            ["tu.prog", "tu.done", "tu.log"].forEach((k) => store.del(k));
            prog = {}; done = {}; log = {};
            toast("Đã xoá tiến độ."); refreshBadge(); settingsPage();
          }, "btn ghost danger"))));
  }

  function notFound() {
    mount(h("section", { class: "tu-hero slim center" }, h("h1", {}, "Không tìm thấy trang này"), h("div", { class: "actions center" }, h("a", { class: "btn", href: "#/" }, "Trang chủ"))));
  }

  /* ---------- Router & chrome ---------- */
  function setAccent(a) {
    Speech.setAccent(a);
    const b = $("#t-accent");
    if (b) b.textContent = Speech.accent.toUpperCase();
  }
  async function route() {
    const my = ++tok;
    Speech.stop();
    const [a, b] = location.hash.replace(/^#\/?/, "").split("/");
    const navId = { t: "home", l: "home", review: "review", book: "book", search: "search", settings: "settings" }[a] || "home";
    document.querySelectorAll(".nav a").forEach((x) => x.classList.toggle("on", x.dataset.nav === navId));
    try {
      if (!D) {
        mount(h("p", { class: "loading" }, "Đang tải từ vựng…"));
        const r = await fetch("data/words.json?v=1", { cache: "no-cache" });
        if (!r.ok) throw new Error("words.json " + r.status);
        D = await r.json();
        ALL = [];
        for (const t of D.topics) for (const l of t.lessons) for (const k of l.words) { TOPIC_OF[k] = t.id; ALL.push(k); }
        for (const k of ALL) { D.words[k].key = k; (BY_KIND[D.words[k].kind] = BY_KIND[D.words[k].kind] || []).push(k); }
        refreshBadge();
        setInterval(refreshBadge, 30000);
      }
      if (my !== tok) return;
      if (a === "t") topicPage(b);
      else if (a === "l") await lessonPage(b);
      else if (a === "review") await reviewPage(b);
      else if (a === "book") bookPage();
      else if (a === "search") searchPage();
      else if (a === "settings") settingsPage();
      else home();
    } catch (e) {
      if (e === CANCEL) return;
      console.error(e);
      mount(h("p", { class: "loading" }, "Không tải được dữ liệu. Thử tải lại trang."));
    }
  }

  $("#t-theme").addEventListener("click", () => {
    const t = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("theme", t); } catch (e) {}
  });
  $("#t-accent").addEventListener("click", () => {
    setAccent(Speech.accent === "us" ? "uk" : "us");
    toast(Speech.accent === "us" ? "🇺🇸 Giọng Anh–Mỹ" : "🇬🇧 Giọng Anh–Anh");
    Speech.say("Good morning");
  });
  setAccent(Speech.accent);
  /* Another device changed the progress: reload it, and redraw unless a lesson is running. */
  document.addEventListener("tu-sync", () => {
    prog = store.get("tu.prog", {});
    done = store.get("tu.done", {});
    log = store.get("tu.log", {});
    Object.assign(settings, store.get("tu.set", {}));
    refreshBadge();
    if (D && !document.querySelector(".tu-stage")) route();
  });
  window.addEventListener("hashchange", route);
  route();
})();
