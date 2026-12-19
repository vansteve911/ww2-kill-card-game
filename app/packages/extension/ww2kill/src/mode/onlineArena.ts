/**
 * 联机房主统一建桌并通知客机（替代 game.randomMapOL，避免其调用不存在的 chooseCharacterOL
 * 以及 function.toString() 广播在部分环境下未生效的问题）。
 */
import { lib, game, get } from "noname";

export function initOnlineArena(count: number, modeName: string): void {
	const olCfg = ((lib as any).configOL = (lib as any).configOL || {});
	if (!Array.isArray(olCfg.banned)) olCfg.banned = [];
	if (!Array.isArray(olCfg.bannedcards)) olCfg.bannedcards = [];
	if (!olCfg.bannedpile || typeof olCfg.bannedpile !== "object") olCfg.bannedpile = {};
	if (!olCfg.addedpile || typeof olCfg.addedpile !== "object") olCfg.addedpile = {};
	if (!Array.isArray(olCfg.cardPack)) olCfg.cardPack = ["standard", "ww2"];
	if (!Array.isArray(olCfg.characterPack)) olCfg.characterPack = [];
	if (!olCfg.choose_timeout) olCfg.choose_timeout = "30";

	game.prepareArena(count);
	(lib as any).playerOL = (lib as any).playerOL || {};

	const clients = Array.isArray((lib as any).node?.clients) ? (lib as any).node.clients : [];
	const others = game.players.filter((p: any) => p !== game.me);

	// 房主固定占 game.me（0 号位）；已连接客机依次分配到其余座位；剩余座位为 AI。
	game.me.playerid = get.id();
	game.me.nickname = get.connectNickname();
	try { game.me.setNickname(); } catch {}

	for (let i = 0; i < clients.length && i < others.length; i++) {
		const client = clients[i];
		const target = others[i];
		target.ws = client;
		target.playerid = client.id;
		target.nickname = client.nickname || "";
		try { target.setNickname(); } catch {}
	}

	const map: Array<{ id: string; nickname: string }> = [];
	for (const p of game.players) {
		if (!p.playerid) p.playerid = get.id();
		if (!p.nickname) p.nickname = "AI";
		try { p.setNickname(); } catch {}
		(lib as any).playerOL[p.playerid] = p;
		map.push({ id: p.playerid, nickname: p.nickname });
	}

	const ol = (lib as any).configOL || {};
	const payload = {
		mode: modeName,
		number: count,
		config: {
			mode: modeName,
			number: count,
			teamSize: ol.teamSize,
			playerCount: ol.playerCount,
			gameStarted: true,
			observe: !!ol.observe,
		},
		players: map,
	};

	for (const client of clients) {
		if (client && client.inited) {
			try {
				client.send("ww2_init_arena", payload);
			} catch (e) {
				console.warn("[二战杀] 发送 ww2_init_arena 失败", e);
			}
		}
	}
}
