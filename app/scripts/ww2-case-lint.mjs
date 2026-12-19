#!/usr/bin/env node
/** 用例静态校验：字段完整性、id 覆盖、事件里引用的技能/牌是否存在。 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const skillCases = JSON.parse(fs.readFileSync(path.join(root, "docs/testdata/测试用例-v2.skills.json"), "utf8"));
const cardCases = JSON.parse(fs.readFileSync(path.join(root, "docs/testdata/测试用例-v2.cards.json"), "utf8"));
const skills = JSON.parse(fs.readFileSync(path.join(root, "app/packages/extension/ww2kill/src/data/skills.json"), "utf8"));
const deck = JSON.parse(fs.readFileSync(path.join(root, "app/packages/extension/ww2kill/src/data/deck.json"), "utf8"));

const skillIds = new Set(Object.keys(skills.skill).map(k => k.replace(/^ww2_/, "")));
const cardNames = new Set(deck.map(c => c[2]));
const skillNames = new Set(Object.values(skills.translate));
// 基础装备不在 deck.json 里，用例会用中文名引用
const equipAliases = new Set([
  "青龙偃月刀", "八卦阵", "的卢", "赤兔", "+1马", "-1马", "武器", "防具",
  "火箭炮", "摩托化步兵", "空降兵", "高平两用炮", "徐进弹幕", "装甲兵团", "跳岛战术", "航母作战群",
  "潜艇袭击", "火焰喷射器", "远程轰炸机", "齐格菲防线", "大西洋壁垒", "马其诺防线", "斯大林格勒防线",
  "M4谢尔曼坦克", "日本九七式坦克", "豹式坦克", "M3半履带车", "T-34坦克", "虎式坦克", "IS-3重型坦克",
]);
// 基础卡牌自带的装备技能，不在 ww2 技能表里
const baseCardSkills = new Set(["cixiong_skill", "zhuque_skill"]);

let errors = 0, warns = 0;
const err = m => { errors++; console.log("ERROR", m); };
const warn = m => { warns++; console.log("WARN ", m); };

const check = (list, kind) => {
  const seen = new Set();
  for (const c of list) {
    if (!c.id) err(`${kind}: 缺少 id`);
    if (seen.has(c.id)) err(`${kind}: 重复 id ${c.id}`);
    seen.add(c.id);
    for (const f of ["initial", "events", "final"]) {
      if (!Array.isArray(c[f]) || c[f].length === 0) err(`${kind}/${c.id}: ${f} 为空`);
    }
    if (!c.verify) warn(`${kind}/${c.id}: 缺少 verify`);
    for (const e of c.events || []) {
      for (const m of e.matchAll(/\{([^}]+)\}/g)) {
        for (const rawToken of m[1].split(/[,，、]/)) {
          const t = rawToken.trim();
          if (!t) continue;
          // 数字（伤害/张数）、花色点数（判定牌/手牌）不算技能引用
          if (/^\d+$/.test(t) || /^[♠♥♣♦]$/.test(t) || /^[♠♥♣♦]\d+$/.test(t)) continue;
          if (/^(杀|闪|救|会战|游击战|炮火覆盖|战场补给|持久战|军工动员|焦土攻势|缴获|友军攻击|谍报行动|破译|绥靖政策|战略封锁|闪电战|装甲集群)/.test(t)) continue;
          if (skillIds.has(t) || skillNames.has(t) || baseCardSkills.has(t)) continue;
          if (cardNames.has(t)) continue;
          if (equipAliases.has(t)) continue;
          warn(`${kind}/${c.id}: 事件引用未知技能/牌 {${t}}`);
        }
      }
    }
  }
};

check(skillCases.skills, "skill");
check(cardCases.cards, "card");

const have = new Set(skillCases.skills.map(c => c.id));
const missing = [...skillIds].filter(k => !have.has(k));
if (missing.length) err(`技能用例缺失: ${missing.join(" ")}`);

console.log(`\n技能用例 ${skillCases.skills.length}，卡牌用例 ${cardCases.cards.length}；errors=${errors} warns=${warns}`);
process.exit(errors ? 1 : 0);
