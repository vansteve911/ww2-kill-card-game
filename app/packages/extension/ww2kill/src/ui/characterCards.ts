/**
 * 对局中的角色人物卡 / 角色介绍双卡。
 *
 * - 对局：每个 #arena .player 内覆盖一张 120×200 左右的角色卡；
 * - 角色卡状态区：姓名 + 2×2 装备格；
 * - 点击装备格 → 当前武将的「技」技能弹窗；
 * - 点击卡牌其他区域 → 角色介绍（左人物卡 + 右详情卡）。
 */
import { lib, game, get } from "noname";
import { showSkills } from "./playerSkills.js";
import { showCardDetail } from "./cardDetail.js";
import { openIdentityMarkPopover, closeIdentityMarkPopover } from "./identityMarks.js";

const EXT = "extension/ww2kill/";
const FRAME = `${EXT}image/character-ui/frame.png`;
const CARD_BACK = `${EXT}image/card/back.jpg`;
const STAR_BRIGHT = `${EXT}image/character-ui/star-bright.png`;
const STAR_DIM = `${EXT}image/character-ui/star-dim.png`;
const DETAIL_FRAME = `${EXT}image/character-ui/detail-frame.jpg`;
const PHOTO = `${EXT}image/character-photo`;
const LOGO = `${EXT}image/character-logo`;

const SUITS: Record<string, string> = {
	spade: "♠",
	heart: "♥",
	club: "♣",
	diamond: "♦",
};
const NUMBERS: Record<number, string> = { 1: "A", 11: "J", 12: "Q", 13: "K" };

const COMMON_MARKS = [
	{ key: "ww2_shendong_mark", char: "煽", name: "煽动" },
	{ key: "ww2_nixi_mark", char: "逆", name: "逆袭" },
	{ key: "ww2_tongyi_mark", char: "统", name: "统一战线" },
	{ key: "ww2_yuanmou_mark", char: "远", name: "远谋" },
	{ key: "ww2_hewei_mark", char: "围", name: "合围" },
];
const LIMITED_MARKS = [
	{ key: "ww2_zicai", char: "自", name: "自裁" },
	{ key: "ww2_jiuwang", char: "救", name: "救亡" },
	{ key: "ww2_bushu", char: "部", name: "部署" },
];


type Player = any;

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function asset(path: string): string {
	const base = typeof (lib as any).assetURL === "string" ? (lib as any).assetURL : "";
	return `${base}${path}`;
}

function charId(player: Player): string | null {
	const id = player?.name1 || player?.name || player?.dataset?.cardName;
	if (!id || !(lib.character as any)?.[id]) return null;
	return String(id);
}

function charData(id: string): any {
	return (lib.character as any)?.[id] || {};
}

function charName(id: string): string {
	return get.translation(id) || id;
}

function charTitle(id: string): string {
	const data = charData(id);
	return String(data.title || data.ww2Title || "战时人物");
}

function charCountryName(id: string): string {
	const data = charData(id);
	return String(data.countryName || {
		germany: "德国", italy: "意大利", japan: "日本", uk: "英国",
		usa: "美国", ussr: "苏联", china: "中国", france: "法国", neutral: "中立",
	}[String(data.group || "neutral")] || "中立");
}

function formatIntro(text: string): string {
	const parts = String(text || "").split(/　+/).map(s => s.trim()).filter(Boolean);
	return parts.map(s => `　　${s}`).join("\n\n");
}

function charCountry(id: string): string {
	const group = String(charData(id).group || "neutral");
	return ["germany", "italy", "japan", "uk", "usa", "ussr", "china", "france", "neutral"].includes(group)
		? group
		: "neutral";
}

function charIntro(id: string): string {
	const anyLib = lib as any;
	return String(anyLib.characterIntro?.[id] || charData(id).intro || "暂无人物简介。");
}

function skillType(info: any): string {
	if (!info) return "";
	if (info.limited) return "限定技";
	if (info.locked) return "锁定技";
	if (info.awaken) return "觉醒技";
	if (info.zhuSkill) return "主公技";
	return "";
}

function playerSkills(player: Player): { name: string; desc: string; type: string }[] {
	const id = charId(player);
	if (!id) return [];
	const own = new Set<string>(Array.isArray(charData(id).skills) ? charData(id).skills : []);
	const list: string[] = Array.from(own);
	return list
		.filter(skill => {
			if (!skill || String(skill).startsWith("_")) return false;
			const info: any = (lib.skill as any)?.[skill];
			if (!info) return false;
			// limited 技会被引擎自动标记为 mark；角色自身拥有的限定技仍应显示。
			if (info.mark && !own.has(skill)) return false;
			if (info.charlotte) return false;
			if (own.size && !own.has(skill)) return false;
			return true;
		})
		.map(skill => {
			const info: any = (lib.skill as any)?.[skill] || {};
			let desc = get.translation(skill + "_info");
			if (!desc || desc === skill + "_info") desc = info.info || info.description || "";
			return {
				name: get.translation(skill) || String(skill),
				desc: String(desc || ""),
				type: skillType(info),
			};
		})
		.filter(item => item.name && item.name !== "undefined");
}

function equipmentLabel(card: any): string {
	const suit = SUITS[get.suit(card)] || "";
	const n = Number(get.number(card));
	const num = NUMBERS[n] || (Number.isFinite(n) ? String(n) : "");
	const name = get.translation(card.name) || String(card.name || "");
	return `${suit}${num} ${name}`.trim();
}


function isAwakened(player: Player, key: string): boolean {
	return !!((player?.awakenedSkills || []) as string[]).includes(key);
}

function markCount(player: Player, key: string): number {
	try {
		return Math.max(0, Number(player?.countMark?.(key) || 0));
	} catch {
		return 0;
	}
}

function roleTag(player: Player): { text: string; gold: boolean; markable: boolean } | null {
	if ((player as any)?.ww2Intro) return null;
	const mode = String((lib.config as any)?.mode || "");
	const identity = String(player?.identity || "");
	const note = String(player?.storage?.ww2IdentityNote || "");
	// 身份局存在 zhong/fan/nei；不能只信 lib.config.mode（测试模式可能残留 axisallies）
	const isIdentityMode =
		mode === "ww2identity" ||
		mode === "identity" ||
		(game.players || []).some((p: any) => ["zhong", "fan", "nei"].includes(String(p?.identity || "")));
	if (!isIdentityMode && (mode === "axisallies" || !mode || identity === "zhu" || identity === "feng")) {
		return identity === "zhu" ? { text: "主帅", gold: true, markable: false } : { text: "前锋", gold: false, markable: false };
	}
	const isLord = !!player?.isZhu || (identity === "zhu" && !!player?.identityShown);
	const isSelf = player === game.me;
	if (isLord || isSelf || player?.identityShown) {
		if (!["zhu", "zhong", "fan", "nei"].includes(identity)) return null;
		return { text: get.translation(identity) || identity, gold: false, markable: false };
	}
	if (["zhong", "fan", "nei"].includes(note)) {
		return { text: get.translation(note) || note, gold: false, markable: true };
	}
	return { text: "？", gold: false, markable: true };
}

function renderRoleTag(card: HTMLElement, player: Player): void {
	const el = card.querySelector(".ww2-role-identity") as HTMLElement | null;
	if (!el) return;
	const tag = roleTag(player);
	if (!tag) {
		el.classList.add("hidden");
		el.classList.remove("markable", "unknown");
		el.textContent = "";
		el.removeAttribute("title");
		el.setAttribute("aria-hidden", "true");
		return;
	}
	el.classList.remove("hidden");
	el.textContent = tag.text;
	el.classList.toggle("gold", tag.gold);
	el.classList.toggle("silver", !tag.gold);
	el.classList.toggle("markable", tag.markable);
	el.classList.toggle("unknown", tag.text === "？");
	el.setAttribute("aria-label", tag.markable ? `身份标记：${tag.text}` : tag.text);
	if (tag.markable) {
		el.title = "点击标记身份";
		el.removeAttribute("aria-hidden");
	} else {
		el.removeAttribute("title");
		el.setAttribute("aria-hidden", "true");
	}
}

