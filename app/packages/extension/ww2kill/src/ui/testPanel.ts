/**
 * 测试模式面板：从「同盟国vs轴心国」人数页打开。
 * 选择 6/8 人、先手阵营、全部武将（前半同盟、后半轴心）和 0/4 张初始手牌。
 */
import { lib, game, get } from "noname";
import renameData from "../data/rename.json";

const ALLIES_GROUPS = ["usa", "uk", "ussr", "china", "france"];
const AXIS_GROUPS = ["germany", "italy", "japan"];

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function style() {
	const s = mk("style");
	s.textContent = `
		body.ww2-landing #ww2-test-btn { display: none !important; }
		#ww2-test-btn { display: none; }
		#ww2-test-modal { position: fixed !important; inset: 0; z-index: 100001; background: rgba(0,0,0,.74);
			display: flex; align-items: center; justify-content: center; }
		#ww2-test-modal .box { position: relative !important; width: min(980px, 95vw); height: 86vh; overflow-y: auto;
			background: #1e1e1e; color: #eee; border-radius: 10px; padding: 22px 26px 28px; font-size: 15px; box-sizing: border-box; }
		#ww2-test-modal .box, #ww2-test-modal .box * { box-sizing: border-box; position: static !important; }
		#ww2-test-modal .box { position: relative !important; }
		#ww2-test-modal .form { display: block; }
		#ww2-test-modal h3 { margin: 0 0 8px; font-size: 18px; }
		#ww2-test-modal .hint { color: #999; margin: 4px 0 12px; font-size: 13px; line-height: 1.6; }
		#ww2-test-modal .options { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 12px 0 18px; }
		#ww2-test-modal .option { display: flex; gap: 8px; align-items: center; color: #bbb; }
		#ww2-test-modal select, #ww2-test-modal input { padding: 8px 9px; background: #2b2b2b; color: #eee;
			border: 1px solid #444; border-radius: 5px; font-size: 14px; }
		#ww2-test-modal select { min-width: 100px; }
		#ww2-test-modal .row { display: grid; grid-template-columns: 92px 1.1fr 1.35fr; gap: 10px; align-items: center; margin: 9px 0; position: static; }
		#ww2-test-modal .row label { color: #bbb; font-size: 13px; }
		#ww2-test-modal .row.allies label { color: #8db9ff; }
		#ww2-test-modal .row.axis label { color: #f1b28e; }
		#ww2-test-modal .row input { width: 100%; }
		#ww2-test-modal .actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 20px;
			padding-top: 16px; border-top: 1px solid #333; background: #1e1e1e; }
		#ww2-test-modal button { padding: 9px 18px; border-radius: 5px; border: 1px solid #555; font-size: 15px;
			background: #333; color: #eee; cursor: pointer; }
		#ww2-test-modal button.primary { background: #7b2d26; border-color: #a33; }
		@media (max-width: 700px) {
			#ww2-test-modal .box { padding: 16px; }
			#ww2-test-modal .options { grid-template-columns: 1fr; }
			#ww2-test-modal .row { grid-template-columns: 80px 1fr; }
			#ww2-test-modal .row input { grid-column: 2; }
		}
	`;
	document.head.appendChild(s);
}

