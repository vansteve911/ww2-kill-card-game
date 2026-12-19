/**
 * 身份局测试面板：5~8 人，按主公/忠臣/反贼/内奸填写角色和可选初始手牌。
 */
import { lib, game, get } from "noname";
import renameData from "../data/rename.json";

const DISTRIBUTIONS: Record<number, string[]> = {
	5: ["zhu", "zhong", "fan", "fan", "nei"],
	6: ["zhu", "zhong", "fan", "fan", "fan", "nei"],
	7: ["zhu", "zhong", "zhong", "fan", "fan", "fan", "nei"],
	8: ["zhu", "zhong", "zhong", "fan", "fan", "fan", "fan", "nei"],
};
const ID_NAME: Record<string, string> = { zhu: "主公", zhong: "忠臣", fan: "反贼", nei: "内奸" };

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function style() {
	if (document.getElementById("ww2-id-test-style")) return;
	const s = mk("style"); s.id = "ww2-id-test-style";
	s.textContent = `
		#ww2-id-test-modal { position:fixed !important; inset:0; z-index:100001; background:rgba(0,0,0,.74);
			display:flex; align-items:center; justify-content:center; padding:12px; box-sizing:border-box; }
		#ww2-id-test-modal .box { position:relative !important; width:min(900px,95vw); max-height:88vh; overflow:auto;
			background:#1e1e1e; color:#eee; border-radius:10px; padding:20px 22px; box-sizing:border-box; }
		#ww2-id-test-modal .box * { box-sizing:border-box; position: static !important; }
		#ww2-id-test-modal h3 { margin:0 0 8px; font-size:18px; }
		#ww2-id-test-modal .hint { color:#999; font-size:13px; line-height:1.6; margin-bottom:12px; }
		#ww2-id-test-modal .top { display:flex; gap:10px; align-items:center; margin:12px 0; color:#bbb; }
		#ww2-id-test-modal select, #ww2-id-test-modal input { padding:8px 9px; background:#2b2b2b; color:#eee;
			border:1px solid #444; border-radius:5px; font-size:14px; }
		#ww2-id-test-modal .row { display:grid; grid-template-columns:110px 1.2fr 1.4fr; gap:10px; align-items:center; margin:8px 0; }
		#ww2-id-test-modal .row label { color:#bbb; font-size:13px; }
		#ww2-id-test-modal .row.zhu label { color:#f1c75b; }
		#ww2-id-test-modal .row.fan label { color:#ff9b8f; }
		#ww2-id-test-modal .row input { width:100%; }
		#ww2-id-test-modal .actions { display:flex; justify-content:flex-end; gap:10px; margin-top:18px; padding-top:14px; border-top:1px solid #333; }
		#ww2-id-test-modal button { padding:8px 16px; border:1px solid #555; border-radius:5px; background:#333; color:#eee; cursor:pointer; }
		#ww2-id-test-modal button.primary { background:#7b2d26; border-color:#a33; }
	`;
	document.head.appendChild(s);
}

