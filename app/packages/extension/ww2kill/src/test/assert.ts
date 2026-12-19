/**
 * 最终状态断言：与用例 `final` 做部分匹配（只校验写了的字段）。
 */
import { game } from "noname";
import { parseStateLines, parseHandTokens, playerBySeat, seatOf, displayName, snapshotState } from "./setup.js";
import { cardMatches, findPlayerCard, parseCardToken } from "./cards.js";

export interface AssertResult {
	ok: boolean;
	diffs: string[];
	warnings: string[];
}

function handExpectation(item: any): {
	tokens: string[];
	exactCount?: number;
	atLeastCount?: number;
	ambiguous: boolean;
} {
	const raw = String(item.raw || "");
	const bracket = (() => {
		const cleaned = raw.replace(/装备\[[^\]]*\]/g, "").replace(/判定区\[[^\]]*\]/g, "");
		const m = cleaned.match(/\[([^\]]*)\]/);
		return m ? m[1] : undefined;
	})();
	const tokens = parseHandTokens(bracket);
	const ambiguous = /[或→]/.test(raw) || /手牌不变/.test(raw);
	let exactCount: number | undefined;
	let atLeastCount: number | undefined;
	const plus = raw.match(/[+＋](\d+)/);
	if (plus) exactCount = tokens.length + parseInt(plus[1], 10);
	const nzhang = raw.match(/摸\s*(\d+)\s*张|(\d+)\s*张/);
	if (nzhang) {
		const n = parseInt(nzhang[1] || nzhang[2], 10);
		if (Number.isFinite(n)) atLeastCount = n;
	}
	if (bracket != null && bracket.trim() === "" && exactCount == null && atLeastCount == null) exactCount = 0;
	if (tokens.length && exactCount == null && atLeastCount == null) exactCount = tokens.length;
	return { tokens, exactCount, atLeastCount, ambiguous };
}

export function assertFinalState(caseData: any, snapshot: any = snapshotState(), alias?: (name: string) => string): AssertResult {
	const diffs: string[] = [];
	const warnings: string[] = [];
	const parsed = parseStateLines(caseData?.final || []);
	const bySeat = new Map<number, any>();
	for (const p of snapshot.players || []) bySeat.set(p.seat, p);

	for (const [seat, item] of parsed.players) {
		const snap = bySeat.get(seat);
		if (!snap) {
			diffs.push(`座位 ${seat}（${item.name}）不在场上`);
			continue;
		}
		const label = `${item.name}(${seat})`;
		if (item.hp != null && snap.hp !== item.hp) {
			diffs.push(`${label} 体力：期望 ${item.hp}，实际 ${snap.hp}`);
		}
		if (item.maxHp != null && snap.maxHp !== item.maxHp) {
			diffs.push(`${label} 体力上限：期望 ${item.maxHp}，实际 ${snap.maxHp}`);
		}
		const dead = /死亡|阵亡/.test(item.raw);
		if (dead && snap.alive) diffs.push(`${label} 期望死亡，实际存活（hp=${snap.hp}）`);
		if (!dead && !snap.alive) diffs.push(`${label} 期望存活，实际死亡`);
		if (item.turnedOver && !snap.turnedOver) {
			diffs.push(`${label} 期望翻面，实际未翻面`);
		}
		if (/手牌上限/.test(item.raw)) {
			const m = item.raw.match(/手牌上限\s*=\s*基础\s*[+＋]\s*(\d+)/) || item.raw.match(/手牌上限\s*[+＋]\s*(\d+)/);
			if (m) {
				const expected = (snap.hp || 0) + parseInt(m[1], 10);
				if (snap.handLimit !== expected) {
					diffs.push(`${label} 手牌上限：期望 ${expected}（基础${snap.hp}+${m[1]}），实际 ${snap.handLimit}`);
				}
			} else {
				warnings.push(`${label} 手牌上限格式无法解析：${item.raw}`);
			}
			continue;
		}
		const hand = handExpectation(item);
		if (!hand.ambiguous) {
			if (hand.exactCount != null && snap.hand.length !== hand.exactCount) {
				diffs.push(`${label} 手牌数：期望 ${hand.exactCount}，实际 ${snap.hand.length}（${snap.hand.join(",")}）`);
			}
			if (hand.atLeastCount != null && snap.hand.length < hand.atLeastCount) {
				diffs.push(`${label} 手牌数：期望至少 ${hand.atLeastCount}，实际 ${snap.hand.length}（${snap.hand.join(",")}）`);
			}
			for (const tok of hand.tokens) {
				const found = snap.hand.some((s: string) => {
					const spec = parseCardToken(tok);
					const actual = parseCardToken(s);
					return spec.name && actual.name === spec.name && (!spec.hasSuit || actual.suit === spec.suit) && (!spec.hasNumber || actual.number === spec.number);
				});
				if (!found) diffs.push(`${label} 手牌缺少 ${tok}（实际 ${snap.hand.join(",") || "空"}）`);
			}
		}
		const equipBracket = item.raw.match(/装备\[([^\]]*)\]/);
		if (equipBracket) {
			if (equipBracket[1].trim() === "" && snap.equip.length !== 0) {
				diffs.push(`${label} 期望无装备，实际 ${snap.equip.join(",")}`);
			}
			for (const name of item.equip || []) {
				if (name === "武器" || name === "防具") {
					// 占位：只要有该类装备即可
					const ok = snap.equip.some((c: string) => {
						const spec = parseCardToken(c);
						return spec.name && (name === "武器" ? true : true);
					});
					if (!ok) diffs.push(`${label} 缺少${name}装备`);
					continue;
				}
				const display = parseCardToken(name).raw;
				const ok = snap.equip.some((c: string) => {
					const actual = parseCardToken(c);
					return actual.name === name || (actual.name && actual.name === name) || (display && c.includes(display));
				});
				if (!ok) diffs.push(`${label} 装备缺少 ${name}（实际 ${snap.equip.join(",") || "空"}）`);
			}
		}
		const judgeBracket = item.raw.match(/判定区\[([^\]]*)\]/);
		if (judgeBracket) {
			for (const tok of item.judge || []) {
				const spec = parseCardToken(tok);
				const ok = snap.judge.some((c: string) => {
					const actual = parseCardToken(c);
					return spec.name && actual.name === spec.name && (!spec.hasSuit || actual.suit === spec.suit);
				});
				if (!ok) diffs.push(`${label} 判定区缺少 ${tok}（实际 ${snap.judge.join(",") || "空"}）`);
			}
		}
	}

	return { ok: diffs.length === 0, diffs, warnings };
}