function hideMarkerTip(): void {
	document.getElementById("ww2-marker-tip")?.remove();
}

function setFixedViewportPos(el: HTMLElement, viewportLeft: number, viewportTop: number): void {
	const body = document.body;
	const bodyRect = body.getBoundingClientRect();
	const hasTransform = getComputedStyle(body).transform !== "none";
	if (hasTransform && body.offsetWidth > 0 && body.offsetHeight > 0) {
		const scaleX = bodyRect.width / body.offsetWidth;
		const scaleY = bodyRect.height / body.offsetHeight;
		el.style.left = `${Math.round((viewportLeft - bodyRect.left) / scaleX)}px`;
		el.style.top = `${Math.round((viewportTop - bodyRect.top) / scaleY)}px`;
	} else {
		el.style.left = `${Math.round(viewportLeft)}px`;
		el.style.top = `${Math.round(viewportTop)}px`;
	}
}

function showMarkerTip(marker: HTMLElement, text: string): void {
	hideMarkerTip();
	const tip = mk("div", "ww2-marker-tip", text);
	tip.id = "ww2-marker-tip";
	tip.style.left = "0px";
	tip.style.top = "0px";
	document.body.appendChild(tip);
	const r = marker.getBoundingClientRect();
	const tr = tip.getBoundingClientRect();
	const gap = 6;
	let left = r.right + gap;
	if (left + tr.width > window.innerWidth - 8) left = Math.max(8, r.left - tr.width - gap);
	let top = r.top + (r.height - tr.height) / 2;
	if (top + tr.height > window.innerHeight - 8) top = window.innerHeight - tr.height - 8;
	if (top < 8) top = 8;
	setFixedViewportPos(tip, left, top);
}

function makeMarker(text: string, cls: string, title: string, tip?: string | (() => string)): HTMLElement {
	const el = mk("div", `ww2-marker ${cls}`, text);
	el.title = title;
	el.addEventListener("click", event => {
		event.preventDefault();
		event.stopPropagation();
		const content = typeof tip === "function" ? tip() : tip;
		showMarkerTip(el, content || title);
	});
	el.addEventListener("pointerdown", event => event.stopPropagation());
	return el;
}

function formatYuanmouTip(player: Player): string {
	const isSelf = Boolean((game as any)?.me && player === (game as any).me);
	if (!isSelf) return "已部署「远谋」牌";
	const exp: any[] = typeof (player as any)?.getExpansions === "function" ? (player as any).getExpansions("ww2_yuanmou") || [] : [];
	if (!exp.length) return "已部署「远谋」牌";
	const suitMap: Record<string, string> = { spade: "♠", heart: "♥", club: "♣", diamond: "♦" };
	const numText = (n: number) => (n === 1 ? "A" : n === 11 ? "J" : n === 12 ? "Q" : n === 13 ? "K" : n > 0 ? String(n) : "");
	const desc = exp
		.map(c => {
			const suit = suitMap[String(get.suit(c) || "")] || "";
			const num = numText(Number(get.number(c) || 0));
			const name = String(get.translation(c.name) || c.name || "");
			return `${suit}${num}${name}`;
		})
		.join("、");
	return `已部署「远谋」牌：${desc}`;
}

function renderMarkers(card: HTMLElement, player: Player): void {
	const common = card.querySelector(".ww2-marker-common") as HTMLElement | null;
	const limited = card.querySelector(".ww2-marker-limit") as HTMLElement | null;
	if (!common || !limited) return;
	common.replaceChildren();
	limited.replaceChildren();
	for (const item of COMMON_MARKS) {
		const n = markCount(player, item.key);
		if (n <= 0) continue;
		let tip: string | (() => string) = "";
		if (item.key === "ww2_shendong_mark") tip = "受「煽动」影响，获得了额外回合";
		else if (item.key === "ww2_tongyi_mark") tip = "受「统一战线」影响，共享攻击范围";
		else if (item.key === "ww2_nixi_mark") tip = `得到 ${n} 枚「逆袭」标记`;
		else if (item.key === "ww2_yuanmou_mark") tip = () => formatYuanmouTip(player);
		else if (item.key === "ww2_hewei_mark") tip = "受到「合围」影响，与未被合围角色距离为无限大";
		common.appendChild(makeMarker(item.char, "common", `${item.name}${n > 1 ? ` ×${n}` : ""}`, tip));
	}
	for (const item of LIMITED_MARKS) {
		if (!player?.hasSkill?.(item.key) || isAwakened(player, item.key)) continue;
		limited.appendChild(makeMarker(item.char, "limit", `${item.name}（尚未发动）`, `限定技「${item.name}」尚未发动`));
	}
	common.style.display = common.childElementCount ? "flex" : "none";
	limited.style.display = limited.childElementCount ? "flex" : "none";
}

function renderStars(card: HTMLElement, player: Player): void {
	const stars = card.querySelector(".ww2-role-stars") as HTMLElement | null;
	if (!stars) return;
	const data = charData(charId(player) || "");
	const maxHp = Math.max(0, Number(player.maxHp ?? data.maxHp ?? data.hp ?? 0));
	const hp = Math.max(0, Number(player.hp ?? data.hp ?? maxHp));
	const step = 80 / 985 * 100;
	const base = 339 / 985 * 100 + ((5 - Math.min(5, maxHp)) * 40) / 985 * 100;
	const handCount = card.querySelector(".ww2-role-hand-count") as HTMLElement | null;
	if (handCount) handCount.textContent = String(Number(player?.countCards?.("h") || 0));
	const els = Array.from(stars.querySelectorAll(".ww2-star")) as HTMLImageElement[];
	// 主公/主帅体力上限+1 或技能提升上限后，补齐缺失的星标 DOM，避免体力值与上限同时少显示 1 颗。
	while (els.length < maxHp) {
		const star = mk("img", "ww2-star metal") as HTMLImageElement;
		star.alt = "";
		stars.appendChild(star);
		els.push(star);
	}
	els.forEach((star, i) => {
		star.style.display = i < maxHp ? "" : "none";
		star.style.left = `${base + i * step}%`;
		star.classList.toggle("dim", i < maxHp - hp);
		star.classList.toggle("metal", i >= maxHp - hp);
		star.src = asset(i < maxHp - hp ? STAR_DIM : STAR_BRIGHT);
	});
}

function orderedEquips(player: Player): any[] {
	const slots: any[] = [null, null, null, null];
	const index: Record<string, number> = { equip1: 0, equip2: 1, equip3: 2, equip4: 3 };
	for (const cardx of (player.getCards?.("e") || []) as any[]) {
		const i = index[String(get.subtype(cardx) || "")];
		if (i != null && !slots[i]) slots[i] = cardx;
	}
	return slots;
}

function setEquipCell(cell: HTMLButtonElement, equip: any): void {
	cell.replaceChildren();
	if (!equip) {
		cell.classList.add("empty");
		cell.disabled = true;
		cell.removeAttribute("title");
		return;
	}
	const suit = SUITS[get.suit(equip)] || "";
	const n = Number(get.number(equip));
	const rank = NUMBERS[n] || (Number.isFinite(n) ? String(n) : "");
	const label = equipmentLabel(equip);
	cell.classList.remove("empty");
	cell.disabled = false;
	cell.title = `${label}（点击查看牌面）`;
	cell.dataset.cardName = String(get.name(equip) || equip.name || "");
	const sr = mk("span", "ww2-equip-sr", `${suit}${rank}`);
	const nm = mk("span", "ww2-equip-name", get.translation(equip.name) || String(equip.name || ""));
	cell.append(sr, nm);
}

function renderDelays(card: HTMLElement, player: Player): void {
	const box = card.querySelector(".ww2-role-delays") as HTMLElement | null;
	if (!box) return;
	box.replaceChildren();
	const cards = (player.getCards?.("j") || []) as any[];
	const names: Record<string, { char: string; text: string }> = {
		lebu: { char: "绥", text: "绥靖政策：若判定结果不为红桃，跳过该角色出牌阶段" },
		bingliang: { char: "封", text: "战略封锁：若判定结果不为梅花，跳过该角色摸牌阶段" },
	};
	for (const cardx of cards) {
		const name = String(get.name(cardx));
		const item = names[name];
		if (!item) continue;
		const el = mk("div", "ww2-delay-marker", item.char);
		el.title = item.text;
		el.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			showMarkerTip(el, item.text);
		});
		el.addEventListener("pointerdown", event => event.stopPropagation());
		box.appendChild(el);
	}
	box.style.display = box.childElementCount ? "flex" : "none";
}