export function openIdentityTestPanel(): void {
	if (typeof document === "undefined") return;
	style();
	document.getElementById("ww2-id-test-modal")?.remove();
	const cfg = (lib.config as any).ww2kill_test;
	const modal = mk("div"); modal.id = "ww2-id-test-modal";
	const box = mk("div", "box"); modal.appendChild(box);
	box.appendChild(mk("h3", "", "身份局测试模式"));
	box.appendChild(mk("div", "hint", "所有身份角色都必须指定；初始手牌可留空，留空正常发4张，填写则必须正好4张且不再发牌。"));

	const top = mk("div", "top");
	top.appendChild(mk("span", "", "人数"));
	const countSelect = mk("select") as HTMLSelectElement;
	for (const n of [5, 6, 7, 8]) {
		const o = mk("option", "", `${n} 人`); o.value = String(n); countSelect.appendChild(o);
	}
	countSelect.value = String(Math.min(8, Math.max(5, Number(cfg?.seats?.length) || 5)));
	top.appendChild(countSelect);
	const summary = mk("span", "", ""); top.appendChild(summary);
	box.appendChild(top);
	const form = mk("div"); box.appendChild(form);

	let data: { names: Array<{ id: string; name: string }>; cardNames: Record<string, string> } | null = null;
	const ensure = () => {
		if (data) return data;
		const names: Array<{ id: string; name: string }> = [];
		for (const id of Object.keys(lib.character || {})) {
			if (!id.startsWith("ww2_")) continue;
			const name = get.translation(id);
			if (name && name !== id) names.push({ id, name });
		}
		names.sort((a, b) => a.name.localeCompare(b.name, "zh"));
		const cardNames: Record<string, string> = {};
		for (const [internal, meta] of Object.entries(renameData as Record<string, { name: string }>)) cardNames[meta.name] = internal;
		if (!document.getElementById("ww2-id-cards")) {
			const dl = mk("datalist"); dl.id = "ww2-id-cards";
			for (const name of Object.keys(cardNames).sort()) { const o = mk("option"); (o as any).value = name; dl.appendChild(o); }
			document.body.appendChild(dl);
		}
		data = { names, cardNames };
		return data;
	};

	let rows: Array<{ identity: string; char: HTMLSelectElement; hand: HTMLInputElement }> = [];
	const render = () => {
		const maps = ensure();
		const n = Number(countSelect.value) || 5;
		const dist = DISTRIBUTIONS[n];
		summary.textContent = `主公 ${dist.filter(x => x === "zhu").length} · 忠臣 ${dist.filter(x => x === "zhong").length} · 反贼 ${dist.filter(x => x === "fan").length} · 内奸 ${dist.filter(x => x === "nei").length}`;
		form.textContent = "";
		rows = [];
		const oldSeats = cfg?.seats || [];
		for (let i = 0; i < dist.length; i++) {
			const identity = dist[i];
			const row = mk("div", "row " + identity);
			row.appendChild(mk("label", "", `${ID_NAME[identity]} ${dist.slice(0, i).filter(x => x === identity).length + 1}`));
			const char = mk("select") as HTMLSelectElement;
			const placeholder = mk("option", "", "请选择武将"); placeholder.value = ""; char.appendChild(placeholder);
			for (const item of maps.names) { const o = mk("option", "", item.name); o.value = item.id; char.appendChild(o); }
			if (oldSeats[i]?.char) char.value = oldSeats[i].char;
			const hand = mk("input") as HTMLInputElement;
			hand.setAttribute("list", "ww2-id-cards");
			hand.placeholder = "留空或正好4张（逗号分隔）";
			if (Array.isArray(oldSeats[i]?.hand) && oldSeats[i].hand.length) hand.value = oldSeats[i].hand.map((x: string) => get.translation(x)).join(", ");
			row.append(char, hand);
			form.appendChild(row);
			rows.push({ identity, char, hand });
		}
	};
	countSelect.onchange = render;
	render();

	const actions = mk("div", "actions");
	const cancel = mk("button", "", "取消"); cancel.onclick = () => modal.remove();
	const start = mk("button", "primary", "开始游戏");
	actions.append(cancel, start); box.appendChild(actions);
	start.onclick = async () => {
		const maps = ensure();
		const seats: any[] = [];
		const used = new Set<string>();
		for (let i = 0; i < rows.length; i++) {
			const charId = rows[i].char.value;
			if (!charId) return alert(`请指定第 ${i + 1} 个身份的角色。`);
			if (used.has(charId)) return alert(`「${get.translation(charId)}」被重复指定。`);
			used.add(charId);
			const names = rows[i].hand.value.split(/[,，\s]+/).filter(Boolean);
			if (names.length && names.length !== 4) return alert(`第 ${i + 1} 个身份的初始手牌必须留空或正好4张。`);
			const hand: string[] = [];
			for (const name of names) {
				const id = maps.cardNames[name];
				if (!id) return alert(`手牌「${name}」不存在。`);
				hand.push(id);
			}
			seats.push({ identity: rows[i].identity, char: charId, hand: hand.length ? hand : undefined });
		}
		const n = seats.length;
		const modeConfig = { ...((lib.config as any).mode_config || {}) };
		modeConfig.ww2identity = { ...(modeConfig.ww2identity || {}), playerCount: n };
		await game.promises.saveConfig("mode", "ww2identity");
		await game.promises.saveConfig("mode_config", modeConfig);
		await game.promises.saveConfig("ww2kill_identity_players", n);
		await game.promises.saveConfig("ww2kill_testmode", true);
		await game.promises.saveConfig("ww2kill_test", { executor: false, strictHands: true, seats });
		localStorage.setItem(lib.configprefix + "ww2kill_allow_directstart", "1");
		localStorage.setItem(lib.configprefix + "directstart", "true");
		localStorage.setItem(lib.configprefix + "ww2kill_landing", "1");
		location.reload();
	};
	document.body.appendChild(modal);
}