export function installTestPanel(): void {
	if (typeof document === "undefined" || document.getElementById("ww2-test-btn")) return;
	style();

	let data: {
		nameToChar: Record<string, string>;
		nameToCard: Record<string, string>;
		byFaction: Record<"allies" | "axis", Array<{ id: string; name: string }>>;
	} | null = null;
	const ensureData = () => {
		if (data) return data;
		const nameToChar: Record<string, string> = {};
		const byFaction: Record<"allies" | "axis", Array<{ id: string; name: string }>> = { allies: [], axis: [] };
		for (const id of Object.keys(lib.character || {})) {
			if (!id.startsWith("ww2_")) continue;
			const name = get.translation(id);
			const group = (lib.character as any)[id]?.group;
			if (!name || name === id || !group) continue;
			nameToChar[name] = id;
			const faction = AXIS_GROUPS.includes(group) ? "axis" : ALLIES_GROUPS.includes(group) ? "allies" : "";
			if (faction) byFaction[faction].push({ id, name });
		}
		byFaction.allies.sort((a, b) => a.name.localeCompare(b.name, "zh"));
		byFaction.axis.sort((a, b) => a.name.localeCompare(b.name, "zh"));

		const nameToCard: Record<string, string> = {};
		const cardNames: string[] = [];
		for (const [internal, meta] of Object.entries(renameData as Record<string, { name: string }>)) {
			nameToCard[meta.name] = internal;
			cardNames.push(meta.name);
		}
		cardNames.sort();
		if (!document.getElementById("ww2-cards")) {
			const dl = mk("datalist");
			dl.id = "ww2-cards";
			for (const name of [...new Set(cardNames)]) {
				const opt = mk("option");
				(opt as any).value = name;
				dl.appendChild(opt);
			}
			document.body.appendChild(dl);
		}
		data = { nameToChar, nameToCard, byFaction };
		return data;
	};

	const btn = mk("button", "", "测试模式");
	btn.id = "ww2-test-btn";
	btn.style.display = "none";
	btn.onclick = () => openModal();
	document.body.appendChild(btn);

	const openModal = () => {
		if (document.getElementById("ww2-test-modal")) return;
		const maps = ensureData();
		const cfg = (lib.config as any).ww2kill_test;
		const modal = mk("div");
		modal.id = "ww2-test-modal";
		const box = mk("div", "box");
		modal.appendChild(box);
		box.appendChild(mk("h3", "", "测试模式"));
		box.appendChild(mk("div", "hint", "前半为同盟国，后半为轴心国。所有武将必须指定；初始手牌留空则正常发 4 张，填写则必须正好 4 张且不再发牌。"));

		const perSide = cfg?.teamSize === 4 ? 4 : 3;
		const options = mk("div", "options");
		const sizeWrap = mk("div", "option");
		sizeWrap.appendChild(mk("label", "", "人数"));
		const sizeSelect = mk("select") as HTMLSelectElement;
		for (const [value, label] of [["6", "6 人（3v3）"], ["8", "8 人（4v4）"]]) {
			const o = mk("option", "", label);
			(o as any).value = value;
			sizeSelect.appendChild(o);
		}
		sizeSelect.value = String(perSide * 2);
		sizeWrap.appendChild(sizeSelect);
		const firstWrap = mk("div", "option");
		firstWrap.appendChild(mk("label", "", "先手"));
		const firstSelect = mk("select") as HTMLSelectElement;
		for (const [value, label] of [["allies", "同盟国先手"], ["axis", "轴心国先手"]]) {
			const o = mk("option", "", label);
			(o as any).value = value;
			firstSelect.appendChild(o);
		}
		firstSelect.value = cfg?.firstFaction === "allies" ? "allies" : "axis";
		firstWrap.appendChild(firstSelect);
		options.append(sizeWrap, firstWrap);
		box.appendChild(options);

		const form = mk("div", "form");
		box.appendChild(form);
		let rows: Array<{ faction: "allies" | "axis"; char: HTMLSelectElement; hand: HTMLInputElement }> = [];

		const makeSeat = (index: number, faction: "allies" | "axis") => {
			const row = mk("div", "row " + faction);
			const sideName = faction === "allies" ? "同盟" : "轴心";
			row.appendChild(mk("label", "", `${sideName} ${(index % 4) + 1}`));
			const char = mk("select") as HTMLSelectElement;
			const placeholder = mk("option", "", "请选择武将");
			placeholder.value = "";
			char.appendChild(placeholder);
			for (const item of maps.byFaction[faction]) {
				const o = mk("option", "", item.name);
				o.value = item.id;
				char.appendChild(o);
			}
			const old = cfg?.seats?.[rows.length + 0];
			if (old && old.char && maps.byFaction[faction].some(x => x.id === old.char)) char.value = old.char;
			const hand = mk("input") as HTMLInputElement;
			hand.setAttribute("list", "ww2-cards");
			hand.placeholder = "留空或正好 4 张牌（逗号分隔）";
			if (old && Array.isArray(old.hand) && old.hand.length) hand.value = old.hand.map((n: string) => get.translation(n)).join(", ");
			row.append(char, hand);
			rows.push({ faction, char, hand });
			form.appendChild(row);
		};

		const syncSelects = () => {
			const values = rows.map(r => r.char.value);
			rows.forEach((row, index) => {
				for (const opt of Array.from(row.char.options)) {
					if (!opt.value) continue;
					opt.disabled = values.some((v, i) => i !== index && v === opt.value);
				}
				// 已经选中的重复值不允许保留
				if (row.char.value && values.filter(v => v === row.char.value).length > 1) row.char.value = "";
			});
		};
		const render = () => {
			const count = Number(sizeSelect.value) || 6;
			const side = count / 2;
			form.textContent = "";
			rows = [];
			for (let i = 0; i < count; i++) makeSeat(i, i < side ? "allies" : "axis");
			for (const row of rows) {
				row.char.onchange = () => {
					const value = row.char.value;
					if (value && rows.some(other => other !== row && other.char.value === value)) {
						alert(`武将「${get.translation(value)}」已经被指定，请选择其他武将。`);
						row.char.value = "";
					}
					syncSelects();
				};
			}
			syncSelects();
		};
		sizeSelect.onchange = render;
		render();

		const actions = mk("div", "actions");
		const cancel = mk("button", "", "取消");
		const start = mk("button", "primary", "开始游戏");
		actions.append(cancel, start);
		box.appendChild(actions);

		for (const type of ["keydown", "keyup", "keypress", "click", "mousedown", "mouseup", "touchstart", "touchend"]) {
			modal.addEventListener(type, (e: Event) => e.stopPropagation(), false);
		}
		const close = () => modal.remove();
		cancel.onclick = close;
		modal.onclick = e => { if (e.target === modal) close(); };

		start.onclick = async () => {
			const side = rows.filter(r => r.faction === "allies").length;
			const seats: any[] = [];
			const used = new Set<string>();
			for (let i = 0; i < rows.length; i++) {
				const row = rows[i];
				const charId = row.char.value;
				if (!charId) return alert(`请指定第 ${i + 1} 个座位的武将。`);
				if (used.has(charId)) return alert(`武将「${get.translation(charId)}」被重复指定。`);
				used.add(charId);
				const handRaw = row.hand.value.split(/[,，\s]+/).filter(Boolean);
				if (handRaw.length && handRaw.length !== 4) return alert(`第 ${i + 1} 个座位的手牌必须留空或正好 4 张。`);
				const hand: string[] = [];
				for (const n of handRaw) {
					const cardId = maps.nameToCard[n];
					if (!cardId) return alert(`第 ${i + 1} 个座位的手牌「${n}」不存在。`);
					hand.push(cardId);
				}
				seats.push({ char: charId, faction: row.faction, hand: hand.length ? hand : undefined });
			}
			const modeConfig = { ...((lib.config as any).mode_config || {}) };
			modeConfig.axisallies = { ...(modeConfig.axisallies || {}), teamSize: side };
			await game.promises.saveConfig("mode", "axisallies");
			await game.promises.saveConfig("mode_config", modeConfig);
			await game.promises.saveConfig("ww2kill_team_size", side);
			await game.promises.saveConfig("ww2kill_testmode", true);
			await game.promises.saveConfig("ww2kill_test", {
				executor: false,
				strictHands: true,
				teamSize: side,
				firstFaction: firstSelect.value,
				soloAI: false,
				seats,
			});
			localStorage.setItem(lib.configprefix + "ww2kill_allow_directstart", "1");
			localStorage.setItem(lib.configprefix + "directstart", "true");
			localStorage.setItem(lib.configprefix + "ww2kill_landing", "1");
			location.reload();
		};

		document.body.appendChild(modal);
	};
}

/** 从入口页面打开测试模式面板。 */
export function openTestPanel(): void {
	if (typeof document === "undefined") return;
	if (!document.getElementById("ww2-test-btn")) installTestPanel();
	(document.getElementById("ww2-test-btn") as HTMLButtonElement | null)?.click();
}