function makeRoleCard(player: Player, detail = false): HTMLElement {
	const id = charId(player) || "";
	const card = mk("div", `ww2-role-card${detail ? " ww2-role-card-detail" : ""}`);

	const logo = mk("div", "ww2-role-logo");
	const logoImg = mk("img");
	logoImg.alt = "";
	logoImg.src = asset(`${LOGO}/${charCountry(id)}.png`);
	logoImg.onerror = () => {
		logo.style.display = "none";
	};
	logo.appendChild(logoImg);
	card.appendChild(logo);

	const stars = mk("div", "ww2-role-stars");
	const data = charData(id);
	const maxHp = Math.max(0, Number(player.maxHp ?? data.maxHp ?? data.hp ?? 0));
	const hp = Math.max(0, Number(player.hp ?? data.hp ?? maxHp));
	for (let i = 0; i < maxHp; i++) {
		const star = mk("img", `ww2-star ${i < maxHp - hp ? "dim" : "metal"}`) as HTMLImageElement;
		star.src = i < maxHp - hp ? STAR_DIM : STAR_BRIGHT;
		star.alt = "";
		stars.appendChild(star);
	}
	card.appendChild(stars);

	const photo = mk("div", "ww2-role-photo");
	const img = mk("img");
	img.alt = charName(id);
	img.src = asset(`${PHOTO}/${id}.jpg`);
	img.onerror = () => {
		img.style.display = "none";
	};
	photo.appendChild(img);
	card.appendChild(photo);

	const status = mk("div", "ww2-role-status");
	const name = mk("div", "ww2-role-name", charName(id));

	if (detail) {
		status.appendChild(name);
		status.appendChild(mk("div", "ww2-role-divider"));
		status.appendChild(mk("div", "ww2-role-origin", `${charCountryName(id)}　${charTitle(id)}`));
	} else {
		name.classList.add("ww2-role-name-field");
		card.appendChild(name);
		const grid = mk("div", "ww2-role-equips");
		const cards = orderedEquips(player);
		for (let i = 0; i < 4; i++) {
			const cell = mk("button", "ww2-role-equip");
			cell.type = "button";
			setEquipCell(cell, cards[i]);
			cell.addEventListener("click", event => {
				event.preventDefault();
				event.stopPropagation();
				if (cell.disabled) return;
				const cardName = cell.dataset.cardName || "";
				if (cardName && showCardDetail(cardName)) return;
				showSkills(player);
			});
			cell.addEventListener("pointerdown", event => event.stopPropagation());
			grid.appendChild(cell);
		}
		status.appendChild(grid);
	}
	card.appendChild(status);

	const markers = mk("div", "ww2-role-markers");
	markers.appendChild(mk("div", "ww2-marker-column ww2-marker-common"));
	markers.appendChild(mk("div", "ww2-marker-column ww2-marker-limit"));
	card.appendChild(markers);
	const delays = mk("div", "ww2-role-delays");
	card.appendChild(delays);

	const identity = mk("div", "ww2-role-identity");
	identity.setAttribute("aria-hidden", "true");
	if (!detail) {
		identity.addEventListener("pointerdown", event => {
			if (!identity.classList.contains("markable")) return;
			event.stopPropagation();
		});
		identity.addEventListener("click", event => {
			if (!identity.classList.contains("markable")) return;
			event.preventDefault();
			event.stopPropagation();
			hideMarkerTip();
			openIdentityMarkPopover(identity, player, () => renderRoleTag(card, player));
		});
	}
	card.appendChild(identity);

	const frame = mk("img", "ww2-role-frame");
	frame.src = asset(FRAME);
	frame.alt = "";
	frame.draggable = false;
	card.appendChild(frame);

	if (!detail) {
		const skillTag = mk("button", "ww2-role-skill-tag", "技");
		skillTag.type = "button";
		skillTag.title = "查看技能与角色介绍";
		skillTag.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			showCharacterDetail(player);
		});
		skillTag.addEventListener("pointerdown", event => event.stopPropagation());
		card.appendChild(skillTag);
	}
	if (!detail) {
		const handCount = mk("div", "ww2-role-hand-count");
		handCount.title = "手牌数";
		handCount.addEventListener("click", event => {
			event.preventDefault();
			event.stopPropagation();
			showMarkerTip(handCount, `手牌数${handCount.textContent || "0"}`);
		});
		handCount.addEventListener("pointerdown", event => event.stopPropagation());
		card.appendChild(handCount);

		card.appendChild(mk("div", "ww2-role-state-stamp ww2-role-dead-stamp", "死亡"));
		card.appendChild(mk("div", "ww2-role-state-stamp ww2-role-turned-stamp", "翻面"));
	}

	renderStars(card, player);
	renderMarkers(card, player);
	renderDelays(card, player);
	renderRoleTag(card, player);

	return card;
}

function ensurePlayerCard(player: Player): void {
	if (!player || player.nodeType !== 1) return;
	const id = charId(player);
	if (!id) return;
	player.classList.add("ww2-role-host");
	let card = player.querySelector(":scope > .ww2-role-card") as HTMLElement | null;
	if (!card) {
		card = makeRoleCard(player, false);
		player.appendChild(card);
	}
	// 状态刷新：装备变化 / 技能变化后，装备格与文字要更新。
	const grid = card.querySelector(".ww2-role-equips");
	const name = card.querySelector(".ww2-role-name");
	if (name && name.textContent !== charName(id)) name.textContent = charName(id);
	renderStars(card, player);
	renderMarkers(card, player);
	renderDelays(card, player);
	renderRoleTag(card, player);
	const cards = orderedEquips(player);
	if (grid) {
		const cells = Array.from(grid.querySelectorAll(".ww2-role-equip")) as HTMLButtonElement[];
		for (let i = 0; i < 4; i++) {
			const cell = cells[i];
			if (!cell) continue;
			setEquipCell(cell, cards[i]);
		}
	}
}

function ensureCards(): void {
	if (typeof document === "undefined") return;
	for (const player of Array.from(document.querySelectorAll("#arena .player")) as Player[]) {
		ensurePlayerCard(player);
	}
}

function closeCharacterDetail(): void {
	document.getElementById("ww2-char-detail-modal")?.remove();
}

export function showCharacterDetail(player: Player): void {
	const id = charId(player);
	if (!id) return;
	closeCharacterDetail();

	const modal = mk("div");
	modal.id = "ww2-char-detail-modal";
	modal.setAttribute("role", "dialog");
	modal.setAttribute("aria-modal", "true");

	const wrap = mk("div", "ww2-dual");
	const left = mk("div", "ww2-dual-card ww2-dual-role");
	left.appendChild(makeRoleCard(player, true));

	const right = mk("div", "ww2-dual-card ww2-dual-info");
	right.style.backgroundImage = `url("${asset(DETAIL_FRAME)}")`;
	const content = mk("div", "ww2-detail-content");

	const skillsBox = mk("div", "ww2-detail-skills");
	const skills = playerSkills(player);
	const heading = mk("div", "ww2-detail-heading", "角色技能");
	skillsBox.appendChild(heading);
	if (!skills.length) {
		skillsBox.appendChild(mk("div", "ww2-detail-empty", "暂无公开技能"));
	} else {
		for (const skill of skills) {
			const row = mk("div", "ww2-detail-skill");
			const line = mk("div", "ww2-skill-line");
			const nm = mk("span", "ww2-skill-name", `【${skill.name}】`);
			line.appendChild(nm);
			if (skill.type) line.appendChild(mk("span", "ww2-skill-type", skill.type));
			row.appendChild(line);
			if (skill.desc) row.appendChild(mk("div", "ww2-skill-desc", skill.desc));
			skillsBox.appendChild(row);
		}
	}
	content.appendChild(skillsBox);

	const bio = mk("div", "ww2-detail-bio");
	bio.appendChild(mk("div", "ww2-detail-heading", "人物简介"));
	bio.appendChild(mk("div", "ww2-detail-bio-text", formatIntro(charIntro(id))));
	content.appendChild(bio);
	right.appendChild(content);

	wrap.appendChild(left);
	wrap.appendChild(right);
	modal.appendChild(wrap);

	const close = mk("button", "ww2-char-detail-close");
	close.type = "button";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭角色介绍");
	close.onclick = closeCharacterDetail;
	modal.appendChild(close);

	modal.addEventListener("click", event => {
		const target = event.target as HTMLElement | null;
		if (!target || !target.closest(".ww2-dual-card, .ww2-char-detail-close")) {
			closeCharacterDetail();
		}
	});
	document.body.appendChild(modal);
}

