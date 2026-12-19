/** 测试用 noname 最小桩：只保留扩展装配所需的 lib/game。 */
export const lib: any = {
	groupnature: {} as Record<string, string>,
	mode: {} as Record<string, any>,
	init: {} as Record<string, any>,
	translate: {} as Record<string, any>,
};

export const game: any = {
	__groups: [] as Array<[string, string, string]>,
	__modes: [] as Array<[string, any, any]>,
	addGroup(id: string, short: string, name: string) {
		this.__groups.push([id, short, name]);
	},
	addMode(name: string, info: any, info2: any) {
		this.__modes.push([name, info, info2]);
		lib.mode[name] = { fromextension: true };
	},
	import() {
		return Promise.resolve();
	},
};

export const ui = { special: {} } as any;

const SUIT_COLOR: Record<string, string> = { spade: "black", club: "black", heart: "red", diamond: "red" };
export const get: any = {
	suit(card: any) {
		return card && (card.suit || (card.cards && card.cards[0] && card.cards[0].suit));
	},
	color(card: any) {
		if (!card) return;
		if (card.color) return card.color;
		const suit = get.suit(card);
		return suit ? SUIT_COLOR[suit] : undefined;
	},
	type(card: any) {
		return card && card.type;
	},
	translation(x: any) {
		if (typeof x === "string") return x;
		if (x && typeof x === "object") return x.name || "";
		return String(x);
	},
	attitude() {
		return 0;
	},
};
export const ai = {};
export const _status = {};
