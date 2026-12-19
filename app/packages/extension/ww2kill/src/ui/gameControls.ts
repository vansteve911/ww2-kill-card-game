/**
 * 对局内顶部控制条：菜单、BGM 信息条、BGM/音效音量。
 * 同时隐藏无名杀原生的暂停/托管/整理手牌/牌堆/记牌器/原生音量按钮。
 */
import { lib, game, ui, _status } from "noname";
import { bgmVolume, effectVolume, currentBgmLabel, setBgmVolume, setEffectVolume, isSoundMuted, setMenuMuted } from "./bgm.js";
import { showWw2Help } from "./landing.js";
import { isFullscreenActive, toggleFullscreen, syncFullscreenButton } from "./mobile.js";

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}
function saveConfig(key: string, value: any) {
	try { void game.promises.saveConfig(key, value); } catch {}
}
function inGame(): boolean {
	return !document.getElementById("ww2-landing") && !!(game.players && game.players.length) && !(_status as any).over;
}
function hideNativeButtons(): void {
	const names = [
		"system", "system1", "system2", "roundmenu", "shortcut", "pause", "auto", "sortCard", "volumn",
		"cardPileButton", "commonCardPileButton", "deckMonitor", "replay", "config2",
		"connectEvents", "connectEventsCount", "connectClients", "connectClientsCount",
		"createRoomButton", "connectStartButton", "connectStartBar", "connectShareButton",
	];
	for (const name of names) {
		const el = (ui as any)[name] as HTMLElement | undefined;
		if (!el) continue;
		el.style.setProperty("display", "none", "important");
		el.style.setProperty("visibility", "hidden", "important");
		el.style.setProperty("pointer-events", "none", "important");
		el.setAttribute("aria-hidden", "true");
	}
}