/** 按武将 ID 直接打开角色双卡详情（选将界面「查看技能」与档案馆通用）。 */
export function showCharacterDetailById(id: string): void {
	const data = (lib.character as any)?.[id];
	if (!data) return;
	const player = {
		name: id,
		name1: id,
		maxHp: Number(data.maxHp ?? data.hp ?? 3),
		hp: Number(data.hp ?? data.maxHp ?? 3),
		skills: Array.isArray(data.skills) ? data.skills.slice() : [],
		ww2Intro: true,
		getCards: () => [],
		getSkills: () => (Array.isArray(data.skills) ? data.skills.slice() : []),
		countCards: () => 0,
		countMark: () => 0,
	};
	showCharacterDetail(player);
}

/** 入口「角色介绍」用：不带对局状态的详情角色卡，点击打开技能+人物简介。 */
export function makeIntroCard(id: string): HTMLElement | null {
	const data = (lib.character as any)?.[id];
	if (!data) return null;
	const player = {
		name: id,
		name1: id,
		maxHp: Number(data.maxHp ?? data.hp ?? 3),
		hp: Number(data.hp ?? data.maxHp ?? 3),
		skills: Array.isArray(data.skills) ? data.skills.slice() : [],
		ww2Intro: true,
		getCards: () => [],
		getSkills: () => (Array.isArray(data.skills) ? data.skills.slice() : []),
		countCards: () => 0,
		countMark: () => 0,
	};
	const card = mk("div", "ww2-intro-card");
	card.dataset.charId = id;
	card.appendChild(makeRoleCard(player, true));
	// 介绍卡不应显示对局中的主帅/前锋标签。
	card.querySelector(".ww2-role-identity")?.remove();
	card.addEventListener("click", event => {
		event.preventDefault();
		event.stopPropagation();
		showCharacterDetail(player);
	});
	return card;
}

