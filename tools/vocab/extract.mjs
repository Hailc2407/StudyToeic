#!/usr/bin/env node
/* ==========================================================================
   extract.mjs: copies every word from the "vocab" blocks of the decrypted
   lessons into tools/vocab/source.json (word, IPA, part of speech, meaning,
   example). The vocabulary page (tu/) is public, so it only takes this text;
   the book photos stay in the vault.

   Usage:
     VAULT_PASSWORD=english node tools/unvault.mjs vault /tmp/vsrc
     node tools/vocab/extract.mjs /tmp/vsrc
     node tools/vocab/build.mjs
   ========================================================================== */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src) {
  console.error("Usage: node tools/vocab/extract.mjs <decrypted-source-dir>");
  process.exit(1);
}

function* vocabBlocks(x) {
  if (Array.isArray(x)) for (const v of x) yield* vocabBlocks(v);
  else if (x && typeof x === "object") {
    if (x.type === "vocab" && Array.isArray(x.items)) yield x;
    for (const v of Object.values(x)) yield* vocabBlocks(v);
  }
}

const dir = path.join(src, "lessons");
const out = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const L = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  for (const b of vocabBlocks(L)) {
    for (const it of b.items) {
      out.push({
        lesson: L.id,
        lessonTitle: L.title,
        block: b.title || "",
        word: it.word,
        ipa: it.ipa || "",
        pos: it.pos || "",
        vi: it.vi || "",
        ex: it.ex || "",
        say: it.say || "",
      });
    }
  }
}
fs.writeFileSync(path.join(here, "source.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`source.json: ${out.length} items`);