function style(): void {
	if (document.getElementById("ww2-game-controls-style")) return;
	const s = mk("style");
	s.id = "ww2-game-controls-style";
	s.textContent = `
		#system, #system1, #system2, #roundmenu, #arena.phone #roundmenu, #shortcut,
		.menubutton.connectevents, .menubutton.connectbutton {
			display:none !important; visibility:hidden !important; pointer-events:none !important;
		}
		#ww2-game-top { position:fixed; top:max(5px, env(safe-area-inset-top)); left:max(6px, env(safe-area-inset-left)); z-index:99993; display:none; align-items:center; gap:8px;
			font-family:"Songti SC","STSong","SimSun","WW2Songti",serif; }
		#ww2-game-top.show { display:flex; }
		#ww2-game-menu-btn, #ww2-audio-btn, #ww2-game-fullscreen-btn { position:relative !important; height:34px; min-width:64px; padding:0 14px; border:1px solid #c9a46a;
			border-radius:5px; background:#5a3b29; color:#f7e7c2; font-size:15px; line-height:32px; cursor:pointer;
			box-shadow:0 3px 10px #0007, inset 0 0 0 1px #2c1c13; font-family:inherit; box-sizing:border-box; }
		#ww2-game-menu-btn:hover, #ww2-audio-btn:hover, #ww2-game-fullscreen-btn:hover { background:#6e4931; }
		#ww2-audio-btn { min-width:40px; padding:0 10px; font-size:18px; }
		#ww2-audio-btn.muted { opacity:.65; filter:grayscale(.5); }
		#ww2-game-fullscreen-btn { display:none; min-width:50px; padding:0 10px; font-size:12px; font-weight:600; white-space:nowrap; }
		html.ww2-mobile #ww2-game-fullscreen-btn { display:inline-flex; align-items:center; justify-content:center; }
		/* 对局内右上角声音开关：与主界面右上角图标及位置保持统一 */
		#ww2-game-sound-btn { position:fixed !important; top:2.2vh; right:2.2vw; z-index:99993; display:none;
			width:clamp(34px, 5.2vh, 54px); height:clamp(34px, 5.2vh, 54px); padding:0; border:0;
			background:transparent center / contain no-repeat; cursor:pointer;
			transition:transform .12s ease, filter .15s ease; }
		#ww2-game-sound-btn.show { display:block; }
		#ww2-game-sound-btn:hover { filter:brightness(1.2) drop-shadow(0 0 10px rgba(255,200,120,.55)); }
		#ww2-game-sound-btn:active { transform:scale(.94); filter:brightness(1.35); }
		/* 剩余牌数：移至屏幕上方中间，贴近顶边，字号偏小且统一宋体 */
		#window > .touchinfo.right {
			position:fixed !important;
			top:max(1px, env(safe-area-inset-top)) !important;
			left:50% !important;
			right:auto !important;
			transform:translateX(-50%) !important;
			text-align:center !important;
			padding:0 10px !important;
			margin:0 !important;
			font-family:"Songti SC","STSong","SimSun","WW2Songti",serif !important;
			font-size:12px !important;
			line-height:1.3 !important;
			color:rgba(242, 229, 198, 0.88) !important;
			text-shadow:0 1px 3px rgba(0, 0, 0, 0.85) !important;
			pointer-events:none !important;
			white-space:nowrap !important;
			z-index:99990 !important;
		}
		#time {
			top:max(2px, env(safe-area-inset-top)) !important;
		}
		#time, #time > div {
			font-family:"Songti SC","STSong","SimSun","WW2Songti",serif !important;
			font-size:12px !important;
			color:rgba(242, 229, 198, 0.88) !important;
			text-shadow:0 1px 3px rgba(0, 0, 0, 0.85) !important;
		}
		#ww2-bgm-label { position:fixed !important; right:12px; bottom:12px; left:auto !important; top:auto !important;
			height:32px; width:auto; min-width:0; max-width:min(360px, calc(100vw - 24px)); padding:0 10px; border:1px solid #8b6b42; border-radius:4px;
			background:#241b16d9; color:#e8d3a7; font-size:12px; line-height:30px; white-space:nowrap; overflow:hidden;
			text-overflow:ellipsis; box-sizing:border-box; font-family:"Songti SC","STSong","SimSun","WW2Songti",serif; z-index:1; }
		.ww2-game-panel { position:absolute; top:40px; left:0; min-width:210px; padding:7px; background:#241b16f5;
			border:1px solid #a17e4b; border-radius:7px; box-shadow:0 12px 28px #000a; display:none; z-index:99994;
			font-family:"Songti SC","STSong","SimSun","WW2Songti",serif; }
		.ww2-game-panel.show { display:block; }
		.ww2-game-panel .item { display:flex; align-items:center; gap:8px; width:100%; padding:9px 10px; border:0;
			border-radius:4px; background:transparent; color:#ead7b2; font-size:14px; text-align:left; cursor:pointer;
			font-family:inherit; box-sizing:border-box; }
		.ww2-game-panel .item:hover { background:#5a3b29; color:#fff0cf; }
		.ww2-game-panel .item.danger { color:#ffb7a3; }
		.ww2-game-panel .check { display:flex; align-items:center; gap:8px; padding:8px 10px; color:#ead7b2; font-size:14px; cursor:pointer; }
		.ww2-game-panel .check input { accent-color:#a17e4b; }
		#ww2-game-audio-panel { width:270px; min-width:270px; }
		#ww2-game-audio-panel.is-muted .ww2-audio-row { opacity:.55; }
		#ww2-game-audio-panel .ww2-audio-row { position:relative !important; display:block !important; padding:8px 10px 12px; color:#ead7b2; font-size:13px; transition:opacity .15s; }
		#ww2-game-audio-panel .ww2-audio-head { position:relative !important; display:flex !important; justify-content:space-between; align-items:center; margin-bottom:8px; color:#e8d3a7; }
		#ww2-game-audio-panel .ww2-audio-head span:last-child { color:#c9a46a; font-size:12px; }
		#ww2-game-audio-panel input[type=range] { position:relative !important; display:block !important; width:100%; height:6px; margin:0; border-radius:4px; accent-color:#b08a54; -webkit-appearance:none; appearance:none; background:#4a3526; cursor:pointer; }
		#ww2-game-audio-panel input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; appearance:none; width:16px; height:16px; border-radius:50%; background:#e2c188; border:1px solid #6b4a2c; box-shadow:0 1px 4px #0008; }
		#ww2-game-audio-panel input[type=range]::-moz-range-thumb { width:16px; height:16px; border-radius:50%; background:#e2c188; border:1px solid #6b4a2c; }
		@media (max-width:700px), (orientation:landscape) and (max-height:620px) {
			#ww2-game-top { top:max(6px, env(safe-area-inset-top)); left:max(8px, env(safe-area-inset-left)); gap:5px; }
			#ww2-game-menu-btn, #ww2-audio-btn, #ww2-game-fullscreen-btn { height:30px; min-width:50px; padding:0 9px; font-size:12px; line-height:28px; }
			#ww2-audio-btn { min-width:30px; padding:0 7px; font-size:15px; }
			#ww2-game-sound-btn { top:max(6px, env(safe-area-inset-top)); right:max(10px, env(safe-area-inset-right));
				width:clamp(34px, 8.2vh, 46px); height:clamp(34px, 8.2vh, 46px); }
			#window > .touchinfo.right { top:max(1px, env(safe-area-inset-top)) !important; font-size:11px !important; }
			#ww2-bgm-label { right:12px; bottom:10px; width:auto; max-width:calc(100vw - 24px);
				height:28px; font-size:11px; line-height:26px; padding:0 8px; }
		}
	`;
	document.head.appendChild(s);
}