function installStyle(): void {
	if (document.getElementById("ww2-role-card-style")) return;
	const style = mk("style");
	style.id = "ww2-role-card-style";
	style.textContent = `
		#arena .player.ww2-role-host > .avatar,
		#arena .player.ww2-role-host > .avatar2,
		#arena .player.ww2-role-host > .name,
		#arena .player.ww2-role-host > .name2,
		#arena .player.ww2-role-host > .equips,
		#arena .player.ww2-role-host > .hp,
		#arena .player.ww2-role-host > .ww2-skill-btn {
			display: none !important;
		}
		#arena .player.ww2-role-host > .identity,
		#arena .player.ww2-role-host > .marks,
		#arena .player.ww2-role-host > .judges,
		#arena .player.ww2-role-host > .damage {
			z-index: 20 !important;
		}
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card {
			filter: grayscale(1);
			opacity: .58;
		}
		.ww2-role-card {
			position: absolute;
			top: 0;
			left: 0;
			width: 100%;
			height: auto;
			aspect-ratio: 900 / 1398;
			z-index: 2;
			overflow: hidden;
			background: #171411;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			cursor: pointer;
			user-select: none;
			border-radius: 6px;
			box-shadow: 0 2px 8px #0008;
		}
		.ww2-role-frame {
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			z-index: 4;
			pointer-events: none;
			display: block;
		}
		.ww2-role-logo {
			position: absolute;
			left: 6.1%;
			top: 3.2%;
			width: 20%;
			aspect-ratio: 1;
			z-index: 1;
			border-radius: 50%;
			overflow: hidden;
		}
		.ww2-role-logo img {
			width: 100%;
			height: 100%;
			object-fit: cover;
			display: block;
		}
		.ww2-role-star-band {
			position: absolute;
			left: 34.44%;
			top: 3.22%;
			width: 50%;
			height: 6.8%;
			z-index: 1;
			pointer-events: none;
			display: block;
		}
		.ww2-role-stars {
			position: absolute;
			left: 36%;
			right: auto;
			top: 2.2%;
			width: 46%;
			height: 8.5%;
			z-index: 1;
			display: flex;
			align-items: center;
			justify-content: flex-end;
			gap: 1.2%;
			pointer-events: none;
		}
		.ww2-star {
			display: block;
			flex: 0 1 auto;
			width: 8.5%;
			height: auto;
			min-width: 0;
		}
		.ww2-role-photo {
			position: absolute;
			left: 20%;
			top: 10%;
			width: 60%;
			aspect-ratio: 3 / 4;
			z-index: 1;
			overflow: hidden;
			background: #d8c5a4;
		}
		.ww2-role-photo img {
			width: 100%;
			height: 100%;
			display: block;
			object-fit: cover;
			filter: grayscale(1) sepia(.14) contrast(1.04) brightness(1.02);
		}
		.ww2-role-status {
			position: absolute;
			left: 11%;
			right: 11%;
			top: 67%;
			bottom: 6%;
			z-index: 6;
			display: flex;
			flex-direction: column;
			align-items: stretch;
			min-height: 0;
			border-top: 1px solid rgba(91, 61, 38, .55);
			padding-top: 2px;
		}
		.ww2-role-name, .ww2-role-title, .ww2-role-equips { position: relative !important; }
		#ww2-char-detail-modal .ww2-detail-skills,
		#ww2-char-detail-modal .ww2-detail-skill,
		#ww2-char-detail-modal .ww2-skill-desc,
		#ww2-char-detail-modal .ww2-detail-bio,
		#ww2-char-detail-modal .ww2-detail-bio-text,
		#ww2-char-detail-modal .ww2-detail-heading {
			position: relative !important;
			display: block !important;
			width: 100% !important;
			max-width: none !important;
			float: none !important;
		}
		#ww2-char-detail-modal .ww2-skill-line {
			position: relative !important;
			display: flex !important;
			width: 100% !important;
			max-width: none !important;
		}
		.ww2-role-name {
			flex: 0 0 auto;
			text-align: center;
			color: #2b1e14;
			font-weight: 900;
			font-size: 12px;
			line-height: 1.15;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			letter-spacing: .03em;
		}
		.ww2-role-title {
			flex: 0 0 auto;
			margin-top: 2px;
			text-align: center;
			color: #6b4d31;
			font-size: 9px;
			line-height: 1.2;
			font-weight: 700;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.ww2-role-equips {
			flex: 1 1 auto;
			display: grid;
			grid-template-columns: 1fr 1fr;
			grid-template-rows: 1fr 1fr;
			gap: 2px;
			margin-top: 2px;
			min-height: 0;
		}
		.ww2-role-equip {
			min-width: 0;
			min-height: 0;
			overflow: hidden;
			padding: 1px;
			background: rgba(241, 227, 204, .58);
			border: 1px solid rgba(91, 61, 38, .65);
			border-radius: 2px;
			color: #2e2117;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			font-size: 7px;
			line-height: 1.05;
			text-align: center;
			cursor: pointer;
			white-space: nowrap;
			text-overflow: ellipsis;
		}
		.ww2-role-equip:hover {
			background: rgba(255, 240, 210, .92);
			border-color: #9a3b2f;
		}
		.ww2-role-equip.empty {
			opacity: .5;
			cursor: default;
			border-style: dashed;
			background: rgba(241, 227, 204, .18);
		}
		.ww2-role-equip:disabled { cursor: default; }

		#ww2-char-detail-modal {
			position: fixed;
			inset: 0;
			z-index: 100020;
			display: flex;
			align-items: center;
			justify-content: center;
			padding: 16px;
			box-sizing: border-box;
			background: rgba(0, 0, 0, .78);
		}
		.ww2-dual {
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 18px;
			max-width: 94vw;
			max-height: 92vh;
		}
		/* 详情卡基类：宽高比固定，宽由 aspect-ratio 自动算。
		   要整体放大/缩小，只改下面的 height，不要单独改 width。 */
		.ww2-dual-card {
			position: relative;
			height: min(84vh, 620px);
			aspect-ratio: 900 / 1398;
			flex: 0 0 auto;
			background-size: 100% 100%;
			background-repeat: no-repeat;
			box-shadow: 0 8px 28px #000a;
			border-radius: 4px;
		}
		.ww2-dual-role { overflow: hidden; }
		.ww2-dual-role .ww2-role-card {
			border-radius: 4px;
			box-shadow: none;
			cursor: default;
		}
		.ww2-dual-role .ww2-role-logo {
			left: 6.1%;
			top: 3.2%;
			width: 20%;
		}
		.ww2-dual-role .ww2-role-photo {
			left: 20%;
			top: 10%;
			width: 60%;
		}
		.ww2-dual-role .ww2-role-status {
			left: 11%;
			right: 11%;
			top: 67%;
			bottom: 6%;
			justify-content: flex-start;
			padding-top: 2%;
		}
		.ww2-dual-role .ww2-role-stars { height: 7%; }
		.ww2-dual-role .ww2-star { width: 8.5%; }
		.ww2-dual-role .ww2-role-name {
			font-size: 30px;
			line-height: 1.1;
		}
		.ww2-dual-role .ww2-role-title {
			margin-top: 8px;
			font-size: 19px;
			line-height: 1.25;
		}
		.ww2-dual-info {
			background-image: url("${asset(DETAIL_FRAME)}");
		}
		.ww2-detail-content {
			position: absolute;
			left: 8.5%;
			right: 8.5%;
			top: 9%;
			bottom: 9%;
			overflow-y: auto;
			overflow-x: hidden;
			scrollbar-width: thin;
			scrollbar-color: #7b5a36 transparent;
			color: #2d2117;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			padding: 0;
			overscroll-behavior: contain;
		}
		.ww2-detail-content::-webkit-scrollbar { width: 6px; }
		.ww2-detail-content::-webkit-scrollbar-track { background: rgba(93, 65, 39, .18); border-radius: 3px; }
		.ww2-detail-content::-webkit-scrollbar-thumb { background: #7b5a36; border-radius: 3px; }
		.ww2-detail-heading {
			font-weight: 900;
			font-size: 13px;
			letter-spacing: .12em;
			color: #6b2f28;
			border-bottom: 1px solid rgba(107, 47, 40, .35);
			padding-bottom: 3px;
			margin-bottom: 6px;
		}
		.ww2-detail-skills {
			min-height: 33.333%;
			box-sizing: border-box;
			padding-bottom: 8px;
			border-bottom: 1px solid rgba(107, 47, 40, .28);
		}
		.ww2-detail-bio {
			min-height: 66.666%;
			box-sizing: border-box;
			padding-top: 8px;
			padding-bottom: 5.5em !important;
		}
		.ww2-detail-skill { margin: 0 0 7px; }
		.ww2-skill-line { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
		.ww2-skill-name { font-weight: 900; font-size: 15px; color: #2b1e14; }
		.ww2-skill-type { font-weight: 900; font-size: 11px; color: #8d3027; }
		.ww2-skill-desc { margin-top: 2px; font-size: 11.5px; line-height: 1.55; color: #4b3928; }
		.ww2-detail-bio-text { font-size: 11.5px; line-height: 1.65; color: #4b3928; white-space: pre-wrap; }
		.ww2-detail-empty { font-size: 12px; color: #7e6a51; }
		/* 关闭按钮是 fixed，与档案馆关闭按钮（btn-close.png）样式完全一致。 */
		.ww2-char-detail-close {
			position: fixed !important;
			top: max(14px, env(safe-area-inset-top)) !important;
			right: max(16px, env(safe-area-inset-right)) !important;
			z-index: 100021 !important;
			width: clamp(36px, 4.5vh, 46px) !important;
			height: clamp(36px, 4.5vh, 46px) !important;
			padding: 0 !important;
			margin: 0 !important;
			border: 0 !important;
			border-radius: 50% !important;
			background: url("${asset("extension/ww2kill/image/ui/btn-close.png")}") center / 100% 100% no-repeat !important;
			background-color: transparent !important;
			box-shadow: none !important;
			cursor: pointer;
			filter: drop-shadow(0 2px 6px rgba(0, 0, 0, .75));
			transition: filter .15s ease, transform .12s ease;
		}
		.ww2-char-detail-close:hover { filter: brightness(1.18) drop-shadow(0 0 10px rgba(255, 200, 120, .6)); }
		.ww2-char-detail-close:active { transform: scale(.93) !important; }
		/* 移动端详情卡：高度按视口铺满；想再放大就减小这里的 8px 余量，
		   例如 calc(100vh - 0px)，但会贴屏幕上下边。 */
		@media (max-width: 1000px), (max-height: 600px) {
			#ww2-char-detail-modal { padding: 4px !important; }
			.ww2-dual { gap: 8px !important; width: 100vw !important; height: 100vh !important;
				max-width: 100vw !important; max-height: 100vh !important; padding: 0 6px !important; }
			.ww2-dual-card { height: calc(100vh - 8px) !important; max-height: none !important; }
			.ww2-dual-role .ww2-role-status { padding-top: 6% !important; }
			.ww2-detail-content { left: 8% !important; right: 8% !important; top: 7% !important; bottom: 7% !important;
				font-size: 14px !important; }
			.ww2-detail-heading { font-size: 15px !important; }
			.ww2-skill-name { font-size: 17px !important; }
			.ww2-skill-type { font-size: 13px !important; }
			.ww2-skill-desc { font-size: 14px !important; line-height: 1.7 !important; }
			.ww2-detail-bio-text { font-size: 14px !important; line-height: 1.85 !important; }
		}
		@media (max-width: 760px), (max-height: 520px) {
			.ww2-dual { gap: 8px; }
			.ww2-dual-card { height: calc(100vh - 8px) !important; }
			.ww2-dual-role .ww2-role-stars { height: 7%; }
			.ww2-dual-role .ww2-star { width: 8.5%; }
			.ww2-dual-role .ww2-role-name { font-size: 23px; }
			.ww2-dual-role .ww2-role-title { font-size: 15px; }
		}
	`;
	document.head.appendChild(style);
}


