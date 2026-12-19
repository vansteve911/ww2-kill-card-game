import fs from "node:fs";
import path from "node:path";
const { pinyin } = await import("file://" + path.resolve("dist/node_modules/.pnpm/pinyin-pro@3.28.0/node_modules/pinyin-pro/dist/index.js"));

const DATA = path.resolve("packages/extension/ww2kill/src/data");
const skills = JSON.parse(fs.readFileSync(path.join(DATA, "skills.json"), "utf8"));
const chars = JSON.parse(fs.readFileSync(path.join(DATA, "characters.json"), "utf8"));

const py = s => pinyin(s, { toneType: "none", type: "array" }).join("").toLowerCase().replace(/[^a-z]/g, "");

const oldIds = Object.keys(skills.skill);
const base = {};
const info = {};
for (const oldId of oldIds) {
  const m = oldId.match(/^ww2_(.+)_sk\d+$/);
  if (!m) continue;
  const charId = "ww2_" + m[1];
  const charName = (chars.translate && chars.translate[charId]) || charId;
  const skillName = (skills.translate && skills.translate[oldId]) || oldId;
  base[oldId] = "ww2_" + py(skillName);
  info[oldId] = { charId, charName, skillName, charPy: py(charName) };
}

const counts = {};
for (const id of Object.keys(base)) counts[base[id]] = (counts[base[id]] || 0) + 1;

const map = {};
for (const oldId of Object.keys(base)) {
  let newId = base[oldId];
  if (counts[base[oldId]] > 1) newId = `${base[oldId]}_${info[oldId].charPy}`;
  map[oldId] = newId;
}

// 冲突检查
const rev = {};
for (const [o, n] of Object.entries(map)) {
  if (rev[n]) { console.error("CONFLICT", rev[n], o, "->", n); process.exit(1); }
  rev[n] = o;
}

fs.writeFileSync("scripts/ww2_skill_id_map.json", JSON.stringify(map, null, 2));
for (const [o, n] of Object.entries(map)) console.log(`${o} -> ${n}  (${info[o].skillName})`);
console.log("total", Object.keys(map).length);