export function installGameControls(): void {
	if (typeof document === "undefined" || (window as any).__ww2GameControls) return;
	(window as any).__ww2GameControls = true;
	style();
	hideNativeButtons();

	const top = mk("div"); top.id = "ww2-game-top";
	const menuBtn = mk("button", "", "菜单"); menuBtn.id = "ww2-game-menu-btn"; menuBtn.type = "button";
	const audioBtn = mk("button", "", "🎵"); audioBtn.id = "ww2-audio-btn"; audioBtn.type = "button";
	const gameFsBtn = mk("button", "", isFullscreenActive() ? "退出全屏" : "全屏"); gameFsBtn.id = "ww2-game-fullscreen-btn"; gameFsBtn.type = "button";
	const bgmLabel = mk("div", "", "BGM：无"); bgmLabel.id = "ww2-bgm-label";
	top.append(menuBtn, audioBtn, gameFsBtn, bgmLabel);
	document.body.appendChild(top);
	syncFullscreenButton();

	const soundBtn = mk("button", "ww2-sound-btn") as HTMLButtonElement;
	soundBtn.id = "ww2-game-sound-btn";
	soundBtn.type = "button";
	document.body.appendChild(soundBtn);

	const menuPanel = mk("div", "ww2-game-panel"); menuPanel.id = "ww2-game-menu-panel";
	const exitItem = mk("button", "item danger", "退出"); exitItem.type = "button";
	const restartItem = mk("button", "item", "重新开始"); restartItem.type = "button";
	const helpItem = mk("button", "item", "帮助"); helpItem.type = "button";

	const cardVoice = mk("input") as HTMLInputElement; cardVoice.type = "checkbox";
	cardVoice.checked = !!(lib.config as any).background_audio;
	const cardLabel = mk("label", "check");
	cardLabel.append(cardVoice, document.createTextNode("卡牌语音打开"));
	const skillVoice = mk("input") as HTMLInputElement; skillVoice.type = "checkbox";
	skillVoice.checked = !!(lib.config as any).background_speak;
	const skillLabel = mk("label", "check");
	skillLabel.append(skillVoice, document.createTextNode("台词语音打开"));
	menuPanel.append(exitItem, restartItem, helpItem, cardLabel, skillLabel);
	top.appendChild(menuPanel);

	const audioPanel = mk("div", "ww2-game-panel"); audioPanel.id = "ww2-game-audio-panel";

	const syncMuteUI = () => {
		const muted = isSoundMuted();
		const label = muted ? "声音已关闭" : "声音已开启";
		soundBtn.style.backgroundImage = `url("extension/ww2kill/image/ui/icon-${muted ? "muted" : "sound"}.png")`;
		soundBtn.title = label;
		soundBtn.setAttribute("aria-label", label);
		audioPanel.classList.toggle("is-muted", muted);
		audioBtn.classList.toggle("muted", muted);
		audioBtn.title = muted ? "声音已关闭（点击调节音量）" : "音量设置";
	};
	soundBtn.onclick = e => {
		e.stopPropagation();
		setMenuMuted(!isSoundMuted());
		syncMuteUI();
	};
	syncMuteUI();

	const bgmRow = mk("div", "ww2-audio-row");
	const bgmHead = mk("div", "ww2-audio-head"); bgmHead.append(mk("span", "", "BGM 音量"), mk("span", "", ""));
	const bgmSlider = mk("input") as HTMLInputElement; bgmSlider.type = "range"; bgmSlider.min = "0"; bgmSlider.max = "100"; bgmSlider.value = String(Math.round(bgmVolume() * 100));
	bgmHead.lastElementChild!.textContent = bgmSlider.value + "%";
	bgmRow.append(bgmHead, bgmSlider);
	const sfxRow = mk("div", "ww2-audio-row");
	const sfxHead = mk("div", "ww2-audio-head"); sfxHead.append(mk("span", "", "音效音量"), mk("span", "", ""));
	const sfxSlider = mk("input") as HTMLInputElement; sfxSlider.type = "range"; sfxSlider.min = "0"; sfxSlider.max = "100"; sfxSlider.value = String(Math.round(effectVolume() * 100));
	sfxHead.lastElementChild!.textContent = sfxSlider.value + "%";
	sfxRow.append(sfxHead, sfxSlider);
	audioPanel.append(bgmRow, sfxRow);
	top.appendChild(audioPanel);

	const closePanels = () => {
		menuPanel.classList.remove("show");
		audioPanel.classList.remove("show");
	};
	const stop = (e: Event) => e.stopPropagation();
	for (const el of [top, menuPanel, audioPanel, menuBtn, audioBtn, gameFsBtn, soundBtn, bgmLabel]) {
		for (const type of ["click", "mousedown", "mouseup", "touchstart", "touchend", "keydown", "keyup"]) el.addEventListener(type, stop, false);
	}
	menuBtn.onclick = e => {
		e.stopPropagation();
		const open = menuPanel.classList.contains("show");
		closePanels();
		if (!open) {
			menuPanel.classList.add("show");
		}
	};
	gameFsBtn.onclick = e => {
		e.stopPropagation();
		toggleFullscreen();
		syncFullscreenButton();
	};
	audioBtn.onclick = e => {
		e.stopPropagation();
		const open = audioPanel.classList.contains("show");
		closePanels();
		if (!open) {
			syncMuteUI();
			bgmSlider.value = String(Math.round(bgmVolume() * 100));
			sfxSlider.value = String(Math.round(effectVolume() * 100));
			bgmHead.lastElementChild!.textContent = bgmSlider.value + "%";
			sfxHead.lastElementChild!.textContent = sfxSlider.value + "%";
			audioPanel.classList.add("show");
		}
	};
	document.addEventListener("click", closePanels);
	document.addEventListener("keydown", e => { if (e.key === "Escape") closePanels(); });

	bgmSlider.oninput = () => {
		const v = Number(bgmSlider.value) / 100;
		bgmHead.lastElementChild!.textContent = bgmSlider.value + "%";
		setBgmVolume(v);
	};
	sfxSlider.oninput = () => {
		const v = Number(sfxSlider.value) / 100;
		sfxHead.lastElementChild!.textContent = sfxSlider.value + "%";
		setEffectVolume(v);
	};
	cardVoice.onchange = () => {
		(lib.config as any).background_audio = cardVoice.checked;
		saveConfig("background_audio", cardVoice.checked);
	};
	skillVoice.onchange = () => {
		(lib.config as any).background_speak = skillVoice.checked;
		saveConfig("background_speak", skillVoice.checked);
	};

	exitItem.onclick = () => {
		try {
			(_status as any).reloading = true;
			window.onbeforeunload = null;
			localStorage.removeItem(lib.configprefix + "directstart");
			localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
		} catch {}
		location.reload();
	};
	restartItem.onclick = () => {
		try {
			(_status as any).reloading = true;
			window.onbeforeunload = null;
			localStorage.setItem(lib.configprefix + "directstart", "true");
			localStorage.setItem(lib.configprefix + "ww2kill_allow_directstart", "1");
			localStorage.setItem(lib.configprefix + "ww2kill_landing", "1");
		} catch {}
		location.reload();
	};
	helpItem.onclick = e => {
		e.stopPropagation();
		closePanels();
		showWw2Help();
	};

	let lastLabel = "";
	const tick = () => {
		const visible = inGame();
		top.classList.toggle("show", visible);
		soundBtn.classList.toggle("show", visible);
		hideNativeButtons();
		if (visible) {
			const label = currentBgmLabel();
			if (label !== lastLabel) {
				lastLabel = label;
				bgmLabel.textContent = `BGM：${label}`;
			}
			cardVoice.checked = !!(lib.config as any).background_audio;
			skillVoice.checked = !!(lib.config as any).background_speak;
			syncMuteUI();
			syncFullscreenButton();
		}
	};
	tick();
	setInterval(tick, 500);
}