function installStyleV2(): void {
	if (document.getElementById("ww2-role-card-style-v2")) return;
	const style = mk("style");
	style.id = "ww2-role-card-style-v2";
	style.textContent = `
		#arena .player.ww2-role-host { overflow: visible !important; }
		#arena .player.ww2-role-host > .identity,
		#arena .player.ww2-role-host > .marks {
			display: none !important;
		}
		.ww2-role-card {
			aspect-ratio: 985 / 1597 !important;
			background: transparent !important;
			overflow: visible !important;
			border-radius: 0 !important;
			box-shadow: none !important;
		}
		.ww2-role-frame { z-index: 4 !important; }
		.ww2-role-logo {
			left: 0 !important;
			top: 0 !important;
			width: 30.46% !important;
			aspect-ratio: 1 !important;
			z-index: 9 !important;
			border-radius: 0 !important;
			overflow: visible !important;
			background: transparent !important;
		}
		.ww2-role-logo img { object-fit: contain !important; }
		.ww2-role-stars {
			position: absolute !important;
			inset: 0 !important;
			width: auto !important;
			height: auto !important;
			display: block !important;
			z-index: 7 !important;
			pointer-events: none;
		}
		.ww2-star {
			position: absolute !important;
			top: 2.5% !important;
			width: 7.92% !important;
			height: auto !important;
			margin: 0 !important;
		}
		.ww2-role-photo {
			left: 12.99% !important;
			top: 8.58% !important;
			width: 74.11% !important;
			height: 57.29% !important;
			aspect-ratio: auto !important;
			z-index: 1 !important;
			background: transparent !important;
			border: 0 !important;
			box-shadow: none !important;
		}
		.ww2-role-photo img { filter: none !important; }
		.ww2-role-status {
			left: 8% !important;
			right: 8% !important;
			top: 66.2% !important;
			bottom: 4% !important;
			z-index: 6 !important;
			border-top: 0 !important;
			padding: 4% 0 0 !important;
			display: flex !important;
			flex-direction: column !important;
			justify-content: flex-start !important;
			min-height: 0 !important;
		}
		.ww2-role-name {
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 12px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			letter-spacing: 0 !important;
			text-align: center !important;
			color: #211810 !important;
			flex: 0 0 auto !important;
			overflow: hidden !important;
			text-overflow: ellipsis !important;
			white-space: nowrap !important;
		}
		.ww2-role-divider {
			height: 1px !important;
			margin: 3px 0 2px !important;
			background: rgba(91, 61, 38, .8) !important;
			flex: 0 0 auto !important;
		}
		.ww2-role-title {
			margin-top: 4px !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 9px !important;
			line-height: 1.2 !important;
			font-weight: 700 !important;
			text-align: center !important;
			color: #6b4d31 !important;
			overflow: hidden !important;
			text-overflow: ellipsis !important;
			white-space: nowrap !important;
		}
		.ww2-role-equips {
			flex: 1 1 auto !important;
			display: flex !important;
			flex-direction: column !important;
			gap: 1px !important;
			margin-top: 2px !important;
			min-height: 0 !important;
		}
		.ww2-role-equip {
			min-width: 0 !important;
			min-height: 0 !important;
			overflow: hidden !important;
			padding: 0 !important;
			background: transparent !important;
			border: 0 !important;
			border-radius: 0 !important;
			color: #2f2116 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 6px !important;
			line-height: 1.05 !important;
			font-weight: 400 !important;
			text-align: left !important;
			cursor: pointer !important;
			white-space: nowrap !important;
			display: block !important;
			flex: 1 1 0 !important;
		}
		.ww2-role-equip:hover { color: #8d201c !important; }
		.ww2-equip-sr { color: #8d201c !important; }
		.ww2-equip-name {
			display: inline !important;
			white-space: nowrap !important;
			overflow: visible !important;
			text-overflow: clip !important;
			word-break: normal !important;
			overflow-wrap: normal !important;
		}
		.ww2-role-equip.empty, .ww2-role-equip:disabled {
			visibility: hidden !important;
			background: transparent !important;
			border: 0 !important;
			cursor: default !important;
		}
		.ww2-role-identity {
			position: absolute !important;
			right: -5px !important;
			top: 8.9% !important;
			width: 20px !important;
			height: 42px !important;
			z-index: 10 !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			writing-mode: vertical-rl !important;
			text-orientation: upright !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 10px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			letter-spacing: 1px !important;
			color: #e8ecf2 !important;
			background: rgba(26, 23, 19, .96) !important;
			border: 1px solid #b9945b !important;
			border-radius: 3px !important;
			box-shadow: 0 1px 4px #000a, inset 0 0 0 1px rgba(112, 86, 54, .9) !important;
			pointer-events: none !important;
			text-shadow: 0 0 3px rgba(215, 222, 234, .9), 0 0 6px rgba(215, 222, 234, .55) !important;
		}
		.ww2-role-identity.hidden { display: none !important; }
		.ww2-role-identity.unknown {
			letter-spacing: 0 !important;
			font-size: 13px !important;
		}
		.ww2-role-identity.markable {
			pointer-events: auto !important;
			cursor: pointer !important;
		}
		.ww2-role-identity.markable:hover {
			background: #3d2c20 !important;
			border-color: #f0ca7d !important;
			color: #fff4cf !important;
			box-shadow: 0 0 8px rgba(240, 202, 125, .65), inset 0 0 0 1px rgba(178, 138, 82, .95) !important;
		}
		.ww2-role-identity.gold {
			color: #f5dba4 !important;
			text-shadow: 0 0 3px rgba(255, 190, 74, .95), 0 0 7px rgba(255, 190, 74, .7) !important;
		}
		.ww2-role-markers { position: absolute !important; inset: 0 !important; z-index: 8 !important; pointer-events: none !important; }
		.ww2-marker-column {
			position: absolute !important;
			width: 11% !important;
			display: flex !important;
			flex-direction: column !important;
			gap: 2px !important;
			pointer-events: none !important;
		}
		.ww2-marker-common { left: 1.6% !important; top: 19.3% !important; }
		.ww2-marker-limit { left: .4% !important; top: 68.9% !important; }
		.ww2-marker {
			width: 100% !important;
			aspect-ratio: 1 !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			box-sizing: border-box !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 9px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			border: 1px solid #b9945b !important;
			border-radius: 2px !important;
			background: rgba(29, 26, 21, .96) !important;
			color: #e9d09c !important;
			box-shadow: inset 0 0 0 1px rgba(105, 82, 50, .85), 0 1px 3px #0008 !important;
		}
		.ww2-marker.limit {
			background: rgba(103, 27, 23, .97) !important;
			color: #f5e4c4 !important;
		}
		/* PC / 平板详情卡最终尺寸（覆盖上面的基类）。
		   放大卡牌比例：只改这里的 height，例如 min(90vh, 730px)；
		   width 由 aspect-ratio: 985/1597 自动计算，不要手写 width。
		   改大后注意右上角 fixed 关闭按钮可能压住卡角，可同时减小 height 或给弹层留 padding。 */
		.ww2-dual-card { aspect-ratio: 985 / 1597 !important; height: min(90vh, 730px) !important; }
		.ww2-dual-role { overflow: visible !important; }
		.ww2-dual-role .ww2-role-logo { left: 0 !important; top: 0 !important; width: 30.46% !important; }
		.ww2-dual-role .ww2-role-photo { left: 12.99% !important; top: 8.58% !important; width: 74.11% !important; height: 57.29% !important; }
		/* 角色介绍预览卡与点开后的详情卡统一排版：按卡宽比例缩放、垂直居中、加粗、无外发光、无分割线 */
		.ww2-role-card-detail {
			container-type: inline-size;
		}
		.ww2-role-card-detail .ww2-role-status,
		.ww2-dual-role .ww2-role-status {
			position: absolute !important;
			left: 8% !important;
			right: 8% !important;
			top: 66.2% !important;
			bottom: 5% !important;
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			justify-content: center !important;
			gap: 5.5% !important;
			padding: 0 !important;
			border-top: 0 !important;
		}
		.ww2-role-card-detail .ww2-role-divider,
		.ww2-dual-role .ww2-role-divider {
			display: none !important;
		}
		.ww2-role-card-detail .ww2-role-name,
		.ww2-dual-role .ww2-role-name {
			position: relative !important;
			top: auto !important;
			left: auto !important;
			right: auto !important;
			display: block !important;
			width: 100% !important;
			margin: 0 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 11.2cqw !important;
			line-height: 1.15 !important;
			font-weight: 900 !important;
			letter-spacing: .04em !important;
			text-align: center !important;
			color: #1f160e !important;
			text-shadow: none !important;
			white-space: nowrap !important;
			overflow: hidden !important;
			text-overflow: ellipsis !important;
		}
		.ww2-role-card-detail .ww2-role-origin,
		.ww2-dual-role .ww2-role-origin {
			position: relative !important;
			top: auto !important;
			left: auto !important;
			right: auto !important;
			display: block !important;
			width: 100% !important;
			flex: 0 0 auto !important;
			clear: both !important;
			margin: 0 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 6.2cqw !important;
			line-height: 1.25 !important;
			font-weight: 800 !important;
			letter-spacing: .02em !important;
			text-align: center !important;
			color: #4f3823 !important;
			text-shadow: none !important;
			white-space: nowrap !important;
			overflow: hidden !important;
			text-overflow: ellipsis !important;
		}
		.ww2-detail-content {
			left: 10% !important;
			right: 10% !important;
			top: 10% !important;
			bottom: 10% !important;
			font-size: 16px !important;
		}
		.ww2-detail-heading { font-size: 19px !important; }
		.ww2-skill-name { font-size: 21px !important; }
		.ww2-skill-type { font-size: 15px !important; }
		.ww2-skill-desc { font-size: 16px !important; line-height: 1.72 !important; }
		.ww2-detail-bio-text { font-size: 16px !important; line-height: 1.8 !important; }
		.ww2-dual-role .ww2-role-identity { width: 34px !important; height: 70px !important; right: -7px !important; font-size: 17px !important; letter-spacing: 2px !important; }
		.ww2-dual-role .ww2-marker-column { width: 10% !important; gap: 4px !important; }
		.ww2-dual-role .ww2-marker { font-size: 24px !important; }
		.ww2-dual-role .ww2-role-markers { display: none !important; }
		#arena .player.ww2-role-host {
			transform: translate(-40px, 4px) scale(1.5) !important;
			transform-origin: top left !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card {
			transform: none !important;
			left: 0 !important;
			top: 0 !important;
			width: 100% !important;
			height: 100% !important;
			cursor: default !important;
		}
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card {
			filter: none !important;
			opacity: 1 !important;
		}
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-photo,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-frame,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-logo,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-status,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-markers,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-identity,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-delays,
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-skill-tag {
			filter: grayscale(1) brightness(.72) !important;
		}
		#arena .player.ww2-role-host.ww2-acted > .ww2-role-card > .ww2-role-stars {
			filter: none !important;
			opacity: 1 !important;
		}
		/* 隐藏无名杀原生竖排「翻面」遮罩，改由统一横向方框印章展示 */
		#arena .player.ww2-role-host > .turned { display: none !important; }
		/* 死亡与翻面：不把父级容器整体压灰/半透，仅压暗卡面内容层，让横向方框印章清晰醒目 */
		#arena .player.ww2-role-host.dead,
		#arena .player.ww2-role-host.likedead {
			opacity: 1 !important;
		}
		#arena .player.ww2-role-host.dead > .ww2-role-card,
		#arena .player.ww2-role-host.likedead > .ww2-role-card,
		#arena .player.ww2-role-host.turnedover > .ww2-role-card {
			filter: none !important;
			-webkit-filter: none !important;
			opacity: 1 !important;
		}
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-photo,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-frame,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-logo,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-status,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-name-field,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-divider,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-stars,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-markers,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-delays,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-skill-tag,
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-hand-count,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-photo,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-frame,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-logo,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-status,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-name-field,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-divider,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-stars,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-markers,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-delays,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-skill-tag,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-hand-count {
			filter: grayscale(1) brightness(.55) !important;
			-webkit-filter: grayscale(1) brightness(.55) !important;
		}
		#arena .player.ww2-role-host.turnedover:not(.dead) > .ww2-role-card > .ww2-role-photo,
		#arena .player.ww2-role-host.turnedover:not(.dead) > .ww2-role-card > .ww2-role-frame,
		#arena .player.ww2-role-host.turnedover:not(.dead) > .ww2-role-card > .ww2-role-logo,
		#arena .player.ww2-role-host.turnedover:not(.dead) > .ww2-role-card > .ww2-role-status,
		#arena .player.ww2-role-host.turnedover:not(.dead) > .ww2-role-card > .ww2-role-name-field,
		#arena .player.ww2-role-host.turnedover:not(.dead) > .ww2-role-card > .ww2-role-divider {
			filter: brightness(.65) saturate(.6) !important;
			-webkit-filter: brightness(.65) saturate(.6) !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card > .ww2-role-state-stamp {
			position: absolute !important;
			left: 50% !important;
			top: 38% !important;
			transform: translate(-50%, -50%) !important;
			z-index: 18 !important;
			display: none !important;
			align-items: center !important;
			justify-content: center !important;
			writing-mode: horizontal-tb !important;
			white-space: nowrap !important;
			padding: 4px 12px !important;
			border-radius: 3px !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 19px !important;
			font-weight: 900 !important;
			letter-spacing: 0.16em !important;
			text-indent: 0.16em !important;
			line-height: 1.2 !important;
			pointer-events: none !important;
			filter: none !important;
			-webkit-filter: none !important;
			opacity: 1 !important;
		}
		#arena .player.ww2-role-host.dead > .ww2-role-card > .ww2-role-dead-stamp,
		#arena .player.ww2-role-host.likedead > .ww2-role-card > .ww2-role-dead-stamp {
			display: flex !important;
			background: rgba(24, 10, 10, 0.92) !important;
			border: 2px solid #d94b43 !important;
			box-shadow: 0 2px 10px rgba(0, 0, 0, 0.85), inset 0 0 0 1px rgba(255, 168, 158, 0.35) !important;
			color: #ff6e64 !important;
			text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95) !important;
		}
		#arena .player.ww2-role-host.turnedover:not(.dead):not(.likedead) > .ww2-role-card > .ww2-role-turned-stamp {
			display: flex !important;
			background: rgba(20, 24, 30, 0.92) !important;
			border: 2px solid #d6a955 !important;
			box-shadow: 0 2px 10px rgba(0, 0, 0, 0.85), inset 0 0 0 1px rgba(255, 224, 160, 0.35) !important;
			color: #f6d38b !important;
			text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95) !important;
		}
		.ww2-role-skill-tag {
			position: absolute !important;
			left: 2px !important;
			right: auto !important;
			bottom: 2px !important;
			width: 22px !important;
			height: 22px !important;
			z-index: 12 !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			box-sizing: border-box !important;
			padding: 0 !important;
			background: rgba(29, 26, 21, .97) !important;
			border: 1px solid #b9945b !important;
			border-radius: 3px !important;
			color: #f5dba4 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 12px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			cursor: pointer !important;
			box-shadow: 0 1px 4px #000a, inset 0 0 0 1px rgba(112, 86, 54, .9) !important;
		}
		.ww2-role-skill-tag:hover { background: #5a3b29 !important; color: #fff4cf !important; }
		#ww2-char-detail-modal .ww2-detail-content,
		#ww2-char-detail-modal .ww2-detail-content * {
			text-shadow: none !important;
		}
		#arena .player.ww2-role-host > .count { display: none !important; }
		.ww2-role-hand-count {
			position: absolute !important;
			right: 1px !important;
			bottom: 1px !important;
			z-index: 13 !important;
			min-width: 22px !important;
			height: 22px !important;
			padding: 0 3px !important;
			box-sizing: border-box !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			background: rgba(29, 26, 21, .97) !important;
			border: 1px solid #b9945b !important;
			border-radius: 3px !important;
			color: #f5dba4 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 12px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			pointer-events: auto !important;
			cursor: pointer !important;
			box-shadow: 0 1px 4px #000a !important;
		}
		.ww2-marker { pointer-events: auto !important; cursor: pointer !important; }
		#ww2-marker-tip {
			position: fixed !important;
			z-index: 100050 !important;
			width: max-content !important;
			height: auto !important;
			max-width: 230px !important;
			transition: none !important;
			padding: 8px 10px !important;
			box-sizing: border-box !important;
			background: rgba(29, 26, 21, .98) !important;
			border: 1px solid #b9945b !important;
			border-radius: 5px !important;
			color: #f1dfb9 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 12px !important;
			line-height: 1.55 !important;
			box-shadow: 0 6px 20px #000c !important;
			text-shadow: none !important;
			pointer-events: none !important;
		}
		#time, #control, #control *, .dialog, .dialog * {
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
		}
		#time { transform: translateY(0.5em) !important; }
		#control {
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			flex-wrap: nowrap !important;
			gap: 10px !important;
			transform: translateY(-16px) !important;
			z-index: 6 !important;
		}
		#control > .stayleft {
			transform: none !important;
			margin: 0 !important;
		}
		#control > .control {
			position: relative !important;
			transform: none !important;
			left: auto !important;
			top: auto !important;
			right: auto !important;
			bottom: auto !important;
			display: inline-flex !important;
			align-items: center !important;
			justify-content: center !important;
			gap: 8px !important;
			margin: 0 !important;
			padding: 0 !important;
			background: transparent !important;
			border: none !important;
			box-shadow: none !important;
			width: auto !important;
			height: auto !important;
			white-space: nowrap !important;
		}
		#control > .control.hidden {
			display: none !important;
		}
		#control > .control > div {
			position: relative !important;
			display: inline-flex !important;
			align-items: center !important;
			justify-content: center !important;
			min-width: 68px !important;
			height: 36px !important;
			margin: 0 !important;
			padding: 0 14px !important;
			border-radius: 6px !important;
			border: 1.5px solid #c9a46a !important;
			background: linear-gradient(180deg, rgba(64, 46, 31, 0.95), rgba(38, 27, 18, 0.96)) !important;
			color: #f6e7c6 !important;
			font-size: 16px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			letter-spacing: 0.04em !important;
			box-shadow: 0 4px 12px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 226, 168, 0.2) !important;
			text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85) !important;
			white-space: nowrap !important;
			box-sizing: border-box !important;
			cursor: pointer !important;
			transition: filter 0.14s ease, transform 0.1s ease, border-color 0.14s ease !important;
		}
		#control > .control > div:hover:not(.disabled) {
			filter: brightness(1.16) !important;
			border-color: #f0cf82 !important;
			color: #fff6dc !important;
		}
		#control > .control > div:active:not(.disabled) {
			transform: scale(0.97) !important;
		}
		#control > .control.disabled > div,
		#control > .control > div.disabled {
			opacity: 0.45 !important;
			filter: grayscale(0.35) !important;
			cursor: not-allowed !important;
		}
		.dialog { transform: translateY(-22px) !important; }
		#arena > .player.ww2-role-host[data-position="0"] { top: calc(100% - 365px) !important; }
		#arena:not(.single-handcard):not(.chess) > #me #handcards1 {
			left: 150px !important;
			top: calc(100% - 145px) !important;
			width: calc(100% - 150px) !important;
		}
		#arena .player.ww2-role-host > .judges { display: none !important; }
		#autonode { display: none !important; }
		#arena .player .ww2-acted-badge {
			top: 2px !important;
			left: 3% !important;
			transform: none !important;
			z-index: 16 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 9px !important;
			line-height: 14px !important;
			padding: 0 5px !important;
			white-space: nowrap !important;
			border: 1px solid #8c5a4a !important;
			border-radius: 3px !important;
			background: rgba(43, 32, 32, .92) !important;
			box-shadow: 0 1px 3px #0008 !important;
		}
		#arena .player.ww2-role-host.ww2-axis {
			background: rgba(96, 32, 28, .78) !important;
			background-image: none !important;
			border-radius: 12px !important;
		}
		#arena .player.ww2-role-host.ww2-allies {
			background: rgba(30, 56, 84, .78) !important;
			background-image: none !important;
			border-radius: 12px !important;
		}
		.ww2-role-delays {
			position: absolute !important;
			right: 5px !important;
			top: 32% !important;
			z-index: 11 !important;
			display: flex !important;
			flex-direction: column !important;
			align-items: flex-end !important;
			gap: 2px !important;
			pointer-events: none !important;
		}
		.ww2-delay-marker {
			width: 20px !important;
			height: 20px !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			box-sizing: border-box !important;
			background: rgba(103, 27, 23, .97) !important;
			border: 1px solid #b9945b !important;
			border-radius: 3px !important;
			color: #f5e4c4 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 10px !important;
			font-weight: 700 !important;
			line-height: 1 !important;
			cursor: pointer !important;
			pointer-events: auto !important;
			box-shadow: 0 1px 4px #000a !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card > .ww2-role-name-field {
			position: absolute !important;
			left: 8% !important;
			right: 8% !important;
			top: 57% !important;
			z-index: 9 !important;
			display: block !important;
			width: auto !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 14px !important;
			line-height: 1.1 !important;
			font-weight: 900 !important;
			text-align: center !important;
			color: #f5d88f !important;
			letter-spacing: .08em !important;
			text-shadow: 0 0 4px #f6d88a, 0 0 9px #d6a64a, 0 0 16px #8f5d1f !important;
			white-space: nowrap !important;
			overflow: hidden !important;
			text-overflow: ellipsis !important;
			pointer-events: none !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card > .ww2-role-status {
			left: 11% !important;
			right: 11% !important;
			top: 67% !important;
			bottom: 8% !important;
			padding-top: 2% !important;
			padding-bottom: 2% !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card .ww2-role-equips {
			gap: -1 !important;
			margin-top: 0 !important;
			padding: 0 2px 2px !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card > .ww2-role-divider {
			display: none !important;
		}
		#arena .player.ww2-role-host > .ww2-role-card .ww2-role-equip {
			font-size: 9.5px !important;
			line-height: 1 !important;
			padding: 0 4px !important;
		}
		@media (max-width: 1000px), (max-height: 600px) {
			#arena .player.ww2-role-host {
				transform: translate(-8px, 8px) scale(1.05) !important;
				transform-origin: top left !important;
			}
			#arena > .player.ww2-role-host[data-position="0"] {
				top: auto !important;
				bottom: 0 !important;
				transform: translateY(-15vh) translate(-8px, 0px) scale(1.1) !important;
				transform-origin: top left !important;
			}
		}
		/* 移动端详情右侧文字保持原有字号，不做放大 */
		@media (max-width: 1000px), (max-height: 600px) {
			.ww2-detail-content { left: 8% !important; right: 8% !important; top: 7% !important; bottom: 7% !important;
				font-size: 14px !important; }
			.ww2-detail-heading { font-size: 15px !important; }
			.ww2-skill-name { font-size: 17px !important; }
			.ww2-skill-type { font-size: 13px !important; }
			.ww2-skill-desc { font-size: 14px !important; line-height: 1.7 !important; }
			.ww2-detail-bio-text { font-size: 14px !important; line-height: 1.85 !important; }
		}
		/* 卡背统一：覆盖主题默认卡背以及 hand/equip 的 var(--cardback-url)。
		   用 #arena 提高优先级，避免被 core 的 .card.infohidden:not(.infoflip) 覆盖。 */
		#arena .card.infohidden,
		#arena .card:empty,
		#arena .card.fullimage.infohidden,
		#arena .card.ww2-hand-card.infohidden,
		#arena .card.ww2-equip-card.infohidden {
			background-image: url("${asset(CARD_BACK)}") !important;
			background-size: 100% 100% !important;
			background-position: center !important;
			background-repeat: no-repeat !important;
		}
		/* 小屏兜底：这里会覆盖上面的移动端全高规则。
		   如果小屏卡太小，优先改/删这一行的 max 值。 */
		@media (max-width: 960px), (max-height: 800px) {
			.ww2-dual-card { 
				height: calc(100vh + 10px) !important;
				/* height: min(82vh, 440px) !important; */
			}
			.ww2-dual-role .ww2-role-title { font-size: 15px !important; }
			.ww2-dual-role .ww2-role-identity { width: 26px !important; height: 54px !important; font-size: 13px !important; }
		}
	`;
	document.head.appendChild(style);
}




