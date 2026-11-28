#!/usr/bin/env node
/* ==========================================================================
   build.mjs: source.json + topics.json → tu/data/words.json

   - Duplicates of a word across lessons become one entry, keeping every example.
   - "pos" such as "n. = store" is split into the part of speech and a
     paraphrase (TOEIC loves paraphrases), shown as "≈ store".
   - Each topic is cut into lessons of at most 8 words.
   Fails loudly if a word in source.json has no topic, or a topic names a word
   that does not exist.
   ========================================================================== */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const readJSON = (f, d) => (fs.existsSync(path.join(here, f)) ? JSON.parse(fs.readFileSync(path.join(here, f), "utf8")) : d);
/* extra.json: words added by hand (same fields as source.json, lesson "extra"). extract.mjs never touches it. */
const source = readJSON("source.json", []).concat(readJSON("extra.json", []));
const cfg = JSON.parse(fs.readFileSync(path.join(here, "topics.json"), "utf8"));
const LESSON_MAX = 8;

const low = (s) => s.trim().toLowerCase();
const merged = (w) => cfg.merge[low(w)] || low(w);
const slug = (s) => low(s).replace(/…/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const PART = { l01: 1, l02: 2, l03: 3, l04: 4, l05: 5, l06: 6, l07: 7 };
function srcLabel(it) {
  if (PART[it.lesson]) return "TOEIC Part " + PART[it.lesson];
  if (/^g\d/.test(it.lesson)) return "Grammar · " + it.lessonTitle.split(":")[0].trim();
  return it.lessonTitle || "Bổ sung";
}
const POS_RE = /^(n\.|v\.|adj\.|adv\.|phr\.|phrase|idiom|conj\.|noun|verb)/i;
function splitPos(pos) {
  const i = pos.indexOf("=");
  const left = (i >= 0 ? pos.slice(0, i) : pos).trim();
  const right = i >= 0 ? pos.slice(i + 1).trim() : "";
  if (left && !POS_RE.test(left)) return { pos: "", syn: "", note: pos.trim() };
  if (!left) return { pos: "", syn: right, note: "" };
  return { pos: left, syn: right, note: "" };
}
function kindOf(pos, word) {
  const p = low(pos);
  if (/^phr\. ?v/.test(p) || /^v\. phrase/.test(p)) return "pv";
  if (/^(n\.|noun)/.test(p)) return "n";
  if (/^(v\.|verb)/.test(p)) return "v";
  if (/^adj/.test(p)) return "adj";
  if (/^adv/.test(p)) return "adv";
  return /\s/.test(word) ? "phrase" : "phrase";
}
/* What the learner can type for this word. */
function answersOf(word, alt) {
  const out = new Set();
  const add = (s) => { s = s.replace(/\s+/g, " ").trim(); if (s) out.add(s); };
  const base = word.replace(/…/g, " ").replace(/\s+/g, " ").trim();
  add(base.replace(/\s*\([^)]*\)\s*/g, " "));
  if (/\((for|of|to)\)/.test(base)) add(base.replace(/[()]/g, ""));
  for (const a of alt || []) add(a);
  for (const a of Array.from(out)) {
    if (/\bsb\b/.test(a)) { add(a.replace(/\bsb\b/, "somebody")); add(a.replace(/\bsb\b/, "someone")); }
    if (/^be\s/.test(a)) add(a.replace(/^be\s+/, ""));
  }
  return Array.from(out);
}
function sayOf(it) {
  const w = it.word.replace(/\s*\([^)]*\)/g, "").replace(/…/g, "").replace(/\bsb\b/g, "somebody");
  return w.replace(/\s+/g, " ").trim();
}

/* 1. Merge duplicates. TOEIC lessons first so their meaning wins. */
const order = (it) => (it.lesson.startsWith("l") ? 0 : 1);
const items = source.slice().sort((a, b) => order(a) - order(b));
const byWord = new Map();
for (const it of items) {
  const k = merged(it.word);
  if (!byWord.has(k)) byWord.set(k, []);
  byWord.get(k).push(it);
}

/* 2. Topics. */
const used = new Map();
const problems = [];
const topics = cfg.topics.map((t) => {
  const keys = [];
  const emoji = {};
  for (const raw of t.words) {
    const [w, e] = raw.split("|");
    const k = low(w);
    if (!byWord.has(k)) { problems.push(`topic ${t.id}: "${w}" is not in source.json`); continue; }
    if (used.has(k)) { problems.push(`"${w}" is in both ${used.get(k)} and ${t.id}`); continue; }
    used.set(k, t.id);
    keys.push(k);
    if (e) emoji[k] = e;
  }
  return { t, keys, emoji };
});
for (const k of byWord.keys()) if (!used.has(k)) problems.push(`"${k}" has no topic`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

/* 3. Words. */
const words = {};
const keyOf = {};
for (const { t, keys, emoji } of topics) {
  for (const k of keys) {
    const list = byWord.get(k);
    const main = list.find((x) => low(x.word) === k) || list[0];
    const { pos, syn, note } = splitPos(main.pos);
    const ex = [];
    for (const x of list) if (x.ex && !ex.includes(x.ex)) ex.push(x.ex);
    const src = [];
    for (const x of list) { const s = srcLabel(x); if (!src.includes(s)) src.push(s); }
    let key = slug(main.word);
    while (words[key]) key += "-2";
    keyOf[k] = key;
    const w = {
      w: main.word,
      ipa: main.ipa,
      pos,
      kind: kindOf(main.pos, main.word),
      vi: main.vi,
      ex,
      src,
      say: main.say && !/^(a|an|to)\s/.test(main.say) ? main.say : sayOf(main),
      answers: answersOf(main.word, cfg.alt[k]),
    };
    if (syn) w.syn = syn;
    if (note) w.note = note;
    if (emoji[k]) w.emoji = emoji[k];
    if (list.some((x) => PART[x.lesson])) w.toeic = 1;
    if (list.some((x) => /stretch/i.test(x.block))) w.adv = 1;
    words[key] = w;
  }
}

/* 4. Lessons of at most LESSON_MAX words, sizes as even as possible. */
function chunks(a) {
  const n = Math.ceil(a.length / LESSON_MAX);
  const out = [];
  let at = 0;
  for (let i = 0; i < n; i++) {
    const size = Math.ceil((a.length - at) / (n - i));
    out.push(a.slice(at, at + size));
    at += size;
  }
  return out;
}
const outTopics = topics.map(({ t, keys }) => ({
  id: t.id,
  group: t.group,
  emoji: t.emoji,
  title: t.title,
  desc: t.desc,
  count: keys.length,
  lessons: chunks(keys.map((k) => keyOf[k])).map((ws, i) => ({ id: t.id + "-" + (i + 1), n: i + 1, words: ws })),
}));

const out = { version: 1, groups: cfg.groups, topics: outTopics, words };
const dest = path.join(root, "tu", "data", "words.json");
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out) + "\n");
const nLessons = outTopics.reduce((s, t) => s + t.lessons.length, 0);
console.log(`words.json: ${Object.keys(words).length} words, ${outTopics.length} topics, ${nLessons} lessons`);
for (const t of outTopics) console.log(`  ${t.emoji} ${t.id.padEnd(12)} ${String(t.count).padStart(3)} words · ${t.lessons.map((l) => l.words.length).join("+")}`);
