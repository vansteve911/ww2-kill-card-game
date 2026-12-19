/** 统一的对局文字提醒（game.log）辅助函数。 */
import { game, get } from "noname";

function nameOf(x: any): string {
	if (x == null) return "";
	if (typeof x === "string") return get.translation(x) || x;
	try {
		return get.translation(x) || String(x);
	} catch (e) {
		return String(x);
	}
}

/**
 * 「谁给了谁几张牌」。默认只记录张数，避免公开隐藏手牌。
 * @param skill 可选技能 id，用于在消息里带上技能名
 */
export function logGive(source: any, target: any, cards: any[] | any, skill?: string): void {
	const list = Array.isArray(cards) ? cards : cards ? [cards] : [];
	if (!list.length) return;
	if (skill) game.log(source, `发动【${nameOf(skill)}】，将`, list.length, "张牌交给", target);
	else game.log(source, "将", list.length, "张牌交给", target);
}

/** 记录一次判定结果和它是否生效。 */
export function logJudge(
	source: any,
	skill: string,
	target: any,
	result: any,
	success: boolean,
	cause?: any,
	extra?: string
): void {
	const card = result && result.card ? result.card : result;
	const causeText = cause ? nameOf(cause) : "效果";
	const text = success ? "有效" : "无效";
	game.log(source, `发动【${nameOf(skill)}】，判定为`, card, `，${text}：`, success ? "抵消了" : "未能抵消", causeText, "对", target, "的影响");
	if (extra) game.log(source, extra);
}

/** 记录一次牌/资源交换（不公开具体牌面）。 */
export function logSwap(source: any, target: any, skill: string): void {
	game.log(source, `发动【${nameOf(skill)}】，与`, target, "交换了一张牌");
}