export function installCharacterCards(): void {
	if (typeof window === "undefined") return;
	// 头像使用核心 image/character/ww2_*.jpg，避免依赖扩展根目录的重复立绘；
	// 精简包已删除扩展根目录副本。
	for (const id of Object.keys((lib as any).character || {})) {
		if (!id.startsWith("ww2_")) continue;
		const data: any = (lib as any).character[id];
		if (data && !data.ww2ImgFixed) {
			data.img = `image/character/${id}.jpg`;
			data.ww2ImgFixed = true;
		}
	}
	installStyle();
	installStyleV2();
	document.addEventListener("keydown", event => {
		if (event.key === "Escape") {
			hideMarkerTip();
			closeIdentityMarkPopover();
			closeCharacterDetail();
		}
	});
	if (!(window as any).__ww2MarkerTipDismiss) {
		(window as any).__ww2MarkerTipDismiss = true;
		document.addEventListener(
			"pointerdown",
			event => {
				const target = event.target as HTMLElement;
				if (target?.closest?.("#ww2-marker-tip, .ww2-marker, .ww2-role-hand-count, .ww2-delay-marker")) return;
				hideMarkerTip();
			},
			true
		);
	}
	if ((window as any).__ww2CharacterCardTimer) return;
	(window as any).__ww2CharacterCardTimer = setInterval(ensureCards, 700);
	ensureCards();
}
