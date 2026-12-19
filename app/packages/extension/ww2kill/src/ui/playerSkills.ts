/**
 * 武将牌上的「技」按钮：点击查看该角色当前公开技能。
 */
import { lib, game, get } from "noname";

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function installStyle(): void {
	if (document.getElementById("ww2-skill-btn-style")) return;
	const style = mk("style");
	style.id = "ww2-skill-btn-style";
	style.textContent = `
		#arena .player .ww2-skill-btn { position: absolute; left: 2px; bottom: 2px; z-index: 40;
			padding: 1px 5px; border: 1px solid #fff5; border-radius: 3px; background: #000b;
			color: #ffd54f; font-size: 11px; line-height: 15px; cursor: pointer; pointer-events: auto; }
		#arena .player .ww2-skill-btn:hover { background: #7b2d26; color: #fff; }
		#arena .player .ww2-skill-btn:disabled { opacity: 0.45; cursor: not-allowed; pointer-events: none; filter: grayscale(0.6); }
		#ww2-skill-modal { position: fixed !important; inset: 0 !important; z-index: 99999 !important; }
		#ww2-skill-modal .ww2-sk-box { position: relative !important; display: block !important; }
	`;
	document.head.appendChild(style);
}

function skillInfo(skill: string): { name: string; desc: string } | null {
	const info: any = (lib.skill as any)[skill];
	if (!info) return null;
	const name = get.translation(skill);
	if (!name || name === skill) return null;
	let desc = get.translation(skill + "_info");
	if (!desc || desc === skill + "_info") desc = info.info || info.description || "";
	return { name, desc };
}

function hasSelectedCharacter(player: any): boolean {
	if (!player) return false;
	const id = player.name1 || player.name || player.dataset?.cardName;
	return Boolean(id && (lib.character as any)?.[id]);
}

export function showSkills(player: any): void {
	if (!hasSelectedCharacter(player)) return;
	document.getElementById("ww2-skill-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-skill-modal";
	modal.style.cssText =
		"position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);display:flex;" +
		"align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";

	// 不用通用类名 box/item：游戏本身也有同名样式，会把弹窗挤到角落/压扁。
	const box = mk("div", "ww2-sk-box");
	box.style.cssText =
		"position:relative;display:block;width:min(680px,92vw);max-height:78vh;" +
		"overflow-y:auto;overscroll-behavior:contain;" +
		"box-sizing:border-box;background:#1e1e1e;color:#eee;border:1px solid #555;" +
		"border-radius:8px;padding:16px 20px;box-shadow:0 6px 30px #0009;text-align:left;";

	const title = mk("h3", "", `【${get.translation(player)}】的技能`);
	title.style.cssText = "display:block;position:static;margin:0 0 12px;padding:0;color:#ffd54f;font-size:17px;font-weight:bold;line-height:1.4;";
	box.appendChild(title);

	// 只显示武将自身技能；getSkills 还包含装备/卡牌等附加技能（例如【救】）。
	const ownSkills = new Set<string>(Array.isArray(player.skills) ? player.skills : []);
	const charData: any = (lib.character as any)?.[player.name] || (lib.character as any)?.[player.name1];
	if (!ownSkills.size && charData) {
		const list = charData.skills || (Array.isArray(charData) ? charData[4] : null);
		if (Array.isArray(list)) for (const id of list) ownSkills.add(id);
	}
	const skills = (player.getSkills?.() || [])
		.filter((skill: string) => {
			const info: any = (lib.skill as any)[skill];
			if (!info || info.charlotte) return false;
			if (typeof skill === "string" && skill.startsWith("_")) return false;
			if (ownSkills.size && !ownSkills.has(skill)) return false;
			return true;
		})
		.map((skill: string) => ({ skill, ...(skillInfo(skill) || { name: "", desc: "" }) }))
		.filter((item: any) => item.name);

	if (!skills.length) {
		const row = mk("div", "", "没有可展示的技能");
		row.style.cssText = "display:block;position:static;margin:8px 0;padding:8px 10px;background:#262626;color:#aaa;border-radius:3px;";
		box.appendChild(row);
	} else {
		for (const item of skills) {
			const row = mk("div", "ww2-sk-row");
			row.style.cssText =
				"display:block;position:static;float:none;clear:both;width:auto;height:auto;" +
				"box-sizing:border-box;margin:8px 0;padding:8px 10px;background:#262626;" +
				"border-left:3px solid #7b2d26;border-radius:3px;overflow:visible;";

			const name = mk("div", "ww2-sk-name", `【${item.name}】`);
			name.style.cssText = "display:block;position:static;margin:0;color:#ffd54f;font-weight:bold;font-size:14px;line-height:1.4;";
			row.appendChild(name);
			if (item.desc) {
				const desc = mk("div", "ww2-sk-desc", item.desc);
				desc.style.cssText = "display:block;position:static;margin-top:4px;color:#ccc;font-size:13px;line-height:1.55;white-space:normal;";
				row.appendChild(desc);
			}
			box.appendChild(row);
		}
	}

	const actions = mk("div", "ww2-sk-actions");
	actions.style.cssText = "display:flex;position:static;justify-content:flex-end;align-items:center;margin-top:12px;";
	const close = mk("button", "", "关闭");
	close.style.cssText = "display:inline-block;padding:5px 14px;background:#333;color:#eee;border:1px solid #555;border-radius:4px;cursor:pointer;font-size:13px;";
	close.onclick = () => modal.remove();
	actions.appendChild(close);
	box.appendChild(actions);

	modal.appendChild(box);
	modal.onclick = e => {
		if (e.target === modal) modal.remove();
	};
	document.body.appendChild(modal);
}

function ensureButtons(): void {
	if (typeof document === "undefined") return;
	const installed = new Set<any>();
	const add = (el: any, player: any) => {
		if (!el || el.nodeType !== 1 || typeof el.appendChild !== "function") return;
		if (installed.has(el)) return;
		installed.add(el);
		const target = player || el;
		const ready = hasSelectedCharacter(target);
		let btn = el.querySelector(":scope > .ww2-skill-btn") as HTMLButtonElement | null;
		if (!btn) {
			btn = mk("button", "ww2-skill-btn", "技");
			btn.type = "button";
			btn.onclick = (e: MouseEvent) => {
				e.preventDefault();
				e.stopPropagation();
				if (btn!.disabled || !hasSelectedCharacter(target)) return;
				showSkills(target);
			};
			el.appendChild(btn);
		}
		btn.disabled = !ready;
		btn.title = ready ? "查看技能" : "选将中，暂不可查看";
	};

	// 首选 game.players（部分版本是 Player DOM 本身）。
	for (const player of game.players || []) {
		add(player, player);
	}

	// 兜底：直接扫描 arena DOM；不同版本的 game.players 可能不是 DOM 引用。
	for (const el of Array.from(document.querySelectorAll("#arena .player")) as any[]) {
		const actual =
			(game.players || []).find((p: any) => p === el || (p?.dataset && el?.dataset && p.dataset.position === el.dataset.position)) || el;
		add(el, actual);
	}
}

export function installPlayerSkillButtons(): void {
	if (typeof window === "undefined") return;
	installStyle();
	if ((window as any).__ww2SkillButtonTimer) return;
	(window as any).__ww2SkillButtonTimer = setInterval(ensureButtons, 800);
	ensureButtons();
}
