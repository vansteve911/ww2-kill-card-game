/**
 * 二战杀统一入口：隐藏无名杀自带模式/武将入口，只保留四种用途。
 */
import { lib, game, ui, get, _status } from "noname";
import characters from "../data/characters.json";
import skills from "../data/skills.json";
import rename from "../data/rename.json";
import { openTestPanel } from "./testPanel.js";
import { openIdentityTestPanel } from "./identityTestPanel.js";
import { makeIntroCard } from "./characterCards.js";
import { showCardDetail } from "./cardDetail.js";
import { mountWaitingRoomBar } from "./waitingRoomBar.js";
import { setMenuMuted } from "./bgm.js";
import {
	runFirstScreenLoading,
	runInGameLoading,
	dismissBootLoadingImmediately,
	isLoadingScreenActive,
} from "./loadingScreen.js";

const AXIS_MODE = "axisallies";
const IDENTITY_MODE = "ww2identity";
const LANDING_KEY = () => lib.configprefix + "ww2kill_landing";

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}

function installStyle(): void {
	if (document.getElementById("ww2-landing-style")) return;
	const s = mk("style");
	s.id = "ww2-landing-style";
	s.textContent = `
		body.ww2-landing #window { display: none !important; }
		#ww2-landing { position: fixed; inset: 0; z-index: 100000; display: flex; align-items: flex-start;
			justify-content: center; overflow-y: auto; padding-top: 72px; box-sizing: border-box;
			background: #0c0906; color: #f2e6d2;
			font-family: "SimSun", "中易宋体", "STSong", "Songti SC", "Songti TC", "WW2Songti", serif; }
		#ww2-landing .landing-bg { position: fixed; inset: 0; opacity: 0; transition: opacity .6s ease; overflow: hidden; }
		#ww2-landing .landing-bg.on { opacity: 1; }
		#ww2-landing .landing-bg::before { content: ""; position: absolute; inset: -60px;
			background-image: inherit; background-size: cover; background-position: center;
			filter: blur(30px) brightness(.45); transform: scale(1.06); }
		#ww2-landing .landing-bg .sharp { position: absolute; inset: 0;
			background-image: inherit; background-size: auto 100%; background-position: center;
			background-repeat: no-repeat; }
		#ww2-landing .landing-scrim { position: fixed; inset: 0; background: rgba(12, 9, 6, .38); }
		#ww2-landing .landing-caption { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
			z-index: 2; max-width: 92vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
			font-size: 13px; letter-spacing: .08em; color: rgba(242, 230, 210, .8);
			text-shadow: 0 1px 8px rgba(0, 0, 0, .85); transition: opacity .3s ease; }
		#ww2-landing .landing-box { position: relative; z-index: 1; width: min(1320px, 94vw); text-align: center;
			display: flex; flex-direction: column; align-items: center; margin: 0 auto; }
		#ww2-landing .landing-head { display: flex; flex-direction: column; align-items: center;
			justify-content: center; width: 100%; height: 210px; margin: 0 auto 24px; }
		#ww2-landing h1 { margin: 0; font-size: clamp(46px, 7vw, 84px); letter-spacing: .14em; font-weight: 700;
			color: #e8c273;
			background: linear-gradient(180deg, #f8e7bb 0%, #e2bd76 45%, #a9762f 100%);
			-webkit-background-clip: text; background-clip: text;
			-webkit-text-fill-color: transparent !important;
			text-shadow: 0 3px 12px rgba(0, 0, 0, .55); }
		#ww2-landing .sub { margin: 10px 0 0; font-size: 16px; letter-spacing: .42em; font-weight: 700;
			background: linear-gradient(180deg, #f8e7bb 0%, #e2bd76 55%, #a9762f 100%);
			-webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent !important;
			text-shadow: 0 0 10px rgba(255,214,150,.6), 0 0 24px rgba(255,186,96,.35); }
		#ww2-landing .landing-panel { width: min(940px, 88vw); height: clamp(440px, 58vh, 560px);
			box-sizing: border-box; display: flex; flex-direction: column; align-items: center;
			justify-content: center; overflow-y: auto;
			background: rgba(52, 52, 52, .56); border: 1px solid rgba(255,255,255,.14);
			border-radius: 18px; padding: 24px 38px; box-shadow: 0 24px 60px rgba(0,0,0,.35); }


		#ww2-landing .landing-account { display: flex; align-items: center; justify-content: flex-end; gap: 10px;
			margin-bottom: 14px; color: #c9b795; font-size: 13px; }
		#ww2-landing .landing-account button { padding: 5px 12px; font-size: 13px; border-radius: 4px; }
		#ww2-landing .menu-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
		#ww2-landing .landing-box button { border: 1px solid rgba(206,170,104,.55); border-radius: 6px; background: rgba(16,14,11,.32);
			color: #f4e8cf; padding: 21px 16px; font-size: 18px; letter-spacing: .08em; cursor: pointer;
			font-family: inherit; transition: background .2s, border-color .2s, box-shadow .2s; }
		#ww2-landing .landing-box button:hover { background: rgba(206,170,104,.16); border-color: #d9b573;
			box-shadow: inset 0 0 0 1px rgba(217,181,115,.2), 0 0 22px rgba(217,181,115,.16); }
		#ww2-landing .landing-box button.primary { background: rgba(120,32,26,.92); border-color: rgba(255,190,140,.45); color: #fff6e6; }
		#ww2-landing .landing-box button.primary:hover { background: rgba(140,40,32,.95); }
		/* 登录后的主菜单面板：按参考图放大按钮与间距 */
		#ww2-landing .main-panel { width: min(860px, 64vw); height: auto; min-height: 0;
			padding: 24px 30px 28px; }
		/* 人数选择页：复用主菜单面板与按钮体系 */
		#ww2-landing .sizes-panel { width: min(860px, 64vw); height: auto; min-height: 0;
			padding: 22px 30px 24px; gap: 12px; }
		#ww2-landing .sizes-title { font-size: 22px; font-weight: 700; color: #f1c75b; letter-spacing: .06em; }
		#ww2-landing .sizes-panel .sizes { display: grid; grid-template-columns: 1fr 1fr; gap: 16px;
			width: 100%; max-width: 760px; margin: 0; }
		#ww2-landing .sizes-panel .sizes button { width: 100%; min-width: 0; height: 64px;
			box-sizing: border-box; padding: 0 16px; font-size: 19px; }
		#ww2-landing .sizes-actions { display: flex; justify-content: center; gap: 14px; margin-top: 4px; }
		#ww2-landing .sizes-actions button { min-width: 120px; height: 40px; padding: 0 18px; font-size: 15px; }
		#ww2-landing .main-panel .landing-account { margin-bottom: 16px; }
		#ww2-landing .main-panel .menu-btns { gap: 20px; }
		#ww2-landing .main-panel .menu-btns button { box-sizing: border-box; height: 64px; padding: 0 16px; font-size: 19px; }
		#ww2-landing .main-panel .landing-account button { height: 32px; padding: 0 14px; font-size: 14px; }
		#ww2-landing .hint { display: none; }
		.ww2-about p { margin: 14px 0; color: #dcd2c2; font-size: 16px; line-height: 1.95; }
		#ww2-landing .sizes { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin: 20px 0; }
		#ww2-landing .sizes button { min-width: 120px; }
		#ww2-landing .back { margin-top: 14px; background: #1b1511; border-color: #554431; }
		#ww2-landing-modal { position: fixed; inset: 0; z-index: 100001; background: rgba(0,0,0,.75);
			display: flex; align-items: center; justify-content: center; padding: 12px; box-sizing: border-box; }
		#ww2-landing-modal .box { width: min(880px, 96vw); height: 84vh; display: flex; flex-direction: column;
			background: #1d1814; border: 1px solid #6d5634; border-radius: 8px; color: #e9ddc7; }
		#ww2-landing-modal .head { display: flex; gap: 8px; padding: 10px; border-bottom: 1px solid #493a28; }
		#ww2-landing-modal .head .title { flex: 1; color: #f1c75b; font-size: 18px; }
		#ww2-landing-modal .head button { min-width: 64px; height: 32px; padding: 0 14px; box-sizing: border-box;
			background: #2b2118; border: 1px solid #8a6b3f; border-radius: 5px; color: #e8d3a7;
			font-family: inherit; font-size: 14px; cursor: pointer; transition: background .2s, color .2s; }
		#ww2-landing-modal .head button:hover { background: #5a3b29; color: #fff3cf; }
		#ww2-landing-modal .tabs { display: flex; gap: 6px; padding: 8px 10px; }
		#ww2-landing-modal .tabs button { padding: 5px 12px; }
		#ww2-landing-modal .content { flex: 1; overflow-y: auto; padding: 4px 14px 16px; }
		#ww2-landing-modal .entry { padding: 8px 10px; margin: 6px 0; background: #282019; border-left: 3px solid #7b2d26; }
		#ww2-landing-modal .entry b { color: #f1c75b; }
		#ww2-landing-modal .entry p { margin: 4px 0 0; color: #c7b9a6; font-size: 13px; line-height: 1.5; }
		/* 管理员后台 */
		/* 账号与管理弹层（与「帮助」「多人联机」统一复古军事弹层体系） */
		.ww2-manage-modal .ww2-archive-tab {
			width: clamp(164px, 19vw, 248px);
			letter-spacing: .06em !important;
			white-space: nowrap !important;
		}
		.ww2-manage-modal .ww2-archive-body,
		.ww2-manage-modal .ww2-archive-body * { position: static !important; box-sizing: border-box !important; }
		.ww2-settings-body {
			flex: 1 1 auto !important;
			min-height: 0 !important;
			padding: clamp(18px, 3vh, 30px) clamp(24px, 4vw, 48px) !important;
			overflow-y: auto !important;
			display: flex !important;
			flex-direction: column !important;
			gap: 18px !important;
			text-align: left !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			color: #eadcc0 !important;
		}
		.ww2-settings-card {
			width: 100% !important;
			max-width: 820px !important;
			margin: 0 auto !important;
			padding: 20px 24px !important;
			background: rgba(14, 11, 8, .48) !important;
			border: 1px solid rgba(188, 158, 108, .38) !important;
			border-radius: 6px !important;
			display: flex !important;
			flex-direction: column !important;
			gap: 14px !important;
		}
		.ww2-settings-card h4 {
			margin: 0 !important;
			color: #f3d79e !important;
			font-size: clamp(16px, 2.2vh, 20px) !important;
			font-weight: 700 !important;
			letter-spacing: .08em !important;
		}
		.ww2-settings-row { display: flex !important; align-items: center !important; gap: 12px !important; flex-wrap: wrap !important; }
		.ww2-settings-label { width: 92px !important; color: #d8c6a4 !important; font-size: clamp(14px, 2vh, 17px) !important; font-weight: 700 !important; flex: none !important; }
		.ww2-settings-value { color: #f7ecd4 !important; font-size: clamp(14px, 2vh, 17px) !important; word-break: break-all !important; }
		.ww2-settings-input {
			flex: 1 !important;
			min-width: 220px !important;
			max-width: 420px !important;
			padding: 9px 13px !important;
			border-radius: 5px !important;
			border: 1px solid rgba(196, 166, 112, .55) !important;
			background: rgba(16, 13, 10, .82) !important;
			color: #f7ecd4 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(14px, 2vh, 17px) !important;
			outline: none !important;
		}
		.ww2-settings-input:focus {
			border-color: #e2bd72 !important;
			box-shadow: 0 0 0 2px rgba(226, 189, 114, .22) !important;
		}
		.ww2-settings-input::placeholder { color: rgba(214, 197, 163, .55) !important; }
		.ww2-settings-btn {
			padding: 8px 20px !important;
			border-radius: 5px !important;
			border: 1px solid rgba(214, 174, 104, .75) !important;
			background: #6b2b22 !important;
			color: #fff2d8 !important;
			cursor: pointer !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(14px, 1.9vh, 16px) !important;
			font-weight: 700 !important;
			transition: filter .15s ease !important;
		}
		.ww2-settings-btn:hover:not(:disabled) { filter: brightness(1.15) !important; }
		.ww2-settings-btn:disabled { opacity: .55 !important; cursor: wait !important; }
		.ww2-settings-msg { font-size: clamp(13px, 1.8vh, 15px) !important; min-height: 20px !important; color: #ffb4a8 !important; }
		.ww2-settings-msg.ok { color: #9be8b4 !important; }

		.ww2-admin-body {
			flex: 1 1 auto !important;
			min-height: 0 !important;
			overflow-y: auto !important;
			-webkit-overflow-scrolling: touch !important;
			display: flex !important;
			flex-direction: column !important;
			padding: clamp(14px, 2.4vh, 22px) clamp(20px, 3.5vw, 40px) !important;
			gap: 12px !important;
			text-align: left !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			color: #eadcc0 !important;
		}
		.ww2-admin-stats { display: flex !important; gap: 12px !important; }
		.ww2-admin-stat {
			flex: 1 !important;
			padding: 12px 16px !important;
			background: rgba(14, 11, 8, .48) !important;
			border: 1px solid rgba(188, 158, 108, .38) !important;
			border-radius: 6px !important;
		}
		.ww2-admin-stat b { display: block !important; color: #f3d79e !important; font-size: 22px !important; margin-bottom: 2px !important; }
		.ww2-admin-stat span { color: #bfb095 !important; font-size: 13px !important; }
		.ww2-admin-toolbar { display: flex !important; gap: 10px !important; align-items: center !important; flex-wrap: wrap !important; }
		.ww2-admin-toolbar button {
			padding: 7px 16px !important;
			border-radius: 5px !important;
			border: 1px solid rgba(206, 170, 104, .6) !important;
			background: rgba(48, 36, 24, .88) !important;
			color: #f3dfb8 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 14px !important;
			font-weight: 700 !important;
			cursor: pointer !important;
		}
		.ww2-admin-toolbar button.primary { background: #6b2b22 !important; border-color: rgba(214, 174, 104, .75) !important; color: #fff2d8 !important; }
		.ww2-admin-toolbar button:hover:not(:disabled) { filter: brightness(1.14) !important; }
		.ww2-admin-note { margin-left: auto !important; color: #bfb095 !important; font-size: 13px !important; }
		.ww2-admin-invite {
			padding: 10px 14px !important;
			background: rgba(28, 62, 42, .85) !important;
			border: 1px solid #4d8f64 !important;
			border-radius: 5px !important;
			color: #c9f7d8 !important;
			font-size: 14px !important;
			display: none !important;
		}
		.ww2-admin-invite.show { display: flex !important; gap: 10px !important; align-items: center !important; flex-wrap: wrap !important; }
		.ww2-admin-invite button {
			padding: 4px 10px !important;
			background: #2d5a3d !important;
			border: 1px solid #5aa372 !important;
			color: #e7ffef !important;
			border-radius: 4px !important;
			cursor: pointer !important;
		}
		.ww2-admin-unused {
			flex: none !important;
			padding: 10px 12px !important;
			background: rgba(36, 28, 22, .9) !important;
			border: 1px solid #4e3d2b !important;
			border-radius: 6px !important;
		}
		.ww2-admin-unused-head {
			display: flex !important;
			align-items: center !important;
			justify-content: space-between !important;
			margin-bottom: 8px !important;
			font-size: 13px !important;
			color: #f1c75b !important;
			font-weight: 700 !important;
		}
		.ww2-admin-unused-list {
			display: flex !important;
			flex-wrap: wrap !important;
			gap: 8px !important;
			max-height: 112px !important;
			overflow-y: auto !important;
			-webkit-overflow-scrolling: touch !important;
			padding-right: 4px !important;
		}
		.ww2-admin-unused-chip {
			display: inline-flex !important;
			align-items: center !important;
			gap: 6px !important;
			padding: 5px 10px !important;
			border-radius: 5px !important;
			background: #2f2419 !important;
			border: 1px solid #6b5636 !important;
			color: #f6e7c8 !important;
			font-family: ui-monospace, SFMono-Regular, Menlo, monospace !important;
			font-size: 13px !important;
			cursor: pointer !important;
		}
		.ww2-admin-unused-chip:hover {
			background: #463423 !important;
			border-color: #c9a46a !important;
		}
		.ww2-admin-unused-chip.copied {
			background: #214a30 !important;
			border-color: #4f9e6c !important;
			color: #c7f7d8 !important;
		}
		.ww2-admin-unused-empty {
			color: #9c8c77 !important;
			font-size: 12px !important;
		}
		.ww2-admin-error {
			padding: 8px 12px !important;
			background: rgba(74, 32, 28, .9) !important;
			border: 1px solid #9e453b !important;
			border-radius: 5px !important;
			color: #ffc2b8 !important;
			font-size: 13px !important;
			display: none !important;
		}
		.ww2-admin-error.show { display: block !important; }
		.ww2-admin-scroll {
			flex: 1 1 auto !important;
			overflow: auto !important;
			min-height: 120px !important;
			background: rgba(14, 11, 8, .42) !important;
			border: 1px solid rgba(188, 158, 108, .32) !important;
			border-radius: 6px !important;
			padding: 0 12px 12px !important;
		}
		.ww2-admin-table { min-width: 720px !important; }
		.ww2-admin-row {
			display: grid !important;
			grid-template-columns: minmax(200px, 1.5fr) 76px minmax(130px, .8fr) 110px 136px !important;
			gap: 10px !important;
			align-items: center !important;
			padding: 10px 8px !important;
			border-bottom: 1px solid rgba(188, 158, 108, .22) !important;
			font-size: 14px !important;
		}
		.ww2-admin-row.head {
			color: #d8c29a !important;
			font-size: 13px !important;
			font-weight: 700 !important;
			letter-spacing: .06em !important;
			border-bottom-color: rgba(206, 170, 104, .45) !important;
		}
		.ww2-admin-row .email { color: #f4e8d2 !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; }
		.ww2-admin-row .muted { color: #b8a88d !important; overflow: hidden !important; text-overflow: ellipsis !important; white-space: nowrap !important; }
		.ww2-admin-role {
			display: inline-block !important;
			padding: 2px 8px !important;
			border-radius: 4px !important;
			font-size: 12px !important;
			background: rgba(88, 72, 52, .65) !important;
			color: #e2d2b5 !important;
		}
		.ww2-admin-role.admin { background: #6b2b22 !important; color: #ffe0d2 !important; }
		.ww2-admin-row button {
			padding: 5px 10px !important;
			background: rgba(48, 36, 24, .88) !important;
			border: 1px solid rgba(196, 166, 112, .55) !important;
			color: #eedbb4 !important;
			border-radius: 4px !important;
			cursor: pointer !important;
			font-size: 12px !important;
		}
		.ww2-admin-row button:disabled { opacity: .55 !important; cursor: wait !important; }
		.ww2-admin-empty { padding: 28px 8px !important; color: #b8a88d !important; text-align: center !important; font-size: 14px !important; }
		.ww2-manage-panel-hidden { display: none !important; }
		@media (max-width: 680px) {
			.ww2-admin-stats { flex-direction: column !important; }
			.ww2-admin-note { display: none !important; }
		}
		/* 无名杀全局把 div 设成 absolute，登录卡片需要恢复普通文档流 */
		#ww2-landing .ww2-auth-shell,
		#ww2-landing .ww2-auth-shell * { position: static !important; box-sizing: border-box; }
		#ww2-landing .ww2-auth-shell { position: relative !important; }
		#ww2-landing .ww2-auth-card { position: relative !important; }
		#ww2-landing .landing-box,
		#ww2-landing .landing-box * { position: static !important; }
		#ww2-landing .landing-box { position: relative !important; }
		/* 内测登录/注册 */
		#ww2-landing .landing-head .brand-logo { display: block; width: min(600px, 90vw); height: auto;
			max-height: 100%; object-fit: contain; }
		.ww2-auth-card { width: 100%; box-sizing: border-box; padding: 0; position: relative;
			font-size: 17px; line-height: 1.7; }
		.ww2-auth-head { margin-bottom: 16px; padding-top: 24px; text-align: center; }
		.ww2-auth-head h2 { margin: 0 0 4px; color: #f1c75b; font-size: 17px; font-weight: 700; letter-spacing: .06em; }
		.ww2-auth-head .auth-lead { margin: 0; color: #9d8b74; font-size: 17px; }
		.ww2-auth-tabs { position: relative; display: flex; justify-content: center; gap: 8px;
			margin: 8px 0 24px; }
		.ww2-auth-tabs::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0;
			height: 1px; background: rgba(255, 255, 255, .22); }
		.ww2-auth-tabs button { position: relative; z-index: 1; display: flex; align-items: center;
			justify-content: center; box-sizing: border-box; width: 132px; height: 46px; padding: 0;
			line-height: 1; border: 1px solid rgba(206, 170, 104, .5); border-bottom: 0;
			border-radius: 8px 8px 0 0; background: rgba(16, 14, 11, .28); color: #c9b795;
			font-family: inherit; font-size: 17px; letter-spacing: .1em; cursor: pointer;
			transition: background .2s, color .2s, border-color .2s; }
		.ww2-auth-tabs button:hover { color: #f1e3c8; border-color: rgba(206, 170, 104, .8); }
		.ww2-auth-tabs button.active { background: rgba(52, 52, 52, .92); color: #f1c75b;
			border-color: rgba(206, 170, 104, .85); }
		.ww2-auth-tabs button.active::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px;
			height: 2px; background: rgba(52, 52, 52, .98); }
		.ww2-auth-form { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 600px;
			margin: 0 auto; }
		.ww2-field { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; width: 100%; }
		.ww2-field label { display: block; margin: 0; width: 96px; flex: none; color: #c9b795; font-size: 17px;
			letter-spacing: .04em; text-align: right; }
		.ww2-field input { flex: 1 1 300px; min-width: 0; box-sizing: border-box; padding: 10px 11px;
			background: rgba(245, 240, 230, .92); color: #2b2216; border: 1px solid rgba(0, 0, 0, .18);
			border-radius: 5px; font-family: inherit; font-size: 17px; outline: none; }
		.ww2-field input:focus { border-color: #c69a5a; box-shadow: 0 0 0 2px rgba(198, 154, 90, .2); }
		.ww2-field .hint-line { flex-basis: 100%; margin: 0 0 0 110px; color: #8f7f6b; font-size: 13px; }
		.ww2-auth-forgot { text-align: center; margin-top: 8px; }
		.ww2-auth-submit { display: flex; align-items: center; justify-content: center; box-sizing: border-box;
			width: 420px; max-width: 100%; align-self: center; height: 50px; padding: 0; border: 1px solid #c69a5a !important; border-radius: 6px;
			background: #7b2d26 !important; color: #fff; font-family: inherit; font-size: 17px;
			letter-spacing: .08em; cursor: pointer; }
		.ww2-auth-submit:disabled { opacity: .55; cursor: wait; }
		.ww2-auth-link { border: 0 !important; background: none !important; color: #c9a46a; padding: 0 !important;
			font-family: inherit; font-size: 17px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
		.ww2-auth-error { display: none; padding: 9px 10px; border-radius: 6px; background: #4a201c;
			border: 1px solid #8d3c33; color: #ffb4a8; font-size: 17px; line-height: 1.5; margin-top: 12px; }
		.ww2-auth-error.show { display: block; }
		.ww2-auth-error.ok { background: #1f3a28; border-color: #3c7a51; color: #b9f0c9; }
		.ww2-auth-foot { margin-top: 14px; color: #8f7f6b; font-size: 17px; line-height: 1.7; text-align: center; }
		.ww2-auth-back { margin-top: 12px; }
		.ww2-auth-back button { display: flex; align-items: center; justify-content: center; box-sizing: border-box;
			width: 100%; height: 46px; padding: 0; background: rgba(16, 14, 11, .32); color: #c9b79d;
			border: 1px solid rgba(206, 170, 104, .45); border-radius: 6px; font-family: inherit;
			font-size: 17px; cursor: pointer; }
		@media (max-width: 760px), (orientation: landscape) and (max-height: 620px) {
			.ww2-auth-shell { grid-template-columns: 1fr; max-height: 94vh; }
			.ww2-auth-brand { display: none; }
			#ww2-landing h1 { font-size: 38px; }
		}
		@media (orientation: landscape) and (max-height: 620px) {
			#ww2-landing h1 { font-size: 42px; }
			#ww2-landing .sub { margin-bottom: 12px; }
			#ww2-landing .landing-box button { padding: 9px 12px; font-size: 15px; }
			#ww2-landing .menu-btns { gap: 8px; }
		}
		#ww2-landing-modal .box.ww2-archive-box {
			width: min(1360px, 95vw);
			height: min(92vh, 920px);
			max-height: 94vh;
			position: relative !important;
			display: flex !important;
			flex-direction: column !important;
			overflow: hidden !important;
			border-radius: 3px !important;
			border: 2px solid #596068 !important;
			background:
				repeating-linear-gradient(
					180deg,
					rgba(255, 255, 255, .018) 0px,
					rgba(255, 255, 255, .018) 1px,
					transparent 1px,
					transparent 4px
				),
				radial-gradient(ellipse at 50% 0%, rgba(110, 122, 136, .22) 0%, transparent 58%),
				linear-gradient(180deg, #272c31 0%, #1d2126 38%, #16191d 100%) !important;
			box-shadow:
				inset 0 1px 0 rgba(255, 255, 255, .18),
				inset 0 -1px 0 rgba(0, 0, 0, .7),
				inset 0 0 0 4px #1b1f24,
				inset 0 0 0 5px rgba(132, 144, 158, .32),
				0 24px 68px rgba(0, 0, 0, .86) !important;
		}
		#ww2-landing-modal .ww2-archive-box > .ww2-archive-head,
		#ww2-landing-modal .ww2-archive-box > .ww2-archive-divider,
		#ww2-landing-modal .ww2-archive-box > .ww2-archive-body {
			position: relative !important;
			float: none !important;
			width: auto !important;
			left: auto !important;
			right: auto !important;
			top: auto !important;
			bottom: auto !important;
		}
		.ww2-archive-head {
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			flex: 0 0 auto !important;
			padding: 14px 70px 12px !important;
			box-sizing: border-box !important;
			background: linear-gradient(180deg, rgba(44, 49, 56, .68), rgba(24, 28, 33, .45));
		}
		.ww2-archive-tabs {
			position: static !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			gap: clamp(10px, 1.8vw, 24px);
		}
		.ww2-archive-tab {
			position: relative !important;
			width: clamp(128px, 14vw, 210px);
			height: clamp(40px, 5.2vh, 54px);
			padding: 0 !important;
			margin: 0 !important;
			border: 0 !important;
			border-radius: 0 !important;
			background: url("extension/ww2kill/image/ui/plaque-dark.png") center / 100% 100% no-repeat !important;
			box-shadow: none !important;
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			color: #d6c5a3 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(15px, 2.1vh, 21px) !important;
			font-weight: 700 !important;
			letter-spacing: .1em !important;
			text-shadow: 0 1px 2px rgba(0, 0, 0, .9) !important;
			cursor: pointer;
			transition: filter .15s ease, color .15s ease;
		}
		.ww2-archive-tab:hover,
		.ww2-archive-tab.active {
			background-image: url("extension/ww2kill/image/ui/plaque-gold.png") !important;
			color: #fff3d4 !important;
			text-shadow: 0 0 12px rgba(255, 200, 120, .7), 0 1px 2px rgba(0, 0, 0, .95) !important;
		}
		.ww2-archive-tab.active { filter: brightness(1.08); }
		.ww2-archive-head-title {
			position: static !important;
			height: clamp(40px, 5.2vh, 54px);
			display: flex !important;
			align-items: center !important;
			justify-content: center !important;
			color: #f3d79e !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(19px, 2.5vh, 25px) !important;
			font-weight: 700 !important;
			letter-spacing: .18em !important;
			text-shadow: 0 2px 6px rgba(0, 0, 0, .85) !important;
		}
		.ww2-help-modal .ww2-archive-tab {
			width: clamp(164px, 19vw, 248px);
			letter-spacing: .04em !important;
			white-space: nowrap !important;
		}
		.ww2-archive-close {
			position: absolute !important;
			right: 18px !important;
			top: 50% !important;
			transform: translateY(-50%) !important;
			width: clamp(36px, 4.5vh, 46px) !important;
			height: clamp(36px, 4.5vh, 46px) !important;
			padding: 0 !important;
			margin: 0 !important;
			border: 0 !important;
			border-radius: 50% !important;
			background: url("extension/ww2kill/image/ui/btn-close.png") center / 100% 100% no-repeat !important;
			background-color: transparent !important;
			box-shadow: none !important;
			cursor: pointer;
			filter: drop-shadow(0 2px 6px rgba(0, 0, 0, .75));
			transition: filter .15s ease, transform .12s ease;
		}
		.ww2-archive-close:hover { filter: brightness(1.18) drop-shadow(0 0 10px rgba(255, 200, 120, .6)); }
		.ww2-archive-close:active { transform: translateY(-50%) scale(.93) !important; }
		.ww2-archive-divider {
			flex: 0 0 auto !important;
			height: 2px !important;
			margin: 0 22px !important;
			background: linear-gradient(90deg, transparent, rgba(154, 136, 102, .68) 14%, rgba(212, 184, 132, .85) 50%, rgba(154, 136, 102, .68) 86%, transparent) !important;
		}
		.ww2-archive-body {
			flex: 1 1 auto !important;
			min-height: 0 !important;
			display: flex !important;
			flex-direction: column !important;
			overflow: hidden !important;
		}
		.ww2-archive-chars {
			position: relative !important;
			flex: 1 1 auto !important;
			min-height: 0 !important;
			display: flex !important;
			flex-direction: column !important;
			overflow: hidden !important;
		}
		.ww2-intro-countries-stage {
			position: relative !important;
			flex: 0 0 auto !important;
			min-height: 20vh !important;
			height: 20vh !important;
			display: flex !important;
			align-items: center !important;
			overflow: hidden !important;
		}
		.ww2-intro-countries {
			position: static !important;
			width: 100% !important;
			height: 100% !important;
			display: flex !important;
			flex-direction: row !important;
			align-items: center !important;
			justify-content: flex-start !important;
			gap: clamp(14px, 1.8vw, 24px);
			flex-wrap: nowrap !important;
			overflow-x: auto !important;
			overflow-y: hidden !important;
			scroll-behavior: smooth;
			-webkit-overflow-scrolling: touch;
			touch-action: pan-x;
			scrollbar-width: none;
			-ms-overflow-style: none;
			padding: 1vh clamp(46px, 5vw, 68px) !important;
			box-sizing: border-box !important;
		}
		.ww2-intro-countries::-webkit-scrollbar { display: none; }
		.ww2-intro-country {
			position: static !important;
			flex: 0 0 auto !important;
			width: clamp(68px, 15vh, 132px);
			height: clamp(68px, 15vh, 132px);
			padding: 0 !important;
			margin: 0 !important;
			border: 0 !important;
			border-radius: 50% !important;
			background: transparent !important;
			box-shadow: none !important;
			cursor: pointer;
			opacity: .62;
			filter: saturate(.72) brightness(.86);
			transition: transform .18s ease, opacity .18s ease, filter .18s ease;
		}
		.ww2-intro-country:first-child { margin-left: auto !important; }
		.ww2-intro-country:last-child { margin-right: auto !important; }
		.ww2-intro-country img { display: block; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
		.ww2-intro-country:hover { opacity: .94; filter: saturate(1) brightness(1.05); transform: scale(1.06); }
		.ww2-intro-country.active {
			opacity: 1;
			transform: scale(1.13);
			filter: saturate(1.08) brightness(1.08) drop-shadow(0 0 14px rgba(236, 188, 104, .82)) drop-shadow(0 0 4px rgba(255, 224, 158, .9));
		}
		.ww2-country-arrow {
			width: clamp(32px, 3.6vw, 48px) !important;
			height: clamp(26px, 2.8vw, 38px) !important;
		}
		.ww2-intro-divider {
			position: static !important;
			flex: 0 0 auto !important;
			height: 1px !important;
			min-height: 1px !important;
			margin: 0 28px !important;
			background: linear-gradient(90deg, transparent, rgba(145, 154, 165, .36) 16%, rgba(145, 154, 165, .36) 84%, transparent) !important;
		}
		.ww2-intro-stage {
			position: relative !important;
			flex: 1 1 auto !important;
			min-height: 0 !important;
			display: flex !important;
			align-items: center !important;
			overflow: hidden !important;
		}
		.ww2-intro-grid {
			position: static !important;
			display: flex !important;
			flex-direction: row !important;
			flex-wrap: nowrap !important;
			align-items: center !important;
			justify-content: flex-start !important;
			gap: clamp(16px, 2vw, 28px);
			width: 100% !important;
			height: 100% !important;
			padding: 0 clamp(46px, 5vw, 72px) !important;
			box-sizing: border-box !important;
			overflow-x: auto !important;
			overflow-y: hidden !important;
			scroll-behavior: smooth;
			scrollbar-width: none;
			-ms-overflow-style: none;
		}
		.ww2-intro-grid::-webkit-scrollbar { display: none; }
		.ww2-intro-card {
			position: relative !important;
			flex: 0 0 auto !important;
			height: min(88%, 540px) !important;
			width: auto !important;
			aspect-ratio: 985 / 1597 !important;
			cursor: pointer;
			transition: transform .16s ease, filter .16s ease;
		}
		.ww2-intro-card:first-child { margin-left: auto; }
		.ww2-intro-card:last-child { margin-right: auto; }
		.ww2-intro-card .ww2-role-card { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; aspect-ratio: auto !important; }
		.ww2-intro-card:hover { transform: translateY(-4px) scale(1.015); filter: brightness(1.06); }
		.ww2-intro-arrow {
			position: absolute !important;
			top: 50% !important;
			transform: translateY(-50%) !important;
			z-index: 15 !important;
			width: clamp(38px, 4.6vw, 62px) !important;
			height: clamp(30px, 3.6vw, 48px) !important;
			padding: 0 !important;
			margin: 0 !important;
			border: 0 !important;
			background: url("extension/ww2kill/image/ui/arrow-right.png") center / contain no-repeat !important;
			background-color: transparent !important;
			box-shadow: none !important;
			cursor: pointer;
			opacity: .92;
			filter: drop-shadow(0 3px 10px rgba(0, 0, 0, .85));
			transition: opacity .15s ease, transform .15s ease, filter .15s ease;
		}
		.ww2-intro-arrow.left { left: 10px !important; transform: translateY(-50%) scaleX(-1) !important; }
		.ww2-intro-arrow.right { right: 10px !important; }
		.ww2-intro-arrow:hover { opacity: 1; filter: brightness(1.2) drop-shadow(0 0 12px rgba(255, 200, 120, .65)); }
		.ww2-intro-arrow.hidden { opacity: 0 !important; pointer-events: none !important; }
		.ww2-intro-empty { width: 100%; padding: 50px 10px; color: #9c8b75; font-size: 15px; text-align: center; }

		.ww2-card-gallery-wrap {
			position: relative !important;
			flex: 1 1 auto !important;
			min-height: 0 !important;
			display: flex !important;
			flex-direction: column !important;
			overflow: hidden !important;
			box-sizing: border-box !important;
		}
		.ww2-card-gallery-scroll {
			position: relative !important;
			flex: 1 1 auto !important;
			min-height: 0 !important;
			overflow-y: auto !important;
			overflow-x: hidden !important;
			padding: 20px 26px 28px !important;
			box-sizing: border-box !important;
		}
		.ww2-card-gallery {
			position: static !important;
			display: grid !important;
			grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
			gap: 18px !important;
			max-width: 1160px;
			width: 100%;
			margin: 0 auto !important;
			box-sizing: border-box !important;
		}
		.ww2-card-tile {
			position: relative !important;
			width: 100% !important;
			aspect-ratio: 3 / 4 !important;
			overflow: hidden !important;
			border-radius: 0 !important;
			background: #171411;
			box-shadow: 0 5px 16px rgba(0, 0, 0, .58);
			cursor: pointer;
			border: 1px solid #5e6670;
			transition: transform .15s ease, filter .15s ease, border-color .15s ease;
		}
		.ww2-card-tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
		.ww2-card-tile:hover { transform: translateY(-3px); filter: brightness(1.1); border-color: #c9a46a; }
		.ww2-card-tile .ww2-card-tile-name {
			position: absolute;
			left: 0;
			right: 0;
			bottom: 0;
			padding: 7px 8px 8px;
			background: linear-gradient(transparent, rgba(11, 12, 14, .92) 45%);
			color: #f1dfbb;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif;
			font-size: 14px;
			font-weight: 700;
			text-align: center;
			pointer-events: none;
			text-shadow: 0 1px 4px #000;
		}
		.ww2-archive-placeholder {
			position: relative !important;
			flex: 1 1 auto !important;
			width: 100% !important;
			height: 100% !important;
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			justify-content: center !important;
			color: #d8c69d !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: 22px !important;
			letter-spacing: .14em !important;
			text-align: center !important;
		}
		.ww2-archive-placeholder > div {
			position: static !important;
			width: auto !important;
			height: auto !important;
		}
		.ww2-archive-panel-hidden { display: none !important; }
		@keyframes ww2ArchiveSpin {
			to { transform: rotate(360deg); }
		}
		.ww2-archive-loading {
			position: absolute !important;
			inset: 0 !important;
			z-index: 40 !important;
			display: flex !important;
			flex-direction: column !important;
			align-items: center !important;
			justify-content: center !important;
			gap: 12px !important;
			background: rgba(14, 11, 8, .78) !important;
			backdrop-filter: blur(3px);
			-webkit-backdrop-filter: blur(3px);
			opacity: 1;
			transition: opacity .22s ease;
			pointer-events: auto;
		}
		.ww2-archive-loading.hidden {
			opacity: 0 !important;
			pointer-events: none !important;
		}
		.ww2-archive-spinner {
			position: relative !important;
			width: 44px !important;
			height: 44px !important;
			border-radius: 50% !important;
			border: 3px solid rgba(212, 184, 132, .22) !important;
			border-top-color: #f0c975 !important;
			border-right-color: rgba(240, 201, 117, .68) !important;
			box-shadow: 0 0 18px rgba(240, 201, 117, .22);
			animation: ww2ArchiveSpin .85s linear infinite;
		}
		.ww2-archive-loading-text {
			position: relative !important;
			font-size: 14px !important;
			letter-spacing: .12em !important;
			color: #f2dfb3 !important;
			text-shadow: 0 2px 8px rgba(0, 0, 0, .85);
			font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
		}
		@media (max-width: 700px) {
			.ww2-card-gallery-scroll { padding: 12px 10px 18px !important; }
			.ww2-card-gallery { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 10px !important; }
			.ww2-card-tile .ww2-card-tile-name { font-size: 11px; padding: 4px 5px; }
		}
		@media (max-width: 1000px), (orientation: landscape) and (max-height: 620px) {
			#ww2-landing { padding: 0 !important; align-items: stretch !important; overflow: hidden !important; }
			#ww2-landing .landing-bg .sharp { background-size: cover !important; }
			#ww2-landing .landing-box { width: 100vw !important; height: 100vh !important; max-width: none !important;
				padding: 10px 12px !important; box-sizing: border-box !important; justify-content: center !important; gap: 10px !important; }
			#ww2-landing .landing-head { height: auto !important; margin: 0 0 2px !important; flex: 0 0 auto !important; }
			#ww2-landing .landing-head .brand-logo { width: auto !important; max-height: 96px !important; }
			#ww2-landing .main-panel { width: min(560px, 80vw) !important; height: auto !important; max-height: calc(100vh - 130px) !important;
				min-height: 0 !important; margin: 0 auto !important; border-radius: 12px !important;
				padding: 10px 16px 12px !important; overflow-y: auto !important; }
			#ww2-landing .main-panel .landing-account { margin-bottom: 6px !important; font-size: 11px !important; }
			#ww2-landing .main-panel .menu-btns { gap: 7px !important; }
			#ww2-landing .main-panel .menu-btns button { height: 42px !important; font-size: 14px !important; }
			#ww2-landing .sizes-panel { width: min(560px, 80vw) !important; max-height: calc(100vh - 130px) !important;
				padding: 12px 16px 14px !important; gap: 8px !important; }
			#ww2-landing .sizes-title { font-size: 16px !important; }
			#ww2-landing .sizes-panel .sizes { gap: 8px !important; max-width: 100% !important; }
			#ww2-landing .sizes-panel .sizes button { height: 44px !important; font-size: 14px !important; }
			#ww2-landing .sizes-actions button { height: 34px !important; min-width: 96px !important; font-size: 13px !important; }
			#ww2-landing .ww2-auth-card { width: min(560px, 82vw) !important; height: auto !important; min-height: 0 !important;
				max-height: calc(100vh - 130px) !important; padding: 10px 16px 14px !important; overflow-y: auto !important; }
			#ww2-landing .ww2-auth-head { padding-top: 8px !important; margin-bottom: 8px !important; }
			#ww2-landing .ww2-auth-head h2, #ww2-landing .ww2-auth-head .auth-lead { font-size: 14px !important; }
			#ww2-landing .ww2-auth-tabs { margin: 4px 0 12px !important; gap: 6px !important; }
			#ww2-landing .ww2-auth-tabs button { width: 120px !important; height: 38px !important; font-size: 14px !important; }
			#ww2-landing .ww2-auth-form { gap: 8px !important; }
			#ww2-landing .ww2-field { gap: 4px 8px !important; }
			#ww2-landing .ww2-field label { width: 70px !important; font-size: 13px !important; }
			#ww2-landing .ww2-field input { font-size: 14px !important; padding: 8px 9px !important; }
			#ww2-landing .ww2-field .hint-line { margin-left: 78px !important; font-size: 11px !important; }
			#ww2-landing .ww2-auth-submit { width: 100% !important; height: 40px !important; font-size: 15px !important; }
			#ww2-landing .ww2-auth-foot, #ww2-landing .ww2-auth-link, #ww2-landing .ww2-auth-back button { font-size: 14px !important; }
			#ww2-landing .sub { font-size: 13px !important; letter-spacing: .16em !important; margin: 4px 0 !important; }
			#ww2-landing .sizes { gap: 8px !important; margin: 10px 0 !important; }
			#ww2-landing .sizes button { min-width: 96px !important; padding: 10px 14px !important; font-size: 14px !important; }
			#ww2-landing .back { margin-top: 8px !important; padding: 9px 16px !important; font-size: 14px !important; }
			#ww2-landing .landing-caption { bottom: 4px !important; font-size: 10px !important; }
			#ww2-landing-modal .box.ww2-archive-box {
				width: 100vw !important; height: 100vh !important; max-height: 100vh !important; border-radius: 0 !important;
			}
			.ww2-archive-head { padding: 8px 52px 8px !important; }
			.ww2-archive-head-title { height: clamp(32px, 7vh, 42px) !important; font-size: clamp(16px, 2.8vh, 20px) !important; }
			.ww2-archive-tabs { gap: 8px !important; }
			.ww2-archive-tab { width: clamp(92px, 23vw, 150px) !important; height: clamp(32px, 7vh, 42px) !important; font-size: clamp(13px, 2.5vh, 16px) !important; }
			.ww2-help-modal .ww2-archive-tab,
			.ww2-mp-modal .ww2-archive-tab,
			.ww2-manage-modal .ww2-archive-tab { width: clamp(104px, 27vw, 176px) !important; font-size: clamp(12px, 2.3vh, 15px) !important; letter-spacing: .02em !important; }
			.ww2-archive-close { right: 10px !important; width: 32px !important; height: 32px !important; }
			.ww2-archive-divider { margin: 0 10px !important; }
			.ww2-help-content { padding: 14px 18px 24px !important; font-size: 13px !important; line-height: 1.75 !important; }
			.ww2-help-content h3 { font-size: 15px !important; margin: 14px 0 5px !important; }
			.ww2-about { padding: 16px 20px 24px !important; }
			.ww2-about p { font-size: 13px !important; line-height: 1.8 !important; margin: 10px 0 !important; }
			.ww2-about .ww2-about-lead { font-size: 16px !important; margin-bottom: 12px !important; }
			.ww2-intro-countries-stage { min-height: 20vh !important; height: 20vh !important; }
			.ww2-intro-countries { gap: clamp(10px, 2.2vw, 16px) !important; padding: 4px 38px !important; }
			.ww2-intro-country { width: clamp(54px, 14.5vh, 88px) !important; height: clamp(54px, 14.5vh, 88px) !important; }
			.ww2-country-arrow { width: 28px !important; height: 22px !important; }
			.ww2-intro-divider { margin: 0 12px !important; }
			.ww2-intro-grid { gap: 12px !important; padding: 0 36px !important; }
			.ww2-intro-card { height: min(88%, 420px) !important; }
			.ww2-intro-arrow { width: 34px !important; height: 28px !important; }
			.ww2-intro-arrow.left { left: 4px !important; }
			.ww2-intro-arrow.right { right: 4px !important; }
			.ww2-card-gallery-scroll { padding: 10px 10px 14px !important; }
			.ww2-card-gallery { gap: 10px !important; }
			.ww2-card-tile .ww2-card-tile-name { font-size: 11px !important; padding: 4px 5px !important; }
		}
		.ww2-help-content { display:block !important; position:static !important; flex:1 1 auto; min-height:0; overflow-y:auto;
			padding:24px 48px 36px; color:#dcd2c2; font-family:"Songti SC","STSong","SimSun","WW2Songti",serif;
			font-size:16px; line-height:1.9; box-sizing:border-box; }
		.ww2-help-inner { position:static !important; max-width:1040px; margin:0 auto; }
		.ww2-help-content h3 { margin:22px 0 8px; color:#f1c75b; font-size:19px; font-weight:700; letter-spacing:.04em; }
		.ww2-help-content h3:first-child { margin-top:4px; }
		.ww2-help-content p { margin:6px 0; }
		.ww2-help-content ul { margin:6px 0 10px 24px; padding:0; }
		.ww2-help-content li { margin:4px 0; }
		.ww2-help-content b { color:#f0d9aa; font-weight:700; }
		.ww2-about { display:block !important; position:static !important; flex:1 1 auto; min-height:0; overflow-y:auto;
			padding:32px 56px 36px !important; box-sizing:border-box; font-family:"Songti SC","STSong","SimSun","WW2Songti",serif; }
		.ww2-about-inner { position:static !important; max-width:960px; margin:0 auto; }
		.ww2-about .ww2-about-lead { margin:4px 0 18px; color:#f1c75b; font-size:20px; font-weight:700; letter-spacing:.06em; }
		/* 登录页最终覆盖：固定宽度，避免媒体查询/全局样式干扰 */

		#ww2-landing.auth-mode .ww2-auth-card > div { width: 100% !important; }
		#ww2-landing.auth-mode .ww2-auth-form { width: 100% !important; max-width: 620px !important; }
		#ww2-landing.auth-mode .ww2-field { width: 100% !important; }
		#ww2-landing.auth-mode .ww2-field input { width: auto !important; flex: 1 1 auto !important; }
		#ww2-landing.auth-mode .ww2-auth-submit { width: 420px !important; }

		/* ===== 素材版主界面 / 登录页 ===== */
		#ww2-landing .landing-head { position: fixed !important; top: 5vh !important; left: 0; right: 0;
			height: 30vh !important; margin: 0 !important; z-index: 3; }
		#ww2-landing .landing-head .brand-logo { width: auto !important; height: 100% !important; max-width: 94vw; }
		#ww2-landing .landing-box { position: static !important; }

		#ww2-landing .main-panel { position: fixed !important; top: 40vh; left: 50%; transform: translateX(-50%);
			width: min(94vw, calc(55vh * 1472 / 677)) !important; height: auto !important; aspect-ratio: 1472 / 677; padding: 0 !important;
			border: 0 !important; border-radius: 0 !important; display: block !important; overflow: visible !important;
			background: url("extension/ww2kill/image/ui/main-panel-v4.png") center / 100% 100% no-repeat !important;
			box-shadow: 0 16px 44px rgba(0,0,0,.6) !important; }
		#ww2-landing .main-panel.panel-4 { width: min(94vw, calc(40vh * 1472 / 485)) !important; height: auto !important;
			aspect-ratio: 1472 / 485 !important;
			background-image: url("extension/ww2kill/image/ui/main-panel-4-v2.png") !important; }
		#ww2-landing .main-panel .landing-account { position: absolute !important; top: -3.8vh; right: 0; margin: 0;
			font-size: clamp(10px, 1.5vh, 16px); gap: .6vw; }
		#ww2-landing .main-panel .landing-account button { height: auto; padding: .45em .9em; font-size: inherit; border-radius: 3px; }
		#ww2-landing .main-panel .menu-btns { position: absolute !important; left: 5.5%; right: 5.5%; top: 11.5%; bottom: 11.5%;
			display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, 1fr); gap: 7.5% 4.8%; }
		#ww2-landing .main-panel .menu-btns button { position: relative !important; z-index: 0; display: flex !important; align-items: center !important; justify-content: center !important;
			width: 100% !important; height: 100% !important; padding: 0 !important; margin: 0 !important; line-height: 1 !important;
			border: 0 !important; border-radius: 0; background: url("extension/ww2kill/image/ui/plaque-dark.png") center / 100% 100% no-repeat !important;
			box-shadow: none !important; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
			color: #e6d3ae; font-size: clamp(13px, 2vh, 24px); letter-spacing: .05em; text-shadow: 0 1px 2px rgba(0,0,0,.85); }
		#ww2-landing .main-panel .menu-btns button:hover { color: #fff0cc;
			text-shadow: 0 0 14px rgba(255,200,120,.55), 0 1px 2px rgba(0,0,0,.85); }

		#ww2-landing .ww2-auth-card { position: fixed !important; top: 40vh; left: 50%; transform: translateX(-50%);
			width: min(94vw, calc(55vh * 1611 / 921)) !important; height: auto !important; aspect-ratio: 1611 / 921; padding: 0 !important;
			border: 0 !important; border-radius: 0 !important; display: block !important; overflow: visible !important;
			background: url("extension/ww2kill/image/ui/auth-panel-v2.png") center / 100% 100% no-repeat !important;
			box-shadow: 0 16px 44px rgba(0,0,0,.6) !important; }
		#ww2-landing .ww2-auth-card .ww2-auth-head { position: absolute !important; top: 3%; left: 0; right: 0; margin: 0; padding: 0; }
		#ww2-landing .ww2-auth-tabs { position: absolute !important; top: 1.1% !important; left: 0; right: 0; height: 11.1% !important;
			margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; }
		#ww2-landing .ww2-auth-tabs::after { display: none !important; }
		#ww2-landing .ww2-auth-tabs button { position: absolute !important; top: 0 !important; height: 100% !important;
			margin: 0 !important; padding: 0 !important; line-height: 1 !important;
			border: 0 !important; background: transparent !important; border-radius: 0; box-shadow: none !important;
			color: #b6a584; font-size: clamp(12px, 2.2vh, 22px); display: flex !important; align-items: center !important;
			justify-content: center !important; letter-spacing: .08em; }
		#ww2-landing .ww2-auth-tabs button:nth-of-type(1) { left: 18.6% !important; width: 31.9% !important; }
		#ww2-landing .ww2-auth-tabs button:nth-of-type(2) { left: 50.5% !important; width: 30.7% !important; }
		#ww2-landing .ww2-auth-tabs button.active { color: #ffe6b8; text-shadow: 0 0 12px rgba(255,190,110,.6); }
		#ww2-landing .ww2-auth-tabs button.active::after { display: none !important; }

		#ww2-landing .ww2-auth-card .ww2-auth-form.asset-form { position: absolute !important;
			top: 0 !important; left: 0 !important; right: 0 !important; bottom: 0 !important;
			width: 100% !important; height: 100% !important; max-width: none !important; margin: 0 !important;
			transform: none !important; display: block; }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field { position: absolute !important; left: 29% !important;
			width: 42% !important; height: 12.6% !important; display: block; margin: 0;
			background-position: center; background-size: 100% 100%; background-repeat: no-repeat; }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.f1 { top: 20% !important; background-image: url("extension/ww2kill/image/ui/field-1.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.f2 { top: 34.4% !important; background-image: url("extension/ww2kill/image/ui/field-2.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.f3 { top: 48.8% !important; background-image: url("extension/ww2kill/image/ui/field-3.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.f4 { top: 63.2% !important; background-image: url("extension/ww2kill/image/ui/field-4.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field label { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
			overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field input { position: absolute !important; left: 17%; right: 2.5%; top: 7%; bottom: 7%;
			width: auto; height: auto; margin: 0; padding: 0; background: transparent !important;
			border: 0 !important; outline: none; color: #d9caaa; text-align: center;
			font-size: clamp(11px, 1.8vh, 19px); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field input::placeholder { color: #8d7f67; text-align: center; }
		#ww2-landing .asset-form .ww2-field .hint-line { display: none; }
		#ww2-landing.auth-mode .asset-form .plaque-btn { position: absolute !important; top: 82.5% !important; height: 13.6% !important;
			display: flex !important; align-items: center !important; justify-content: center !important;
			margin: 0 !important; padding: 0 !important; line-height: 1 !important; text-align: center !important;
			box-sizing: border-box !important; z-index: 0; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
			border: 0 !important; background: transparent !important; box-shadow: none !important;
			color: #f6e3bd; font-size: clamp(12px, 2.2vh, 22px); letter-spacing: .06em; text-decoration: none; }
		#ww2-landing.auth-mode .asset-form .plaque-btn.left { left: 11.5% !important; width: 36.2% !important; }
		#ww2-landing.auth-mode .asset-form .plaque-btn.right { left: 52.3% !important; width: 36.2% !important; }
		#ww2-landing.auth-mode .asset-form .plaque-btn:hover { color: #fff1d0; text-shadow: 0 0 12px rgba(255,200,120,.55); }
		#ww2-landing .ww2-auth-error { position: absolute !important; left: 50%; bottom: 2.5%; transform: translateX(-50%);
			width: 72%; margin: 0; text-align: center; font-size: clamp(11px, 1.6vh, 16px); }

		#ww2-landing .ww2-auth-form:not(.asset-form) { position: absolute; top: 24%; left: 20%; width: 60%; margin: 0;
			display: flex; flex-direction: column; gap: 2vh; }
		#ww2-landing .ww2-auth-form:not(.asset-form) .ww2-field { position: static; width: 100%; height: auto;
			display: flex; align-items: center; gap: 1vw; }
		#ww2-landing .ww2-auth-form:not(.asset-form) .ww2-field label { color: #c9b795;
			font-size: clamp(12px, 1.6vh, 16px); white-space: nowrap; }
		#ww2-landing .ww2-auth-form:not(.asset-form) .ww2-field input { flex: 1; background: rgba(20,18,14,.85);
			border: 1px solid #6d5634; color: #e8dcc4; padding: .6em .8em; font-size: clamp(12px, 1.6vh, 16px);
			text-align: center; }
		#ww2-landing .ww2-auth-form:not(.asset-form) .ww2-auth-submit { position: static; width: 100% !important;
			height: 6vh !important; }

		/* ===== 交互与尺寸调整 ===== */
		#ww2-landing .landing-head { top: 3vh !important; height: 35vh !important; }
		#ww2-landing .main-panel .menu-btns button { font-size: clamp(16px, 2.5vh, 30px) !important; }
		#ww2-landing .ww2-auth-tabs button { font-size: clamp(15px, 2.6vh, 26px) !important; }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field input { font-size: clamp(13px, 2.1vh, 22px) !important; }
		#ww2-landing .asset-form .plaque-btn { font-size: clamp(15px, 2.6vh, 26px) !important; }
		#ww2-landing .ww2-auth-head h2 { font-size: clamp(14px, 2.4vh, 24px) !important; }
		#ww2-landing .ww2-auth-head .auth-lead { font-size: clamp(12px, 2vh, 20px) !important; }

		#ww2-landing .ww2-auth-tabs button.active { color: #ffe6b8 !important;
			text-shadow: 0 0 14px rgba(255,190,110,.75), 0 1px 2px rgba(0,0,0,.9) !important; }
		#ww2-landing .ww2-auth-tabs button:not(.active) { color: #85775f !important; text-shadow: 0 1px 2px rgba(0,0,0,.85); }

		#ww2-landing .main-panel .menu-btns button:hover,
		#ww2-landing .main-panel .menu-btns button:focus-visible,
		#ww2-landing .asset-form .plaque-btn:hover,
		#ww2-landing .asset-form .plaque-btn:focus-visible { color: #fff2d2 !important;
			text-shadow: 0 0 16px rgba(255,200,120,.85), 0 1px 2px rgba(0,0,0,.9) !important;
			filter: brightness(1.18); }
		#ww2-landing .main-panel .menu-btns button:active,
		#ww2-landing .asset-form .plaque-btn:active,
		#ww2-landing .ww2-auth-tabs button:active { filter: brightness(1.4); transform: translateY(1px); }

		#ww2-landing .ww2-auth-card .asset-form .ww2-field:focus-within { filter: brightness(1.28)
			drop-shadow(0 0 12px rgba(255,190,110,.65)); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field input:focus { color: #fff0d0; }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field input::placeholder { color: #9a8b70; }

		#ww2-landing .ww2-auth-card .asset-form .ww2-field { background-image: none; }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.icon-1 { background-image: url("extension/ww2kill/image/ui/field-1.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.icon-2 { background-image: url("extension/ww2kill/image/ui/field-2.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.icon-3 { background-image: url("extension/ww2kill/image/ui/field-3.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field.icon-4 { background-image: url("extension/ww2kill/image/ui/field-4.png"); }
		#ww2-landing .ww2-auth-card .asset-form .ww2-field .field-error { position: absolute !important; left: 103% !important; top: 50% !important;
			transform: translateY(-50%); color: #ff4d4f !important; font-weight: 700; font-size: clamp(11px, 1.75vh, 17px); white-space: nowrap;
			text-shadow: 0 1px 4px rgba(0,0,0,.95); pointer-events: none; }

		#ww2-landing > .landing-account { position: fixed !important; top: 2.2vh; right: 2.2vw;
			display: flex !important; align-items: center; gap: .8vw; z-index: 100050;
			background: transparent !important; }
		#ww2-landing > .landing-account span { color: #d8c9a9; font-size: clamp(12px, 1.9vh, 19px);
			text-shadow: 0 1px 3px rgba(0,0,0,.9); }
		#ww2-landing .ww2-icon-btn { display: block !important; width: clamp(34px, 5.2vh, 54px) !important; height: clamp(34px, 5.2vh, 54px) !important;
			border: 0 !important; background-color: transparent !important; background-size: 100% 100% !important;
			background-repeat: no-repeat; padding: 0 !important; border-radius: 50%; cursor: pointer;
			filter: drop-shadow(0 2px 4px rgba(0,0,0,.7)); transition: filter .2s, transform .1s; }
		#ww2-landing .ww2-icon-btn:hover { filter: brightness(1.2) drop-shadow(0 0 10px rgba(255,200,120,.55)); }
		#ww2-landing .ww2-icon-btn:active { transform: scale(.94); filter: brightness(1.35); }

		#ww2-landing .main-panel .menu-btns.rows-2 { grid-template-rows: repeat(2, 1fr); }
		#ww2-landing .main-panel .menu-btns { top: 11%; bottom: 10%; }

		/* 信息提示框 */
		#ww2-info-overlay { position: fixed; inset: 0; z-index: 200000; display: flex; align-items: center;
			justify-content: center; background: rgba(0,0,0,.5); }
		#ww2-info-box { height: min(44vh, 360px); width: auto; aspect-ratio: 803 / 631; box-sizing: border-box;
			background: url("extension/ww2kill/image/ui/dialog-v2.png") center / 100% 100% no-repeat;
			display: flex; flex-direction: column; align-items: center; justify-content: center;
			padding: 8% 10% 11%; text-align: center; color: #e6d8c0; flex-direction: column !important;
			font-size: clamp(12px, 1.8vh, 18px); line-height: 1.6;
			filter: drop-shadow(0 16px 40px rgba(0,0,0,.7)); }
		#ww2-info-box h3 { margin: 0 0 4% !important; color: #f4d79c; font-size: clamp(14px, 2.2vh, 22px);
			letter-spacing: .08em; text-shadow: 0 2px 6px rgba(0,0,0,.8); }
		#ww2-info-box p { margin: 0; color: #d6c8ae; }
		#ww2-info-box .ww2-info-actions { display: flex; position: static !important; gap: 2.4vw; justify-content: center; margin-top: 8%; }
		#ww2-info-box .ww2-info-btn { border: 0; background: transparent; color: #f6e3bd;
			font-family: inherit; font-size: clamp(13px, 2vh, 19px); padding: .35em 1.1em; cursor: pointer;
			letter-spacing: .06em; text-shadow: 0 2px 4px rgba(0,0,0,.85); }
		#ww2-info-box .ww2-info-btn:hover { color: #fff2d2; text-shadow: 0 0 16px rgba(255,200,120,.85); }
		#ww2-info-box .ww2-info-btn:active { transform: translateY(1px); filter: brightness(1.35); }

		/* 照片说明聚焦 */
		#ww2-landing .landing-caption { pointer-events: auto; cursor: pointer; transition: color .35s, text-shadow .35s; }
		#ww2-landing .landing-box, #ww2-landing .landing-bg { transition: opacity .35s ease; }
		#ww2-landing.caption-focus .ww2-auth-card,
		#ww2-landing.caption-focus .landing-box, #ww2-landing.caption-focus .landing-bg { opacity: .1; }
		#ww2-landing.caption-focus .landing-caption { color: #fff3d8 !important;
			text-shadow: 0 0 14px rgba(255,200,120,.9), 0 1px 3px rgba(0,0,0,.9); }

		/* ===== 第二轮反馈修正 ===== */
		#ww2-landing .main-panel, #ww2-landing .ww2-auth-card { box-shadow: none !important;
			filter: none !important; background-color: transparent !important; }
		#ww2-landing .main-panel .menu-btns button,
		#ww2-landing .asset-form .plaque-btn,
		#ww2-landing .ww2-auth-tabs button,
		#ww2-info-box .ww2-info-btn { font-weight: 700; }
		#ww2-landing .ww2-auth-tabs button:not(.active) { color: #c6b394 !important; }

		/* 按钮高亮贴图 */
		#ww2-landing .main-panel .menu-btns button { position: relative !important; z-index: 0; }
		#ww2-landing .main-panel .menu-btns button::before,
		#ww2-landing.auth-mode .asset-form .plaque-btn::before { content: ""; position: absolute !important; inset: 0 !important;
			background: url("extension/ww2kill/image/ui/plaque-gold.png") center / 100% 100% no-repeat;
			opacity: 0; transition: opacity .16s ease; z-index: -1; pointer-events: none; }
		#ww2-landing .main-panel .menu-btns button:hover::before,
		#ww2-landing .main-panel .menu-btns button:active::before,
		#ww2-landing .main-panel .menu-btns button.is-pressed::before,
		#ww2-landing .main-panel .menu-btns button:focus-visible::before,
		#ww2-landing.auth-mode .asset-form .plaque-btn:hover::before,
		#ww2-landing.auth-mode .asset-form .plaque-btn:active::before,
		#ww2-landing.auth-mode .asset-form .plaque-btn.is-pressed::before,
		#ww2-landing.auth-mode .asset-form .plaque-btn:focus-visible::before { opacity: 1; }
		#ww2-landing .main-panel .menu-btns button.is-pressed,
		#ww2-landing.auth-mode .asset-form .plaque-btn.is-pressed { color: #fff2d2 !important;
			text-shadow: 0 0 16px rgba(255,200,120,.85), 0 1px 2px rgba(0,0,0,.9) !important;
			filter: brightness(1.18); }
		@media (hover: none) {
			#ww2-landing .main-panel .menu-btns button:hover:not(:active):not(.is-pressed)::before,
			#ww2-landing.auth-mode .asset-form .plaque-btn:hover:not(:active):not(.is-pressed)::before { opacity: 0; }
		}

		/* 主菜单网格对齐铭牌 */
		#ww2-landing .main-panel .menu-btns { left: 5.5% !important; right: 5.5% !important; top: 11.5% !important; bottom: 11.5% !important;
			gap: 7.5% 4.8% !important; grid-template-rows: repeat(3, 1fr) !important; }
		#ww2-landing .main-panel.panel-4 .menu-btns.rows-2 { left: 5.5% !important; right: 5.5% !important; top: 15.5% !important; bottom: 15.5% !important;
			gap: 11% 4.8% !important; grid-template-rows: repeat(2, 1fr) !important; }

		/* 照片说明聚焦：只亮文字和当前照片 */
		#ww2-landing.caption-focus .ww2-auth-card,
		#ww2-landing.caption-focus .landing-box,
		#ww2-landing.caption-focus .landing-scrim,
		#ww2-landing.caption-focus > .landing-account,
		#ww2-landing.caption-focus #ww2-menu-mute,
		#ww2-landing.caption-focus .ww2-sound-fixed { opacity: 0 !important; pointer-events: none !important; }
		#ww2-landing.caption-focus .landing-bg.on { opacity: 1 !important; filter: brightness(1.12); }
		#ww2-landing.caption-focus .landing-bg:not(.on) { opacity: 0 !important; }
		#ww2-landing .landing-bg { transition: opacity .35s ease, filter .35s ease; }
		#ww2-landing .landing-scrim { transition: opacity .35s ease; }

		/* 登录页固定声音按钮 */
		#ww2-landing .ww2-sound-fixed { position: fixed !important; top: 2.2vh; right: 2.2vw; z-index: 100050;
			width: clamp(34px, 5.2vh, 54px) !important; height: clamp(34px, 5.2vh, 54px) !important; }
		#ww2-landing:has(.landing-account) .ww2-sound-fixed { display: none !important; }

		/* 信息提示框：无标题、文字居中、按钮用铭牌素材 */
		#ww2-info-box { width: min(430px, 74vw) !important; height: min(320px, 48vh) !important;
			aspect-ratio: auto !important; padding: 7% 8% 9% !important; font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(13px, 1.9vh, 19px) !important; }
		#ww2-info-box p { text-align: center !important; margin: 0 auto !important; max-width: 92%; }
		#ww2-info-box .ww2-info-actions { margin-top: 7% !important; }
		#ww2-info-box .ww2-info-btn { width: 46%; height: 44px; padding: 0 !important; font-size: clamp(13px, 2vh, 20px) !important;
			display: flex; align-items: center; justify-content: center;
			background: url("extension/ww2kill/image/ui/plaque-dark.png") center / 100% 100% no-repeat !important;
			border: 0 !important; color: #f6e3bd; font-weight: 700; }
		#ww2-info-box .ww2-info-btn:hover,
		#ww2-info-box .ww2-info-btn:active { background-image: url("extension/ww2kill/image/ui/plaque-gold.png") !important;
			color: #fff4d6; text-shadow: 0 0 12px rgba(255,200,120,.7); }

		/* 移动端登录/注册与主界面尺寸还原 */
		@media (max-width: 1000px), (orientation: landscape) and (max-height: 620px) {
			#ww2-landing .landing-head { top: 0.5% !important; height: 29% !important; pointer-events: none; }
			#ww2-landing .landing-head .brand-logo { width: auto !important; height: 100% !important; max-height: none !important; max-width: 96% !important; object-fit: contain; }
			#ww2-landing .ww2-auth-card { top: 31% !important; height: 60% !important; min-height: 60% !important; width: auto !important; max-width: 94% !important; aspect-ratio: 1611 / 921 !important; padding: 0 !important;
				max-height: none !important; overflow: visible !important; border-radius: 0 !important; }
			#ww2-landing .landing-box { padding: 0 !important; }
			#ww2-landing .ww2-auth-tabs { top: 1.1% !important; height: 11.1% !important; margin: 0 !important; padding: 0 !important; }
			#ww2-landing .ww2-auth-tabs button { height: 100% !important; font-size: clamp(14px, 3vh, 26px) !important; }
			#ww2-landing .ww2-auth-tabs button:nth-of-type(1) { left: 18.6% !important; width: 31.9% !important; }
			#ww2-landing .ww2-auth-tabs button:nth-of-type(2) { left: 50.5% !important; width: 30.7% !important; }
			#ww2-landing.auth-mode .asset-form .plaque-btn { top: 82.5% !important; height: 13.6% !important;
				font-size: clamp(14px, 3vh, 26px) !important; }
			#ww2-landing.auth-mode .asset-form .plaque-btn.left { left: 11.5% !important; width: 36.2% !important; }
			#ww2-landing.auth-mode .asset-form .plaque-btn.right { left: 52.3% !important; width: 36.2% !important; }
			#ww2-landing .main-panel { top: 31% !important; height: 60% !important; min-height: 60% !important; width: auto !important; max-width: 96% !important; aspect-ratio: 1472 / 677 !important; padding: 0 !important; max-height: none !important; overflow: visible !important; }
			#ww2-landing .main-panel.panel-4 { top: 31% !important; height: 60% !important; min-height: 60% !important; width: auto !important; max-width: 96% !important; aspect-ratio: 1472 / 485 !important; }
			#ww2-landing .main-panel .menu-btns button { height: 100% !important; font-size: clamp(20px, 4.8vh, 30px) !important; }
			#ww2-landing .landing-caption { bottom: max(4px, env(safe-area-inset-bottom)) !important; font-size: 11px !important; line-height: 1.3 !important; max-width: 94% !important; }
			#ww2-landing > .landing-account { top: 2% !important; right: 2% !important; gap: 12px !important; }
			#ww2-landing > .landing-account span { font-size: clamp(16px, 3.6vh, 22px) !important; }
			#ww2-landing .ww2-icon-btn,
			#ww2-landing .ww2-sound-fixed { width: clamp(56px, 10.4vh, 72px) !important; height: clamp(56px, 10.4vh, 72px) !important; }
		}
	
	
	

		/* 多人联机弹层（与「帮助」「档案馆」统一复古军事弹层体系） */
		.ww2-mp-modal .ww2-archive-tab {
			width: clamp(164px, 19vw, 248px);
			letter-spacing: .06em !important;
			white-space: nowrap !important;
		}
		.ww2-mp-content {
			position: relative !important;
			flex: 1 1 auto !important;
			min-height: 0 !important;
			overflow-y: auto !important;
			padding: clamp(18px, 3vh, 30px) clamp(24px, 4vw, 48px) !important;
			box-sizing: border-box !important;
			text-align: left !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			color: #eadcc0 !important;
		}
		.ww2-mp-content * { position: static !important; box-sizing: border-box !important; }
		.ww2-mp-panel {
			display: flex !important;
			flex-direction: column !important;
			gap: 20px !important;
			max-width: 860px !important;
			margin: 0 auto !important;
		}
		.ww2-mp-panel-hidden { display: none !important; }
		.ww2-mp-field {
			display: flex !important;
			flex-direction: column !important;
			gap: 12px !important;
			padding: 16px 20px !important;
			background: rgba(14, 11, 8, .48) !important;
			border: 1px solid rgba(188, 158, 108, .38) !important;
			border-radius: 6px !important;
		}
		.ww2-mp-field-title {
			font-size: clamp(16px, 2.2vh, 20px) !important;
			font-weight: 700 !important;
			color: #f3d79e !important;
			letter-spacing: .08em !important;
		}
		.ww2-mp-mode-row {
			display: flex !important;
			align-items: center !important;
			flex-wrap: wrap !important;
			gap: 10px 18px !important;
			padding: 4px 0 !important;
		}
		.ww2-mp-mode-label {
			min-width: 146px !important;
			font-size: clamp(15px, 2vh, 18px) !important;
			font-weight: 700 !important;
			color: #e4cfa3 !important;
		}
		.ww2-mp-radio {
			display: inline-flex !important;
			align-items: center !important;
			gap: 7px !important;
			cursor: pointer !important;
			font-size: clamp(15px, 2vh, 18px) !important;
			color: #f0e4ca !important;
			padding: 4px 10px !important;
			border-radius: 4px !important;
			transition: background .15s ease, color .15s ease !important;
		}
		.ww2-mp-radio:hover {
			background: rgba(214, 178, 112, .16) !important;
			color: #fff4d6 !important;
		}
		.ww2-mp-radio input[type="radio"] {
			width: 16px !important;
			height: 16px !important;
			margin: 0 !important;
			accent-color: #d9a84e !important;
			cursor: pointer !important;
		}
		.ww2-mp-name-input {
			width: 100% !important;
			max-width: 460px !important;
			padding: 10px 14px !important;
			border: 1px solid rgba(196, 166, 112, .55) !important;
			border-radius: 5px !important;
			background: rgba(16, 13, 10, .82) !important;
			color: #f7ecd4 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(15px, 2vh, 18px) !important;
			outline: none !important;
		}
		.ww2-mp-name-input:focus {
			border-color: #e2bd72 !important;
			box-shadow: 0 0 0 2px rgba(226, 189, 114, .22) !important;
		}
		.ww2-mp-name-input::placeholder { color: rgba(214, 197, 163, .55) !important; }
		.ww2-mp-actions {
			display: flex !important;
			align-items: center !important;
			gap: 16px !important;
			flex-wrap: wrap !important;
			padding-top: 4px !important;
		}
		.ww2-mp-primary-btn {
			width: clamp(168px, 18vw, 224px) !important;
			height: clamp(42px, 5.4vh, 52px) !important;
			padding: 0 !important;
			border: 0 !important;
			border-radius: 0 !important;
			background: url("extension/ww2kill/image/ui/plaque-dark.png") center / 100% 100% no-repeat !important;
			color: #f6e3bd !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(16px, 2.2vh, 21px) !important;
			font-weight: 700 !important;
			letter-spacing: .12em !important;
			cursor: pointer !important;
			display: inline-flex !important;
			align-items: center !important;
			justify-content: center !important;
			text-shadow: 0 1px 2px rgba(0, 0, 0, .9) !important;
			transition: filter .15s ease, color .15s ease !important;
		}
		.ww2-mp-primary-btn:hover:not(:disabled) {
			background-image: url("extension/ww2kill/image/ui/plaque-gold.png") !important;
			color: #fff4d6 !important;
			text-shadow: 0 0 12px rgba(255, 200, 120, .7), 0 1px 2px rgba(0, 0, 0, .95) !important;
		}
		.ww2-mp-primary-btn:disabled { opacity: .55 !important; cursor: default !important; }
		.ww2-mp-toolbar {
			display: flex !important;
			align-items: center !important;
			justify-content: space-between !important;
			gap: 12px !important;
			flex-wrap: wrap !important;
		}
		.ww2-mp-toolbar-hint {
			font-size: clamp(14px, 1.9vh, 16px) !important;
			color: #cbb996 !important;
		}
		.ww2-mp-refresh-btn {
			padding: 7px 18px !important;
			border: 1px solid rgba(206, 170, 104, .65) !important;
			border-radius: 5px !important;
			background: rgba(48, 36, 24, .88) !important;
			color: #f3dfb8 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(14px, 1.9vh, 16px) !important;
			font-weight: 700 !important;
			cursor: pointer !important;
			transition: background .15s ease, border-color .15s ease !important;
		}
		.ww2-mp-refresh-btn:hover:not(:disabled) {
			background: rgba(84, 60, 36, .95) !important;
			border-color: #e6c37a !important;
			color: #fff6dc !important;
		}
		.ww2-mp-room-list {
			display: flex !important;
			flex-direction: column !important;
			gap: 10px !important;
		}
		.ww2-mp-room-empty {
			padding: 28px 18px !important;
			text-align: center !important;
			color: #bcae92 !important;
			font-size: clamp(14px, 1.9vh, 16px) !important;
			background: rgba(14, 11, 8, .38) !important;
			border: 1px dashed rgba(188, 158, 108, .32) !important;
			border-radius: 6px !important;
		}
		.ww2-mp-room-row {
			display: flex !important;
			align-items: center !important;
			justify-content: space-between !important;
			gap: 14px !important;
			padding: 12px 16px !important;
			background: rgba(18, 14, 10, .68) !important;
			border: 1px solid rgba(196, 166, 112, .42) !important;
			border-radius: 6px !important;
		}
		.ww2-mp-room-row:hover {
			border-color: rgba(226, 192, 126, .75) !important;
			background: rgba(30, 23, 16, .78) !important;
		}
		.ww2-mp-room-info {
			display: flex !important;
			align-items: center !important;
			gap: 10px 16px !important;
			flex-wrap: wrap !important;
			min-width: 0 !important;
			flex: 1 1 auto !important;
		}
		.ww2-mp-room-name {
			font-size: clamp(15px, 2.1vh, 18px) !important;
			font-weight: 700 !important;
			color: #f7e4bc !important;
		}
		.ww2-mp-room-tag {
			padding: 2px 9px !important;
			border-radius: 4px !important;
			background: rgba(114, 86, 48, .48) !important;
			border: 1px solid rgba(206, 170, 104, .4) !important;
			color: #eedbb4 !important;
			font-size: clamp(12px, 1.7vh, 14px) !important;
			white-space: nowrap !important;
		}
		.ww2-mp-room-meta {
			font-size: clamp(13px, 1.8vh, 15px) !important;
			color: #c8b694 !important;
			white-space: nowrap !important;
		}
		.ww2-mp-join-btn {
			flex: 0 0 auto !important;
			padding: 7px 18px !important;
			border: 1px solid rgba(214, 174, 104, .75) !important;
			border-radius: 5px !important;
			background: #6b2b22 !important;
			color: #fff2d8 !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(14px, 1.9vh, 16px) !important;
			font-weight: 700 !important;
			cursor: pointer !important;
			transition: filter .15s ease !important;
		}
		.ww2-mp-join-btn:hover:not(:disabled) { filter: brightness(1.15) !important; }
		.ww2-mp-join-btn:disabled { opacity: .5 !important; cursor: default !important; }
		.ww2-mp-status {
			min-height: 22px !important;
			padding: 0 clamp(24px, 4vw, 48px) 12px !important;
			font-family: "Songti SC", "STSong", "SimSun", "WW2Songti", serif !important;
			font-size: clamp(13px, 1.8vh, 15px) !important;
			color: #ffd38a !important;
			text-align: left !important;
		}
	`;
	document.head.appendChild(s);
}

function clearLanding(): void {
	document.body.classList.remove("ww2-landing");
}

function prepareCleanNavigation(): void {
	try { (_status as any).reloading = true; } catch {}
	try { window.onbeforeunload = null; } catch {}
}

function safeReload(): void {
	prepareCleanNavigation();
	location.reload();
}

const SESSION_TOKEN_KEY = "ww2kill_session_token";
function getSessionToken(): string {
	try { return localStorage.getItem(SESSION_TOKEN_KEY) || ""; } catch { return ""; }
}
function setSessionToken(token?: string | null): void {
	try {
		if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
		else localStorage.removeItem(SESSION_TOKEN_KEY);
	} catch {}
}

async function startGame(mode: string, values: Record<string, any>, fallbackKey: string): Promise<void> {
	// 正常开局必须退出测试模式，避免上次测试的座位/武将/手牌配置残留。
	await game.promises.saveConfig("ww2kill_testmode", false);
	await game.promises.saveConfig("ww2kill_test", {});
	const modeConfig = { ...((lib.config as any).mode_config || {}) };
	modeConfig[mode] = { ...(modeConfig[mode] || {}), ...values };
	await game.promises.saveConfig("mode", mode);
	await game.promises.saveConfig("mode_config", modeConfig);
	for (const [key, value] of Object.entries(values)) {
		if (fallbackKey === "teamSize" && key === "teamSize") await game.promises.saveConfig("ww2kill_team_size", value);
		if (fallbackKey === "playerCount" && key === "playerCount") await game.promises.saveConfig("ww2kill_identity_players", value);
	}
	localStorage.setItem(lib.configprefix + "ww2kill_allow_directstart", "1");
	localStorage.setItem(lib.configprefix + "directstart", "true");
	localStorage.setItem(LANDING_KEY(), "1");
	safeReload();
}

function openSizes(root: HTMLElement, title: string, items: Array<{ label: string; run: () => void }>, back: () => void, testAction?: () => void, bgKey = "axis"): void {
	root.textContent = "";
	const setBg = mountLandingBg(root);
	setBg(bgKey);
	const box = mk("div", "landing-box");
	box.appendChild(brandHead());
	const panel = mk("div", "landing-panel sizes-panel");
	panel.appendChild(mk("div", "sizes-title", title));
	const sizes = mk("div", "sizes");
	for (const item of items) {
		const b = mk("button", "", item.label);
		b.onclick = item.run;
		sizes.appendChild(b);
	}
	panel.appendChild(sizes);
	const actions = mk("div", "sizes-actions");
	if (testAction) {
		const test = mk("button", "back", "测试模式");
		test.onclick = testAction;
		actions.appendChild(test);
	}
	const b = mk("button", "back", "返回");
	b.onclick = back;
	actions.appendChild(b);
	panel.appendChild(actions);
	box.appendChild(panel);
	root.appendChild(box);
}

const ACCOUNT_API = () => (window as any).__WW2_ACCOUNT_API__ || window.location.origin;

let currentUser: any = null;

async function accountRequest(path: string, options: any = {}): Promise<any> {
	const controller = new AbortController();
	const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 5000;
	const { timeoutMs: _timeout, ...fetchOptions } = options;
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	let res: Response;
	const token = getSessionToken();
	const headers: Record<string, string> = { "Content-Type": "application/json", ...(fetchOptions.headers || {}) };
	if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
	try {
		res = await fetch(ACCOUNT_API() + path, {
			credentials: "include",
			headers,
			signal: controller.signal,
			...fetchOptions,
		});
	} catch (e: any) {
		throw new Error(e && e.name === "AbortError" ? "账号服务连接超时" : "账号服务连接失败");
	} finally {
		clearTimeout(timer);
	}
	const data = await res.json().catch(() => ({}));
	if (!res.ok || data.success === false) {
		const err: any = new Error(data.error || `请求失败（${res.status}）`);
		err.status = res.status;
		throw err;
	}
	return data.data;
}

function displayNickname(user: any): string {
	const nick = user && typeof user.nickname === "string" ? user.nickname.trim() : "";
	return nick || String(user?.email || "玩家");
}

function refreshGreeting(): void {
	const text = `你好，${displayNickname(currentUser)}`;
	document.querySelectorAll(".ww2-account-greeting").forEach(el => {
		el.textContent = text;
	});
}

function accountBar(user: any): HTMLElement {
	const bar = mk("div");
	bar.className = "landing-account";
	bar.appendChild(mk("span", "ww2-account-greeting", `你好，${displayNickname(user)}`));
	const icon = (file: string, title: string) => {
		const b = mk("button", "ww2-icon-btn") as HTMLButtonElement;
		b.type = "button";
		b.title = title;
		b.setAttribute("aria-label", title);
		b.style.backgroundImage = `url("extension/ww2kill/image/ui/${file}")`;
		return b;
	};
	const manage = icon("icon-manage.png", "管理");
	manage.onclick = () => showManagePanel();
	bar.appendChild(manage);
	const out = icon("icon-exit.png", "退出登录");
	out.onclick = async () => {
		try { await accountRequest("/api/logout", { method: "POST", body: "{}" }); } catch (e) {}
		setSessionToken(null);
		try {
			localStorage.removeItem(lib.configprefix + "directstart");
			localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
			localStorage.removeItem(LANDING_KEY());
		} catch (e) {}
		currentUser = null;
		const root = document.getElementById("ww2-landing") as HTMLElement | null;
		if (root) showAuth(root);
		else createLanding();
	};
	bar.appendChild(out);
	const sound = icon(isSoundMuted() ? "icon-muted.png" : "icon-sound.png", isSoundMuted() ? "声音已关闭" : "声音已开启");
	sound.classList.add("ww2-sound-btn");
	sound.onclick = () => applySoundMuted(!isSoundMuted());
	bar.appendChild(sound);
	return bar;
}

function authFrame(root: HTMLElement, subtitle: string) {
	root.textContent = "";
	root.classList.add("auth-mode");
	mountLandingBg(root)("axis");
	const shell = mk("div", "landing-box");
	const header = brandHead();
	const card = mk("div", "landing-panel ww2-auth-card");
	const head = mk("div", "ww2-auth-head");
	head.appendChild(mk("h2", "", "内测账号"));
	head.appendChild(mk("p", "auth-lead", subtitle));
	const tabs = mk("div", "ww2-auth-tabs");
	const body = mk("div");
	const error = mk("div", "ww2-auth-error");
	error.setAttribute("role", "alert");
	error.setAttribute("aria-live", "polite");
	card.append(head, tabs, body, error);
	shell.append(header, card);
	const sound = mk("button", "ww2-icon-btn ww2-sound-fixed") as HTMLButtonElement;
	sound.type = "button";
	sound.id = "ww2-sound-fixed";
	sound.classList.add("ww2-sound-btn");
	const soundLabel = isSoundMuted() ? "声音已关闭" : "声音已开启";
	sound.title = soundLabel;
	sound.setAttribute("aria-label", soundLabel);
	sound.style.backgroundImage = `url("extension/ww2kill/image/ui/icon-${isSoundMuted() ? "muted" : "sound"}.png")`;
	sound.onclick = () => applySoundMuted(!isSoundMuted());
	root.appendChild(shell);
	root.appendChild(sound);
	const setError = (message: string, ok = false) => {
		error.textContent = message || "";
		error.className = "ww2-auth-error" + (message ? " show" : "") + (ok ? " ok" : "");
	};
	return { shell, card, head, tabs, body, error, setError };
}

function authField(label: string, type: string, placeholder: string, options: { autocomplete?: string; hint?: string; slot?: number; icon?: number } = {}) {
	const wrap = mk("div", "ww2-field" + (options.slot ? " f" + options.slot : "") + (options.icon ? " icon-" + options.icon : ""));
	const l = mk("label", "", label);
	const input = mk("input") as HTMLInputElement;
	input.type = type;
	input.placeholder = placeholder;
	input.autocomplete = options.autocomplete || "off";
	input.spellcheck = false;
	wrap.append(l, input);
	if (options.hint) wrap.appendChild(mk("div", "hint-line", options.hint));
	return { wrap, input };
}

function authSubmit(text: string): HTMLButtonElement {
	const b = mk("button", "ww2-auth-submit", text) as HTMLButtonElement;
	b.type = "submit";
	return b;
}

async function withLoading(btn: HTMLButtonElement, task: () => Promise<void>, error: (m: string) => void) {
	const old = btn.textContent!;
	btn.disabled = true;
	btn.textContent = "请稍候…";
	try { await task(); }
	catch (e: any) { error(e.message || "操作失败"); }
	finally { btn.disabled = false; btn.textContent = old; }
}

type InfoButton = { text: string; primary?: boolean; value?: any };
function showInfoDialog(opts: { title: string; message: string; buttons: InfoButton[] }): Promise<any> {
	document.getElementById("ww2-info-overlay")?.remove();
	return new Promise<any>(resolve => {
		const overlay = mk("div"); overlay.id = "ww2-info-overlay";
		const box = mk("div"); box.id = "ww2-info-box";
		if (opts.title) box.appendChild(mk("h3", "", opts.title));
		box.appendChild(mk("p", "", opts.message));
		const actions = mk("div", "ww2-info-actions");
		for (const b of opts.buttons) {
			const btn = mk("button", "ww2-info-btn" + (b.primary ? " primary" : ""), b.text);
			btn.onclick = () => { overlay.remove(); resolve(b.value ?? b.text); };
			actions.appendChild(btn);
		}
		box.appendChild(actions);
		overlay.appendChild(box);
		overlay.addEventListener("click", e => { if (e.target === overlay) { overlay.remove(); resolve(undefined); } });
		document.body.appendChild(overlay);
	});
}

function fieldError(wrap: HTMLElement): HTMLElement {
	const e = mk("div", "field-error");
	wrap.appendChild(e);
	return e;
}

function bindPressHighlight(btn: HTMLElement): void {
	let timer: ReturnType<typeof setTimeout> | null = null;
	const on = () => {
		if (timer) { clearTimeout(timer); timer = null; }
		btn.classList.add("is-pressed");
	};
	const off = (delay = 0) => {
		if (timer) clearTimeout(timer);
		if (delay > 0) timer = setTimeout(() => { btn.classList.remove("is-pressed"); timer = null; }, delay);
		else btn.classList.remove("is-pressed");
	};
	btn.addEventListener("pointerdown", on);
	btn.addEventListener("pointerup", () => off(120));
	btn.addEventListener("pointercancel", () => off(0));
	btn.addEventListener("pointerleave", () => off(0));
}

function isSoundMuted(): boolean {
	try {
		const cfg = (lib.config as any).ww2kill_menu_muted;
		if (typeof cfg === "boolean") return cfg;
		return (window as any).__ww2Muted === true || localStorage.getItem("ww2kill_muted") === "1";
	} catch { return false; }
}
function applySoundMuted(m: boolean): void {
	(window as any).__ww2Muted = m;
	try { localStorage.setItem("ww2kill_muted", m ? "1" : "0"); } catch {}
	try { setMenuMuted(m); } catch {}
	for (const a of Array.from(document.querySelectorAll("audio")) as HTMLAudioElement[]) a.muted = m;
	for (const b of Array.from(document.querySelectorAll(".ww2-sound-btn, #ww2-sound-fixed")) as HTMLElement[]) {
		b.style.backgroundImage = `url("extension/ww2kill/image/ui/icon-${m ? "muted" : "sound"}.png")`;
		const label = m ? "声音已关闭" : "声音已开启";
		b.title = label;
		b.setAttribute("aria-label", label);
	}
}

async function showAuth(root: HTMLElement): Promise<void> {
	const frame = authFrame(root, "登录，或使用邀请码注册。");
	const { tabs, body, setError } = frame;
	frame.head.style.display = "none";

	let currentForm: HTMLFormElement | null = null;

	const loginTab = mk("button", "active", "登录");
	const regTab = mk("button", "", "注册");
	loginTab.type = regTab.type = "button";
	tabs.append(loginTab, regTab);

	const renderLogin = () => {
		loginTab.classList.add("active"); regTab.classList.remove("active");
		body.textContent = ""; setError("");
		const email = authField("邮箱", "email", "请输入邮箱", { autocomplete: "username", slot: 2, icon: 1 });
		const password = authField("密码", "password", "请输入密码", { autocomplete: "current-password", slot: 3, icon: 2 });
		const eEmail = fieldError(email.wrap), ePwd = fieldError(password.wrap);
		const clear = () => { eEmail.textContent = ""; ePwd.textContent = ""; };
		email.input.addEventListener("input", () => { eEmail.textContent = ""; setError(""); });
		password.input.addEventListener("input", () => { ePwd.textContent = ""; setError(""); });
		const form = mk("form", "ww2-auth-form asset-form");
		form.noValidate = true;
		const submit = authSubmit("登录");
		submit.classList.add("plaque-btn", "left");
		const forgot = mk("button", "ww2-auth-link plaque-btn right", "忘记密码");
		forgot.type = "button";
		bindPressHighlight(submit);
		bindPressHighlight(forgot);
		form.append(email.wrap, password.wrap, submit, forgot);
		body.appendChild(form);
		currentForm = form;
		form.onsubmit = e => {
			e.preventDefault(); clear(); setError("");
			const mail = email.input.value.trim();
			const pwd = password.input.value;
			let bad = false;
			if (!mail) { eEmail.textContent = "请输入邮箱"; bad = true; }
			else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { eEmail.textContent = "邮箱格式不正确"; bad = true; }
			if (!pwd) { ePwd.textContent = "请输入密码"; bad = true; }
			if (bad) return;
			void withLoading(submit, async () => {
				const data = await accountRequest("/api/login", { method: "POST", body: JSON.stringify({ email: mail, password: pwd }) });
				if (data?.sessionToken) setSessionToken(data.sessionToken);
				currentUser = data.user; showMain(root);
			}, msg => {
				if (/邮箱|账号|用户/.test(msg) && !/密码/.test(msg)) eEmail.textContent = msg;
				else if (/密码|邮箱/.test(msg)) ePwd.textContent = msg;
				else setError(msg);
			});
		};
		forgot.onclick = () => void showForgotPassword(root);
	};

	const renderRegister = () => {
		regTab.classList.add("active"); loginTab.classList.remove("active");
		body.textContent = ""; setError("");
		const email = authField("邮箱", "email", "请输入邮箱", { autocomplete: "username", slot: 1, icon: 1 });
		const password = authField("密码", "password", "请输入密码", { autocomplete: "new-password", slot: 2, icon: 2 });
		const password2 = authField("确认密码", "password", "再次输入密码", { autocomplete: "new-password", slot: 3, icon: 3 });
		const invite = authField("邀请码", "text", "请输入邀请码", { slot: 4, icon: 4 });
		const eEmail = fieldError(email.wrap), ePwd = fieldError(password.wrap);
		const ePwd2 = fieldError(password2.wrap), eInvite = fieldError(invite.wrap);
		const clear = () => { for (const e of [eEmail, ePwd, ePwd2, eInvite]) e.textContent = ""; };
		email.input.addEventListener("input", () => { eEmail.textContent = ""; });
		password.input.addEventListener("input", () => { ePwd.textContent = ""; });
		password2.input.addEventListener("input", () => { ePwd2.textContent = ""; });
		invite.input.addEventListener("input", () => { eInvite.textContent = ""; });
		const form = mk("form", "ww2-auth-form asset-form");
		form.noValidate = true;
		const submit = authSubmit("注册");
		submit.classList.add("plaque-btn", "left");
		const getInvite = mk("button", "ww2-auth-link plaque-btn right", "获取邀请码");
		getInvite.type = "button";
		bindPressHighlight(submit);
		bindPressHighlight(getInvite);
		getInvite.onclick = () => { void showInfoDialog({ title: "", message: "邀请码由管理员发放，请联系管理员获取。", buttons: [{ text: "OK", primary: true }] }); };
		form.append(email.wrap, password.wrap, password2.wrap, invite.wrap, submit, getInvite);
		body.appendChild(form);
		currentForm = form;
		form.onsubmit = e => {
			e.preventDefault(); clear(); setError("");
			let bad = false;
			if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.input.value.trim())) { eEmail.textContent = "邮箱格式不正确"; bad = true; }
			if (password.input.value.length < 8) { ePwd.textContent = "密码至少8位"; bad = true; }
			if (!password2.input.value || password.input.value !== password2.input.value) { ePwd2.textContent = "两次输入密码不一致"; bad = true; }
			if (!invite.input.value.trim()) { eInvite.textContent = "邀请码不正确"; bad = true; }
			if (bad) return;
			const old = submit.textContent!;
			submit.disabled = true; submit.textContent = "请稍候…";
			void (async () => {
				try {
					const data = await accountRequest("/api/register", { method: "POST", body: JSON.stringify({ email: email.input.value, password: password.input.value, inviteCode: invite.input.value.trim() }) });
					if (data?.sessionToken) setSessionToken(data.sessionToken);
					currentUser = data.user; showMain(root);
				} catch (err: any) {
					const msg = err?.message || "注册失败";
					if (/邀请码/.test(msg)) eInvite.textContent = "邀请码不正确";
					else setError(msg);
				} finally { submit.disabled = false; submit.textContent = old; }
			})();
		};
	};

	loginTab.onclick = () => { if (!loginTab.classList.contains("active")) renderLogin(); };
	regTab.onclick = () => { if (!regTab.classList.contains("active")) renderRegister(); };
	renderLogin();
}

async function showForgotPassword(root: HTMLElement): Promise<void> {
	const frame = authFrame(root, "");
	frame.head.style.display = "none";
	frame.tabs.textContent = "";
	const only = mk("button", "active", "找回密码");
	only.type = "button";
	only.disabled = true;
	only.style.pointerEvents = "none";
	frame.tabs.appendChild(only);
	frame.body.textContent = "";
	const email = authField("邮箱", "email", "请输入邮箱", { autocomplete: "username", slot: 2, icon: 1 });
	const form = mk("form", "ww2-auth-form asset-form");
	form.noValidate = true;
	const submit = authSubmit("发送邮件");
	submit.classList.add("plaque-btn", "left");
	const back = mk("button", "ww2-auth-link plaque-btn right", "返回");
	back.type = "button";
	bindPressHighlight(submit);
	bindPressHighlight(back);
	back.onclick = () => void showAuth(root);
	form.append(email.wrap, submit, back);
	frame.body.appendChild(form);
	const err = fieldError(email.wrap);
	form.onsubmit = e => {
		e.preventDefault();
		err.textContent = "";
		const value = email.input.value.trim();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { err.textContent = "邮箱格式不正确"; return; }
		void withLoading(submit, async () => {
			const data = await accountRequest("/api/forgot-password", { method: "POST", body: JSON.stringify({ email: value }) });
			frame.setError(data.message || "如果邮箱已注册，重置邮件已发送", true);
		}, m => frame.setError(m));
	};
}

async function showResetPassword(root: HTMLElement, token: string): Promise<void> {
	const frame = authFrame(root, "");
	frame.head.style.display = "none";
	frame.tabs.textContent = "";
	const only = mk("button", "active", "重置密码");
	only.type = "button";
	only.disabled = true;
	only.style.pointerEvents = "none";
	frame.tabs.appendChild(only);
	frame.body.textContent = "";

	const email = authField("邮箱", "email", "正在验证重置链接…", { autocomplete: "username", slot: 1, icon: 1 });
	email.input.readOnly = true;
	const p1 = authField("新密码", "password", "请输入新密码（至少8位）", { autocomplete: "new-password", slot: 2, icon: 2 });
	const p2 = authField("确认密码", "password", "再次输入新密码", { autocomplete: "new-password", slot: 3, icon: 3 });
	const ePwd = fieldError(p1.wrap), ePwd2 = fieldError(p2.wrap);
	p1.input.addEventListener("input", () => { ePwd.textContent = ""; frame.setError(""); });
	p2.input.addEventListener("input", () => { ePwd2.textContent = ""; frame.setError(""); });

	const form = mk("form", "ww2-auth-form asset-form");
	form.noValidate = true;
	const submit = authSubmit("重置密码");
	submit.classList.add("plaque-btn", "left");
	const back = mk("button", "ww2-auth-link plaque-btn right", "返回登录");
	back.type = "button";
	bindPressHighlight(submit);
	bindPressHighlight(back);
	back.onclick = () => {
		history.replaceState({}, "", location.pathname);
		void showAuth(root);
	};
	form.append(email.wrap, p1.wrap, p2.wrap, submit, back);
	frame.body.appendChild(form);

	try {
		const info = await accountRequest(`/api/reset-password/verify?token=${encodeURIComponent(token)}`);
		email.input.value = info.email || "";
	} catch (err: any) {
		email.input.placeholder = "重置链接无效或已过期";
		p1.input.disabled = true;
		p2.input.disabled = true;
		submit.disabled = true;
		frame.setError(err?.message || "重置链接无效或已过期，请重新申请");
	}

	form.onsubmit = e => {
		e.preventDefault();
		ePwd.textContent = ""; ePwd2.textContent = ""; frame.setError("");
		let bad = false;
		if (p1.input.value.length < 8) { ePwd.textContent = "密码至少8位"; bad = true; }
		if (!p2.input.value || p1.input.value !== p2.input.value) { ePwd2.textContent = "两次输入密码不一致"; bad = true; }
		if (bad) return;
		void withLoading(submit, async () => {
			await accountRequest("/api/reset-password", { method: "POST", body: JSON.stringify({ token, password: p1.input.value }) });
			history.replaceState({}, "", location.pathname);
			frame.setError("密码已重置，正在返回登录…", true);
			setTimeout(() => void showAuth(root), 900);
		}, m => frame.setError(m));
	};
}

async function showManagePanel(): Promise<void> {
	document.getElementById("ww2-admin-modal")?.remove();
	document.getElementById("ww2-landing-modal")?.remove();
	const isAdmin = currentUser?.role === "admin";
	const modal = mk("div");
	modal.id = "ww2-landing-modal";
	const box = mk("div", "box ww2-archive-box ww2-manage-modal");

	const head = mk("div", "ww2-archive-head");
	const tabsWrap = mk("div", "ww2-archive-tabs");
	const close = mk("button", "ww2-archive-close ww2-admin-close") as HTMLButtonElement;
	close.type = "button";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭账号与管理");
	close.onclick = () => modal.remove();

	const tabSettings = mk("button", "ww2-archive-tab ww2-manage-tab active", "用户设置") as HTMLButtonElement;
	tabSettings.type = "button";
	const tabPassword = mk("button", "ww2-archive-tab ww2-manage-tab", "重置密码") as HTMLButtonElement;
	tabPassword.type = "button";
	tabsWrap.append(tabSettings, tabPassword);

	let tabAdmin: HTMLButtonElement | null = null;
	if (isAdmin) {
		tabAdmin = mk("button", "ww2-archive-tab ww2-manage-tab", "管理员后台") as HTMLButtonElement;
		tabAdmin.type = "button";
		tabsWrap.appendChild(tabAdmin);
	}
	head.append(tabsWrap, close);

	const divider = mk("div", "ww2-archive-divider");
	const body = mk("div", "ww2-archive-body");

	// ---- Tab 1：用户设置（所有人可见） ----
	const settingsView = mk("div", "ww2-settings-body");

	const profileCard = mk("div", "ww2-settings-card");
	profileCard.appendChild(mk("h4", "", "基本信息"));
	const emailRow = mk("div", "ww2-settings-row");
	emailRow.append(mk("span", "ww2-settings-label", "账号邮箱"), mk("span", "ww2-settings-value", currentUser?.email || "—"));
	const nickRow = mk("div", "ww2-settings-row");
	const nickInput = mk("input", "ww2-settings-input") as HTMLInputElement;
	nickInput.id = "ww2-settings-nickname";
	nickInput.type = "text";
	nickInput.maxLength = 32;
	nickInput.placeholder = "留空则默认显示邮箱";
	nickInput.value = displayNickname(currentUser);
	const nickSave = mk("button", "ww2-settings-btn", "保存昵称") as HTMLButtonElement;
	nickSave.type = "button";
	nickRow.append(mk("span", "ww2-settings-label", "用户昵称"), nickInput, nickSave);
	const nickMsg = mk("div", "ww2-settings-msg", "");
	nickSave.onclick = async () => {
		nickMsg.textContent = "";
		nickMsg.classList.remove("ok");
		nickSave.disabled = true;
		try {
			const data = await accountRequest("/api/profile", {
				method: "POST",
				body: JSON.stringify({ nickname: nickInput.value }),
			});
			if (data?.user) {
				currentUser = data.user;
				nickInput.value = displayNickname(currentUser);
				refreshGreeting();
			}
			nickMsg.textContent = "昵称已保存";
			nickMsg.classList.add("ok");
		} catch (e: any) {
			nickMsg.textContent = e?.message || "保存失败";
		} finally {
			nickSave.disabled = false;
		}
	};
	profileCard.append(emailRow, nickRow, nickMsg);
	settingsView.appendChild(profileCard);

	// ---- Tab 2：重置密码（所有人可见） ----
	const passwordView = mk("div", "ww2-settings-body ww2-manage-panel-hidden");
	const pwdCard = mk("div", "ww2-settings-card");
	pwdCard.appendChild(mk("h4", "", "修改登录密码"));
	const oldPwdRow = mk("div", "ww2-settings-row");
	const oldPwd = mk("input", "ww2-settings-input") as HTMLInputElement;
	oldPwd.type = "password";
	oldPwd.placeholder = "请输入当前密码";
	oldPwdRow.append(mk("span", "ww2-settings-label", "当前密码"), oldPwd);

	const newPwdRow = mk("div", "ww2-settings-row");
	const newPwd = mk("input", "ww2-settings-input") as HTMLInputElement;
	newPwd.type = "password";
	newPwd.placeholder = "请输入新密码（至少 8 位）";
	newPwdRow.append(mk("span", "ww2-settings-label", "新密码"), newPwd);

	const confirmPwdRow = mk("div", "ww2-settings-row");
	const confirmPwd = mk("input", "ww2-settings-input") as HTMLInputElement;
	confirmPwd.type = "password";
	confirmPwd.placeholder = "请再次输入新密码";
	confirmPwdRow.append(mk("span", "ww2-settings-label", "确认密码"), confirmPwd);

	const pwdActions = mk("div", "ww2-settings-row");
	const pwdSave = mk("button", "ww2-settings-btn", "确认重置密码") as HTMLButtonElement;
	pwdSave.type = "button";
	const pwdMsg = mk("div", "ww2-settings-msg", "");
	pwdActions.append(mk("span", "ww2-settings-label", ""), pwdSave);
	pwdSave.onclick = async () => {
		pwdMsg.textContent = "";
		pwdMsg.classList.remove("ok");
		if (!oldPwd.value) { pwdMsg.textContent = "请输入当前密码"; return; }
		if (newPwd.value.length < 8) { pwdMsg.textContent = "新密码至少 8 位"; return; }
		if (newPwd.value !== confirmPwd.value) { pwdMsg.textContent = "两次输入的新密码不一致"; return; }
		pwdSave.disabled = true;
		try {
			const data = await accountRequest("/api/change-password", {
				method: "POST",
				body: JSON.stringify({ currentPassword: oldPwd.value, newPassword: newPwd.value }),
			});
			oldPwd.value = "";
			newPwd.value = "";
			confirmPwd.value = "";
			pwdMsg.textContent = data?.message || "密码已重置";
			pwdMsg.classList.add("ok");
		} catch (e: any) {
			pwdMsg.textContent = e?.message || "重置密码失败";
		} finally {
			pwdSave.disabled = false;
		}
	};
	pwdCard.append(oldPwdRow, newPwdRow, confirmPwdRow, pwdActions, pwdMsg);
	passwordView.appendChild(pwdCard);

	// ---- Tab 3：管理员后台（仅管理员可见） ----
	const adminView = mk("div", "ww2-admin-body ww2-manage-panel-hidden");
	let adminLoaded = false;
	let loadAdminUsers: (() => Promise<void>) | null = null;

	if (isAdmin) {
		const stats = mk("div", "ww2-admin-stats");
		const statUsers = mk("div", "ww2-admin-stat");
		const statUsersNum = mk("b", "", "—");
		statUsers.append(statUsersNum, mk("span", "", "用户总数"));
		const statAdmins = mk("div", "ww2-admin-stat");
		const statAdminsNum = mk("b", "", "—");
		statAdmins.append(statAdminsNum, mk("span", "", "管理员"));
		stats.append(statUsers, statAdmins);

		const toolbar = mk("div", "ww2-admin-toolbar");
		const gen = mk("button", "primary", "生成邀请码");
		const refresh = mk("button", "", "刷新列表");
		const note = mk("span", "ww2-admin-note", "邀请码一次性使用");
		toolbar.append(gen, refresh, note);

		const inviteBox = mk("div", "ww2-admin-invite");
		const inviteText = mk("span", "", "");
		const copy = mk("button", "", "复制");
		const hideInvite = mk("button", "", "关闭");
		hideInvite.onclick = () => inviteBox.classList.remove("show");
		inviteBox.append(mk("span", "", "新邀请码："), inviteText, copy, hideInvite);

		const unusedBox = mk("div", "ww2-admin-unused");
		const unusedHead = mk("div", "ww2-admin-unused-head");
		const unusedTitle = mk("span", "", "未使用的邀请码（点击即可复制）");
		const unusedCount = mk("span", "", "0 个");
		unusedHead.append(unusedTitle, unusedCount);
		const unusedList = mk("div", "ww2-admin-unused-list");
		unusedBox.append(unusedHead, unusedList);

		const error = mk("div", "ww2-admin-error");
		const scroll = mk("div", "ww2-admin-scroll");
		const table = mk("div", "ww2-admin-table");
		const headRow = mk("div", "ww2-admin-row head");
		for (const t of ["邮箱", "角色", "使用的邀请码", "注册时间", "操作"]) headRow.appendChild(mk("div", "", t));
		table.appendChild(headRow);
		scroll.appendChild(table);
		adminView.append(stats, toolbar, inviteBox, unusedBox, error, scroll);

		const setError = (msg = "") => { error.textContent = msg; error.classList.toggle("show", !!msg); };
		const setInvite = (code: string) => { inviteText.textContent = code; inviteBox.classList.add("show"); };
		const copyText = async (text: string): Promise<boolean> => {
			try {
				await navigator.clipboard.writeText(text);
				return true;
			} catch {
				try {
					const ta = document.createElement("textarea");
					ta.value = text;
					ta.style.cssText = "position:fixed;left:-9999px;top:0;";
					document.body.appendChild(ta);
					ta.select();
					const ok = document.execCommand("copy");
					ta.remove();
					return ok;
				} catch {
					return false;
				}
			}
		};

		const renderUnusedInvites = (invites: Array<{ code: string; role?: string }>) => {
			unusedList.replaceChildren();
			unusedCount.textContent = `${invites.length} 个`;
			if (!invites.length) {
				unusedList.appendChild(mk("span", "ww2-admin-unused-empty", "当前没有未使用的邀请码，点击上方「生成邀请码」即可创建。"));
				return;
			}
			for (const inv of invites) {
				const chip = mk("button", "ww2-admin-unused-chip") as HTMLButtonElement;
				chip.type = "button";
				const roleTag = inv.role === "admin" ? " [管理员]" : "";
				const label = `${inv.code}${roleTag}`;
				chip.textContent = `${label} · 点击复制`;
				chip.onclick = async () => {
					const ok = await copyText(inv.code);
					if (ok) {
						chip.classList.add("copied");
						chip.textContent = `${label} · 已复制`;
						setTimeout(() => {
							chip.classList.remove("copied");
							chip.textContent = `${label} · 点击复制`;
						}, 1400);
					} else {
						setError("复制失败，请手动选择邀请码");
					}
				};
				unusedList.appendChild(chip);
			}
		};

		const refreshList = async () => {
			setError("");
			try {
				const [data, invData] = await Promise.all([
					accountRequest("/api/admin/users"),
					accountRequest("/api/admin/invites").catch(() => ({ invites: [] })),
				]);
				renderUnusedInvites(Array.isArray(invData?.invites) ? invData.invites : []);
				const users = data.users || [];
				statUsersNum.textContent = String(users.length);
				statAdminsNum.textContent = String(users.filter((u: any) => u.role === "admin").length);
				table.querySelectorAll(".ww2-admin-row:not(.head)").forEach(n => n.remove());
				if (!users.length) {
					table.appendChild(mk("div", "ww2-admin-empty", "还没有用户。生成一个邀请码开始内测。"));
					return;
				}
				for (const u of users) {
					const row = mk("div", "ww2-admin-row");
					row.appendChild(mk("div", "email", u.email));
					const role = mk("div");
					role.appendChild(mk("span", "ww2-admin-role" + (u.role === "admin" ? " admin" : ""), u.role === "admin" ? "管理员" : "用户"));
					row.appendChild(role);
					row.appendChild(mk("div", "muted", u.inviteCode || "—"));
					const date = u.createdAt ? new Date(u.createdAt).toLocaleDateString("zh-CN") : "—";
					row.appendChild(mk("div", "muted", date));
					const op = mk("div");
					const reset = mk("button", "", "重置密码邮件");
					reset.onclick = async () => {
						reset.disabled = true; reset.textContent = "发送中…";
						try {
							const r = await accountRequest(`/api/admin/users/${u.id}/reset`, { method: "POST", body: "{}" });
							setError(r.message || "重置邮件已发送");
						} catch (e: any) { setError(e.message); }
						finally { reset.disabled = false; reset.textContent = "重置密码邮件"; }
					};
					op.appendChild(reset);
					row.appendChild(op);
					table.appendChild(row);
				}
			} catch (e: any) { setError(e.message); }
		};

		gen.onclick = async () => {
			setError("");
			gen.disabled = true;
			try {
				const r = await accountRequest("/api/admin/invites", { method: "POST", body: "{}" });
				setInvite(r.code);
				const invData = await accountRequest("/api/admin/invites").catch(() => null);
				if (invData && Array.isArray(invData.invites)) renderUnusedInvites(invData.invites);
			}
			catch (e: any) { setError(e.message); }
			finally { gen.disabled = false; }
		};
		copy.onclick = async () => {
			const ok = await copyText(inviteText.textContent || "");
			if (ok) { copy.textContent = "已复制"; setTimeout(() => (copy.textContent = "复制"), 1200); }
			else setError("复制失败，请手动选择邀请码");
		};
		refresh.onclick = () => void refreshList();
		loadAdminUsers = refreshList;
	}

	const switchTab = (target: "settings" | "password" | "admin") => {
		const active = target === "admin" && !isAdmin ? "settings" : target;
		tabSettings.classList.toggle("active", active === "settings");
		tabPassword.classList.toggle("active", active === "password");
		if (tabAdmin) tabAdmin.classList.toggle("active", active === "admin");
		settingsView.classList.toggle("ww2-manage-panel-hidden", active !== "settings");
		passwordView.classList.toggle("ww2-manage-panel-hidden", active !== "password");
		adminView.classList.toggle("ww2-manage-panel-hidden", active !== "admin");
		if (active === "admin" && !adminLoaded && loadAdminUsers) {
			adminLoaded = true;
			void loadAdminUsers();
		}
	};
	tabSettings.onclick = () => switchTab("settings");
	tabPassword.onclick = () => switchTab("password");
	if (tabAdmin) tabAdmin.onclick = () => switchTab("admin");

	body.append(settingsView, passwordView, adminView);
	box.append(head, divider, body);
	modal.appendChild(box);
	modal.onclick = e => { if (e.target === modal) modal.remove(); };
	document.body.appendChild(modal);
}

const LANDING_CAPTIONS: Record<string, string> = {
	"normandy.jpg": "1944年6月，诺曼底奥马哈海滩，盟军士兵正在抢滩登陆。",
	"pearl.jpg": "1941年12月，夏威夷珍珠港，亚利桑那号战列舰在空袭中燃烧。",
	"iwojima.jpg": "1945年2月，硫磺岛折钵山，美军士兵竖起星条旗。",
	"stalingrad.jpg": "1942年，斯大林格勒，儿童喷泉矗立在城市废墟之间。",
	"reichstag.jpg": "1945年5月，柏林国会大厦，苏军士兵将红旗插上屋顶。",
	"lugouqiao.jpg": "1937年7月，北平卢沟桥，中国守军顽强抗击来犯日军。",
	"kursk.jpg": "1943年7月，库尔斯克普罗霍罗夫卡，苏军步兵随坦克发起反击。",
	"northafrica.jpg": "1942年，北非沙漠，英军装甲部队穿越沙丘推进。",
	"paratroopers.jpg": "1945年3月，德国韦塞尔，盟军伞兵空降。",
	"cef.jpg": "1944年，缅甸萨尔温江，中国远征军渡过临时吊桥开赴前线。",
};

const LANDING_PHOTOS: Record<string, string[]> = {
	axis: ["normandy.jpg", "kursk.jpg"],
	identity: ["pearl.jpg", "paratroopers.jpg"],
	multi: ["kursk.jpg", "normandy.jpg"],
	archive: ["iwojima.jpg", "stalingrad.jpg", "cef.jpg", "northafrica.jpg"],
	chars: ["iwojima.jpg", "cef.jpg"],
	cards: ["stalingrad.jpg", "northafrica.jpg"],
	help: ["reichstag.jpg"],
	options: ["reichstag.jpg"],
	about: ["lugouqiao.jpg"],
};

function mountLandingBg(root: HTMLElement): (key: string, index?: number) => void {
	const makeLayer = () => {
		const layer = mk("div", "landing-bg");
		layer.appendChild(mk("div", "sharp"));
		return layer;
	};
	const layers = [makeLayer(), makeLayer()];
	const caption = mk("div", "landing-caption");
	root.append(layers[0], layers[1], mk("div", "landing-scrim"), caption);
	installCaptionFocus(root, caption);
	let front = 0;
	return (key: string, index = 0) => {
		const list = LANDING_PHOTOS[key];
		if (!list || !list.length) return;
		const file = list[index % list.length];
		const next = 1 - front;
		layers[next].style.backgroundImage = `url("extension/ww2kill/image/landing/${file}")`;
		layers[next].classList.add("on");
		layers[front].classList.remove("on");
		front = next;
		caption.textContent = LANDING_CAPTIONS[file] || "";
	};
}

function installCaptionFocus(root: HTMLElement, caption: HTMLElement): void {
	const clear = () => root.classList.remove("caption-focus");
	caption.addEventListener("mouseenter", () => root.classList.add("caption-focus"));
	caption.addEventListener("mouseleave", clear);
	caption.addEventListener("click", e => {
		e.stopPropagation();
		root.classList.add("caption-focus");
		const once = () => { clear(); document.removeEventListener("click", once, true); };
		setTimeout(() => document.addEventListener("click", once, true), 0);
	});
}

function brandHead(): HTMLElement {
	const head = mk("div", "landing-head");
	const logo = mk("img", "brand-logo") as HTMLImageElement;
	logo.src = "extension/ww2kill/image/landing/title.png";
	logo.alt = "二战杀";
	head.appendChild(logo);
	return head;
}

function buildMainShell(root: HTMLElement) {
	root.textContent = "";
	root.classList.remove("auth-mode");
	const setBg = mountLandingBg(root);
	setBg("axis");
	const box = mk("div", "landing-box");
	box.appendChild(brandHead());
	const panel = mk("div", "landing-panel main-panel");
	if (currentUser) root.appendChild(accountBar(currentUser));
	return { box, panel, setBg };
}

function showSubMenu(root: HTMLElement, items: Array<{ label: string; run: () => void }>): void {
	const { box, panel } = buildMainShell(root);
	const isFour = items.length <= 4;
	if (isFour) panel.classList.add("panel-4");
	const btns = mk("div", "menu-btns" + (isFour ? " rows-2" : ""));
	for (const it of items) {
		const b = mk("button", "", it.label);
		bindPressHighlight(b);
		b.onclick = () => it.run();
		btns.appendChild(b);
	}
	panel.appendChild(btns);
	box.appendChild(panel);
	root.appendChild(box);
}

function hallNickname(): string {
	return displayNickname(currentUser).slice(0, 32);
}

function hallAvatar(): string {
	return String((lib.config as any).connect_avatar || "caocao");
}

function hallSocketUrl(): string {
	const proto = location.protocol === "https:" ? "wss:" : "ws:";
	const token = getSessionToken();
	return token
		? `${proto}//${location.host}/ws?token=${encodeURIComponent(token)}`
		: `${proto}//${location.host}/ws`;
}


async function ensureHall(): Promise<void> {
	const ws: any = (game as any).ws;
	if (ws && ws.readyState === 1) return;
	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error("连接大厅超时")), 8000);
		try {
			game.connect(hallSocketUrl(), (ok: boolean) => {
				clearTimeout(timer);
				ok ? resolve() : reject(new Error("连接大厅失败"));
			});
		} catch (e) {
			clearTimeout(timer);
			reject(e);
		}
	});
}

function generateRoomCode(): string {
	return "WW2-" + Math.random().toString(36).slice(2, 8).toUpperCase();
}

function hallErrorText(type: string, reason: string): string {
	if (type === "create") {
		if (reason === "exists") return "房间码已存在，请重试";
		if (reason === "invalid_key") return "房间码或登录状态无效，请重新登录";
		return "创建房间失败，请稍后重试";
	}
	if (reason === "not_found") return "房间不存在或已解散";
	if (reason === "started") return "加入失败：该房间游戏已开始";
	if (reason === "full") return "加入失败：该房间人数已满";
	return "加入房间失败，请检查房间码后重试";
}

function leaveLandingForOnline(): void {
	document.getElementById("ww2-mp-modal")?.remove();
	document.getElementById("ww2-landing-modal")?.remove();
	document.getElementById("ww2-landing")?.remove();
	document.body.classList.remove("ww2-landing");
	void runInGameLoading();
}

function formatMultiplayerModeLabel(mode: string, number: number): string {
	if (mode === "ww2identity") return `身份局 · ${number}人`;
	const side = number >= 8 ? "4v4" : "3v3";
	return `同盟国vs轴心国 · ${side}`;
}

function showMultiplayer(_root: HTMLElement): void {
	document.getElementById("ww2-mp-modal")?.remove();
	document.getElementById("ww2-landing-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-landing-modal";
	const box = mk("div", "box ww2-archive-box ww2-mp-modal");
	box.id = "ww2-mp-box";

	const head = mk("div", "ww2-archive-head");
	const tabsWrap = mk("div", "ww2-archive-tabs");
	const close = mk("button", "ww2-archive-close") as HTMLButtonElement;
	close.type = "button";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭多人联机");
	close.onclick = () => modal.remove();
	head.append(tabsWrap, close);

	const divider = mk("div", "ww2-archive-divider");
	const body = mk("div", "ww2-archive-body");
	const content = mk("div", "ww2-mp-content");
	const status = mk("div", "ww2-mp-status", "");
	status.id = "ww2-mp-status";

	// ---- Tab 1：创建房间 ----
	const createPanel = mk("div", "ww2-mp-panel");
	createPanel.id = "ww2-mp-tab-create";

	const modeField = mk("div", "ww2-mp-field");
	modeField.appendChild(mk("div", "ww2-mp-field-title", "游戏模式"));

	let selected: { mode: string; number: number; label: string } = {
		mode: "axisallies",
		number: 6,
		label: "同盟国vs轴心国 3v3",
	};

	const modeGroups: Array<{
		groupLabel: string;
		options: Array<{ mode: string; number: number; text: string; label: string }>;
	}> = [
		{
			groupLabel: "同盟国vs轴心国：",
			options: [
				{ mode: "axisallies", number: 6, text: "3v3", label: "同盟国vs轴心国 3v3" },
				{ mode: "axisallies", number: 8, text: "4v4", label: "同盟国vs轴心国 4v4" },
			],
		},
		{
			groupLabel: "身份局：",
			options: [
				{ mode: "ww2identity", number: 5, text: "5人", label: "身份局 5人" },
				{ mode: "ww2identity", number: 6, text: "6人", label: "身份局 6人" },
				{ mode: "ww2identity", number: 7, text: "7人", label: "身份局 7人" },
				{ mode: "ww2identity", number: 8, text: "8人", label: "身份局 8人" },
			],
		},
	];

	for (const group of modeGroups) {
		const row = mk("div", "ww2-mp-mode-row");
		row.appendChild(mk("span", "ww2-mp-mode-label", group.groupLabel));
		for (const opt of group.options) {
			const lbl = document.createElement("label");
			lbl.className = "ww2-mp-radio";
			const radio = document.createElement("input");
			radio.type = "radio";
			radio.name = "ww2-mp-mode";
			radio.value = `${opt.mode}:${opt.number}`;
			radio.checked = opt.mode === selected.mode && opt.number === selected.number;
			radio.onchange = () => {
				if (!radio.checked) return;
				selected = { mode: opt.mode, number: opt.number, label: opt.label };
				status.textContent = "";
			};
			lbl.append(radio, document.createTextNode(opt.text));
			row.appendChild(lbl);
		}
		modeField.appendChild(row);
	}

	const nameField = mk("div", "ww2-mp-field");
	nameField.appendChild(mk("div", "ww2-mp-field-title", "房间名"));
	const roomNameInput = mk("input", "ww2-mp-name-input") as HTMLInputElement;
	roomNameInput.id = "ww2-mp-room-name";
	roomNameInput.type = "text";
	roomNameInput.maxLength = 32;
	roomNameInput.placeholder = `${hallNickname()} 的房间`;
	nameField.appendChild(roomNameInput);

	const createActions = mk("div", "ww2-mp-actions");
	const createBtn = mk("button", "ww2-mp-primary-btn", "创建房间") as HTMLButtonElement;
	createBtn.id = "ww2-mp-create";
	createBtn.type = "button";
	createActions.appendChild(createBtn);

	createPanel.append(modeField, nameField, createActions);

	// ---- Tab 2：加入房间 ----
	const joinPanel = mk("div", "ww2-mp-panel ww2-mp-panel-hidden");
	joinPanel.id = "ww2-mp-tab-join";

	const toolbar = mk("div", "ww2-mp-toolbar");
	const toolbarHint = mk("span", "ww2-mp-toolbar-hint", "选择一个等待中的房间加入对局");
	const refreshBtn = mk("button", "ww2-mp-refresh-btn", "刷新") as HTMLButtonElement;
	refreshBtn.id = "ww2-mp-refresh";
	refreshBtn.type = "button";
	toolbar.append(toolbarHint, refreshBtn);

	const roomsWrap = mk("div", "ww2-mp-room-list");
	roomsWrap.id = "ww2-mp-room-list";
	joinPanel.append(toolbar, roomsWrap);

	let busy = false;
	const setBusy = (nextBusy: boolean) => {
		busy = nextBusy;
		createBtn.disabled = nextBusy;
		refreshBtn.disabled = nextBusy;
		roomsWrap.querySelectorAll<HTMLButtonElement>(".ww2-mp-join-btn").forEach(btn => {
			btn.disabled = nextBusy;
		});
	};

	const setHallErrorHandler = () => {
		(window as any).__ww2OnHallError = (type: string, reason: string) => {
			status.textContent = hallErrorText(type, reason);
			setBusy(false);
		};
	};

	const joinRoomByCode = async (rawCode: string) => {
		const room = rawCode.trim().toUpperCase();
		if (!room || busy) return;
		try {
			setBusy(true);
			status.textContent = "正在连接大厅…";
			setHallErrorHandler();
			const nickname = hallNickname();
			(lib.config as any).connect_nickname = nickname;
			(game as any).onlineKey = `u${currentUser?.id ?? "guest"}`;
			await ensureHall();
			(window as any).__ww2OnGuestOpened = () => {
				delete (window as any).__ww2OnGuestOpened;
				leaveLandingForOnline();
				mountWaitingRoomBar({ roomId: room, isHost: false });
			};
			(game as any).send("server", "key", [(game as any).onlineKey, lib.version]);
			(game as any).send("server", "enter", room, nickname, hallAvatar());
			status.textContent = `正在加入房间 ${room}…`;
		} catch (e: any) {
			status.textContent = e?.message || "加入失败";
			setBusy(false);
		}
	};

	createBtn.onclick = async () => {
		if (busy) return;
		try {
			setBusy(true);
			status.textContent = "正在连接大厅并创建房间…";
			setHallErrorHandler();
			const nickname = hallNickname();
			const roomName = roomNameInput.value.trim() || `${nickname} 的房间`;
			(lib.config as any).connect_nickname = nickname;
			(game as any).onlineKey = `u${currentUser?.id ?? "guest"}`;
			await ensureHall();
			const room = generateRoomCode();
			(lib as any).configOL = {
				mode: selected.mode,
				number: selected.number,
				roomName,
				gameStarted: false,
				observe: false,
				teamSize: selected.mode === "axisallies" ? (selected.number >= 8 ? 4 : 3) : undefined,
				playerCount: selected.mode === "ww2identity" ? selected.number : undefined,
				cardPack: Array.isArray((lib.config as any).cardPack) ? (lib.config as any).cardPack : ["standard", "ww2"],
				characterPack: Array.isArray((lib.config as any).characterPack) ? (lib.config as any).characterPack : [],
				banned: [],
				bannedcards: [],
				bannedpile: {},
				addedpile: {},
				choose_timeout: "30",
				observeReady: false,
				version: lib.versionOL || lib.version,
			};
			(_status as any).connectMode = true;
			const origCreateRoom = (lib as any).message?.client?.createroom;
			if (typeof origCreateRoom === "function" && !origCreateRoom.__ww2LandingWrapped) {
				const wrapped = function (...args: any[]) {
					leaveLandingForOnline();
					return origCreateRoom.apply(this, args);
				};
				wrapped.__ww2LandingWrapped = true;
				(lib as any).message.client.createroom = wrapped;
			}
			(game as any).send("server", "key", [(game as any).onlineKey, lib.version]);
			(game as any).send("server", "create", room, nickname, hallAvatar(), (lib as any).configOL, selected.mode);
			status.textContent = `正在进入等待房 ${room}…`;
		} catch (e: any) {
			status.textContent = e?.message || "创建失败";
			setBusy(false);
		}
	};

	const loadRooms = async () => {
		roomsWrap.textContent = "";
		roomsWrap.appendChild(mk("div", "ww2-mp-room-empty", "正在加载房间列表…"));
		try {
			const data = await accountRequest("/api/hall/rooms");
			const rooms = Array.isArray(data?.rooms) ? data.rooms.filter((r: any) => !r.started) : [];
			roomsWrap.textContent = "";
			if (!rooms.length) {
				roomsWrap.appendChild(mk("div", "ww2-mp-room-empty", "暂无等待中的房间，你可以切换到「创建房间」发起对局。"));
				return;
			}
			for (const r of rooms) {
				const row = mk("div", "ww2-mp-room-row");
				row.dataset.roomKey = String(r.key || "");
				const info = mk("div", "ww2-mp-room-info");
				const roomTitle = String(r.name || `${r.owner || "房主"} 的房间`);
				info.appendChild(mk("span", "ww2-mp-room-name", roomTitle));
				info.appendChild(mk("span", "ww2-mp-room-tag", formatMultiplayerModeLabel(String(r.mode || ""), Number(r.number || 6))));
				info.appendChild(mk("span", "ww2-mp-room-meta", `房主：${r.owner || "未知用户"}`));
				info.appendChild(mk("span", "ww2-mp-room-meta", `人数：${r.players}/${r.number}`));
				info.appendChild(mk("span", "ww2-mp-room-meta", `房间码：${r.key}`));
				const btn = mk("button", "ww2-mp-join-btn", "加入") as HTMLButtonElement;
				btn.type = "button";
				btn.disabled = busy;
				btn.onclick = () => void joinRoomByCode(String(r.key || ""));
				row.append(info, btn);
				roomsWrap.appendChild(row);
			}
		} catch {
			roomsWrap.textContent = "";
			roomsWrap.appendChild(mk("div", "ww2-mp-room-empty", "暂时无法获取房间列表，请点击「刷新」重试。"));
		}
	};
	refreshBtn.onclick = () => void loadRooms();

	const tabCreate = mk("button", "ww2-archive-tab active", "创建房间") as HTMLButtonElement;
	tabCreate.type = "button";
	const tabJoin = mk("button", "ww2-archive-tab", "加入房间") as HTMLButtonElement;
	tabJoin.type = "button";

	const switchTab = (tab: "create" | "join") => {
		const isCreate = tab === "create";
		tabCreate.classList.toggle("active", isCreate);
		tabJoin.classList.toggle("active", !isCreate);
		createPanel.classList.toggle("ww2-mp-panel-hidden", !isCreate);
		joinPanel.classList.toggle("ww2-mp-panel-hidden", isCreate);
		if (!isCreate) void loadRooms();
	};
	tabCreate.onclick = () => switchTab("create");
	tabJoin.onclick = () => switchTab("join");
	tabsWrap.append(tabCreate, tabJoin);

	content.append(createPanel, joinPanel);
	body.append(content, status);
	box.append(head, divider, body);
	modal.appendChild(box);
	modal.onclick = e => { if (e.target === modal) modal.remove(); };
	document.body.appendChild(modal);

	const roomFromUrl = new URLSearchParams(location.search).get("room");
	if (roomFromUrl) switchTab("join");
}

function showMain(root: HTMLElement): void {
	const { box, panel, setBg } = buildMainShell(root);

	const btns = mk("div", "menu-btns");
	const makeBtn = (label: string, key: string, cls = "") => {
		const b = mk("button", cls, label);
		b.dataset.bg = key;
		bindPressHighlight(b);
		const list = LANDING_PHOTOS[key] || [];
		let i = 0;
		b.addEventListener("mouseenter", () => {
			if (!list.length) return;
			setBg(key, i);
			i = (i + 1) % list.length;
		});
		return b;
	};

	const axis = makeBtn("同盟国vs轴心国", "axis");
	axis.onclick = () => showSubMenu(root, [
		{ label: "6 人局", run: () => void startGame(AXIS_MODE, { teamSize: 3 }, "teamSize") },
		{ label: "8 人局", run: () => void startGame(AXIS_MODE, { teamSize: 4 }, "teamSize") },
		{ label: "测试模式", run: () => openTestPanel() },
		{ label: "返回", run: () => showMain(root) },
	]);

	const identity = makeBtn("身份局", "identity");
	identity.onclick = () => {
		const items: Array<{ label: string; run: () => void }> = [5, 6, 7, 8].map(n => ({
			label: `${n} 人`,
			run: () => void startGame(IDENTITY_MODE, { playerCount: n }, "playerCount"),
		}));
		items.push({ label: "测试模式", run: () => openIdentityTestPanel() });
		items.push({ label: "返回", run: () => showMain(root) });
		showSubMenu(root, items);
	};

	const multi = makeBtn("多人联机", "multi");
	multi.onclick = () => showMultiplayer(root);

	const archive = makeBtn("档案馆", "archive");
	archive.onclick = () => showArchive("chars");
	const help = makeBtn("帮助", "help");
	help.onclick = () => showHelp();
	const about = makeBtn("关于", "about");
	about.onclick = () => showAbout();

	btns.append(axis, identity, multi, archive, help, about);
	panel.appendChild(btns);
	box.appendChild(panel);
	root.appendChild(box);
}

function showAbout(): void {
	document.getElementById("ww2-landing-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-landing-modal";
	const box = mk("div", "box ww2-archive-box ww2-about-modal");

	const head = mk("div", "ww2-archive-head");
	const title = mk("div", "ww2-archive-head-title", "关于");
	const close = mk("button", "ww2-archive-close") as HTMLButtonElement;
	close.type = "button";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭关于");
	close.onclick = () => modal.remove();
	head.append(title, close);

	const divider = mk("div", "ww2-archive-divider");
	const body = mk("div", "ww2-archive-body");
	const content = mk("div", "ww2-about");
	const inner = mk("div", "ww2-about-inner");
	inner.appendChild(mk("p", "ww2-about-lead", "二战杀 · 内测版"));
	inner.appendChild(mk("p", "", "《二战杀》是一款以第二次世界大战为背景、基于《三国杀》规则进行二次创作的桌面游戏。本作与《三国杀》官方及其权利方无隶属关系。"));
	inner.appendChild(mk("p", "", "本作中由我们原创的角色设定、卡牌文案及相关内容，著作权（版权）归“毒瘤帮”与 Vansteve911 共同所有，© 2011–2026。"));
	inner.appendChild(mk("p", "", "《二战杀》在线版基于开源项目《无名杀》二次开发，遵循 GNU General Public License v3.0（GPLv3）开放源代码。项目目前以非商业方式运营，仅供学习、交流与好友娱乐；该非商业说明仅为项目运营声明，不构成对 GPLv3 许可条款的额外限制。"));
	const srcLine = mk("p", "", "开源代码仓库（GPLv3，不含版权图片与音频素材，支持 git clone 后一键本地启动）：");
	const srcLink = document.createElement("a");
	srcLink.href = "https://github.com/vansteve911/ww2-kill-card-game";
	srcLink.target = "_blank";
	srcLink.rel = "noopener noreferrer";
	srcLink.textContent = "https://github.com/vansteve911/ww2-kill-card-game";
	srcLink.style.cssText = "color:#f3cb74; text-decoration:underline; font-weight:700;";
	srcLine.appendChild(srcLink);
	inner.appendChild(srcLine);
	inner.appendChild(mk("p", "", "本游戏涉及纳粹主义、日本军国主义、法西斯主义相关的音乐、台词及历史符号，均出于还原历史的目的，不代表开发者对其意识形态的认同、支持或宣传。"));
	inner.appendChild(mk("p", "", "我们坚决反对上述意识形态及其所宣扬的侵略战争、种族仇恨与极端主义，铭记历史，珍视和平。"));
	inner.appendChild(mk("p", "", "作者联系方式：vansteve911@gmail.com"));
	content.appendChild(inner);
	body.appendChild(content);
	box.append(head, divider, body);
	modal.appendChild(box);
	modal.onclick = e => {
		if (e.target === modal) modal.remove();
	};
	document.body.appendChild(modal);
}

export function showWw2Help(): void {
	installStyle();
	showHelp();
}

function showHelp(): void {
	document.getElementById("ww2-landing-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-landing-modal";
	const box = mk("div", "box ww2-archive-box ww2-help-modal");

	const head = mk("div", "ww2-archive-head");
	const tabsWrap = mk("div", "ww2-archive-tabs");
	const close = mk("button", "ww2-archive-close") as HTMLButtonElement;
	close.type = "button";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭帮助");
	close.onclick = () => modal.remove();
	head.append(tabsWrap, close);

	const divider = mk("div", "ww2-archive-divider");
	const body = mk("div", "ww2-archive-body");
	const content = mk("div", "ww2-help-content");
	const inner = mk("div", "ww2-help-inner");
	content.appendChild(inner);
	body.appendChild(content);
	box.append(head, divider, body);
	modal.appendChild(box);
	modal.onclick = e => { if (e.target === modal) modal.remove(); };

	const sections: Array<{ id: string; label: string; html: string }> = [
		{
			id: "basics",
			label: "卡牌与技能",
			html: `
				<h3>先认识这类桌游</h3>
				<p>如果你没玩过《三国杀》，可以先把它理解成“每人操控一名历史人物，用手牌和技能互相较量的回合制桌游”。</p>
				<h3>角色与体力</h3>
				<p>每名角色都有体力上限和体力值。体力降到 0 时进入濒死，若无人用【救】救回，角色死亡。角色牌上的文字是技能，技能分为锁定技、限定技、主公技、触发技和主动技；锁定技会一直生效，限定技通常一局只能发动一次。</p>
				<h3>回合与区域</h3>
				<p>一个回合通常依次经过判定、摸牌、出牌、弃牌阶段。手牌是你的资源；装备区的武器、防具、坐骑会改变攻击范围或防御；判定区的牌会在判定阶段结算。</p>
				<h3>卡牌分类</h3>
				<ul>
					<li><b>基本牌</b>：杀、闪、救、装甲集群。杀用于攻击，闪用于响应杀，救用于回复或救人，装甲集群可强化下一张杀或抵消部分伤害。</li>
					<li><b>锦囊牌</b>：一次性效果，例如战场补给摸牌、焦土攻势拆牌、会战决斗、游击战/炮火覆盖群体攻击。带有“延时”的锦囊会先放进判定区，之后才结算。</li>
					<li><b>装备牌</b>：武器、防具、坐骑。装备后持续生效，例如火箭炮允许连续出杀，齐格菲防线提供判红当闪的防御。</li>
				</ul>
				<h3>二战杀与三国杀</h3>
				<p>二战杀是基于《三国杀》规则二次开发的二战主题桌游：保留体力、手牌、装备、距离、判定、杀/闪/救、身份局等核心框架；把武将、卡牌、势力和台词换成了二战人物与战役，并加入装甲集群、破译、闪电战等自定义牌。</p>
				<p>主要差异：没有火杀/雷杀等属性杀；没有铁索连环和原版闪电；主模式不是自由混战，而是“同盟国vs轴心国”的 3v3/4v4 阵营对抗；身份局则与三国杀身份局基本一致。</p>
			`,
		},
		{
			id: "axis",
			label: "同盟国vs轴心国",
			html: `
				<h3>阵营与人数</h3>
				<p>6 人局为 3v3，8 人局为 4v4。轴心国为德国、意大利、日本；同盟国为美国、英国、苏联、中国、法国。每方各有一名主帅，其余为前锋。</p>
				<h3>开局</h3>
				<p>双方主帅各抽一张牌比点数，点数大的一方先行动。主帅体力上限和体力各 +1，并可使用自己的主公技；主公技只对同国角色生效，不会因为同阵营而放宽。</p>
				<h3>行动顺序</h3>
				<p>两阵营轮流行动，每次只由一名武将执行完整回合。轮到某阵营时，由该方主帅指定一名尚未行动的存活武将（可以指定自己）。行动结束后该武将标记为“已行动”，不能再行动；当本方所有存活武将都已行动，标记自动清除，开始新的一轮。</p>
				<p>因此同一名武将不能连续行动，但减员后仍按剩余存活人数继续循环；主帅即使前锋全部阵亡，也可以每轮行动一次。</p>
				<h3>距离与胜负</h3>
				<p>座位围成环形，距离按三国杀的环形距离计算；死亡角色移出后，左右存活角色变为相邻。装备和坐骑的距离修正照常生效。</p>
				<p>杀死对方主帅立即获胜。击杀前锋的个人摸两张牌。群体锦囊的结算顺序由使用者自行指定，不再强制逆时针。</p>
			`,
		},
		{
			id: "identity",
			label: "身份局",
			html: `
				<h3>身份与人数</h3>
				<p>身份局支持 5~8 人，身份为主公、忠臣、反贼、内奸：</p>
				<ul>
					<li>5 人：1 主公、1 忠臣、2 反贼、1 内奸；</li>
					<li>6 人：1 主公、1 忠臣、3 反贼、1 内奸；</li>
					<li>7 人：1 主公、2 忠臣、3 反贼、1 内奸；</li>
					<li>8 人：1 主公、2 忠臣、4 反贼、1 内奸。</li>
				</ul>
				<p>主公体力上限和体力各 +1，并且身份公开；其他角色身份隐藏。角色死亡后会公开身份。右上角「身份标记」可以手动记录你推测的其他角色身份，只影响你自己的显示。</p>
				<h3>身份目标</h3>
				<ul>
					<li><b>主公</b>：消灭所有反贼和内奸。</li>
					<li><b>忠臣</b>：保护主公，帮助主公消灭反贼和内奸。</li>
					<li><b>反贼</b>：杀死主公。</li>
					<li><b>内奸</b>：先帮助主公清除反贼，最后成为唯一存活者。</li>
				</ul>
				<h3>奖惩与胜负</h3>
				<p>击杀反贼者摸三张牌；击杀忠臣或内奸者弃置所有手牌和装备。主公死亡时，若场上只剩内奸，则内奸获胜；否则反贼获胜。反贼和内奸全部死亡后，主公与忠臣获胜。</p>
				<p>身份局沿用三国杀的基本牌、锦囊、装备、距离、濒死和回合流程，只是人物、卡牌与台词换成了二战主题。</p>
			`,
		},
	];

	const buttons: Array<{ id: string; el: HTMLButtonElement }> = [];
	const render = (id: string) => {
		for (const item of buttons) item.el.classList.toggle("active", item.id === id);
		const section = sections.find(item => item.id === id) || sections[0];
		inner.innerHTML = section.html;
		content.scrollTop = 0;
	};
	for (const section of sections) {
		const button = mk("button", "ww2-archive-tab", section.label) as HTMLButtonElement;
		button.type = "button";
		button.onclick = () => render(section.id);
		tabsWrap.appendChild(button);
		buttons.push({ id: section.id, el: button });
	}
	render("basics");
	document.body.appendChild(modal);
}

const INTRO_COUNTRIES = [
	{ id: "china", name: "中国" },
	{ id: "usa", name: "美国" },
	{ id: "ussr", name: "苏联" },
	{ id: "uk", name: "英国" },
	{ id: "france", name: "法国" },
	{ id: "germany", name: "德国" },
	{ id: "italy", name: "意大利" },
	{ id: "japan", name: "日本" },
	{ id: "neutral", name: "第三势力" },
];

/** 角色介绍排序：主公技角色优先，然后按策划整理的历史重要程度。 */
const INTRO_PRIORITY: Record<string, string[]> = {
	china: ["ww2_jiangjieshi", "ww2_mao", "ww2_pengdehuai", "ww2_daianlan", "ww2_sunliren"],
	usa: ["ww2_roosevelt", "ww2_eisenhower", "ww2_macarthur", "ww2_nimitz", "ww2_patton"],
	ussr: ["ww2_stalin", "ww2_zhukov", "ww2_vasilevsky", "ww2_konev", "ww2_rokossovsky"],
	uk: ["ww2_churchill", "ww2_montgomery"],
	france: ["ww2_degaulle"],
	germany: ["ww2_hitler", "ww2_manstein", "ww2_guderian", "ww2_rommel", "ww2_model", "ww2_kesselring", "ww2_donitz", "ww2_goring", "ww2_himmler"],
	italy: ["ww2_mussolini", "ww2_badoglio"],
	japan: ["ww2_hirohito", "ww2_tojo", "ww2_yamamoto", "ww2_nagumo", "ww2_okamura", "ww2_yamashita"],
	neutral: ["ww2_wangjingwei", "ww2_chamberlain", "ww2_franco"],
};

function hasZhuSkill(data: any): boolean {
	return (data?.skills || []).some((skill: string) => !!(lib.skill as any)?.[skill]?.zhuSkill);
}

function introSort(idA: string, dataA: any, idB: string, dataB: any, group: string): number {
	const zhuA = hasZhuSkill(dataA) ? 1 : 0;
	const zhuB = hasZhuSkill(dataB) ? 1 : 0;
	if (zhuA !== zhuB) return zhuB - zhuA;
	const order = INTRO_PRIORITY[group] || [];
	const indexA = order.indexOf(idA);
	const indexB = order.indexOf(idB);
	if (indexA !== indexB) return (indexA < 0 ? 999 : indexA) - (indexB < 0 ? 999 : indexB);
	return String(get.translation(idA) || idA).localeCompare(String(get.translation(idB) || idB), "zh");
}

function introAsset(path: string): string {
	return `${(lib as any).assetURL || ""}${path}`;
}

type ArchiveTab = "chars" | "cards" | "achievements";

function createArchiveLoadingOverlay(defaultText = "档案加载中…") {
	const el = mk("div", "ww2-archive-loading hidden");
	const spinner = mk("div", "ww2-archive-spinner");
	const text = mk("div", "ww2-archive-loading-text", defaultText);
	el.append(spinner, text);
	return {
		el,
		show(label?: string) {
			text.textContent = label || defaultText;
			el.classList.remove("hidden");
		},
		setText(label: string) {
			text.textContent = label;
		},
		hide() {
			el.classList.add("hidden");
		},
	};
}

function waitForImages(
	imgs: HTMLImageElement[],
	onProgress?: (done: number, total: number) => void,
	timeoutMs = 15000,
): Promise<void> {
	const targets = imgs.filter(img => Boolean(img.getAttribute("src") || img.src));
	const total = targets.length;
	if (!total) return Promise.resolve();
	let done = 0;
	const pending: HTMLImageElement[] = [];
	for (const img of targets) {
		if (img.complete) done += 1;
		else pending.push(img);
	}
	if (!pending.length) {
		onProgress?.(total, total);
		return Promise.resolve();
	}
	onProgress?.(done, total);
	return new Promise<void>(resolve => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(finish, timeoutMs);
		const onOne = () => {
			if (settled) return;
			done += 1;
			onProgress?.(done, total);
			if (done >= total) finish();
		};
		for (const img of pending) {
			img.addEventListener("load", onOne, { once: true });
			img.addEventListener("error", onOne, { once: true });
		}
	});
}

function buildArchiveCharsPanel(): { el: HTMLElement; syncArrows: () => void; cleanup: () => void } {
	const wrap = mk("div", "ww2-archive-chars");
	const countryStage = mk("div", "ww2-intro-countries-stage");
	const countryRow = mk("div", "ww2-intro-countries");
	const countryLeftArrow = mk("button", "ww2-intro-arrow left ww2-country-arrow hidden") as HTMLButtonElement;
	countryLeftArrow.type = "button";
	countryLeftArrow.title = "向左滚动国家";
	countryLeftArrow.setAttribute("aria-label", "向左滚动国家");
	const countryRightArrow = mk("button", "ww2-intro-arrow right ww2-country-arrow hidden") as HTMLButtonElement;
	countryRightArrow.type = "button";
	countryRightArrow.title = "向右滚动国家";
	countryRightArrow.setAttribute("aria-label", "向右滚动国家");
	const divider = mk("div", "ww2-intro-divider");
	const stage = mk("div", "ww2-intro-stage");
	const grid = mk("div", "ww2-intro-grid");
	const loadingOverlay = createArchiveLoadingOverlay("正在加载角色档案…");

	const leftArrow = mk("button", "ww2-intro-arrow left hidden") as HTMLButtonElement;
	leftArrow.type = "button";
	leftArrow.title = "向左滚动";
	leftArrow.setAttribute("aria-label", "向左滚动");
	const rightArrow = mk("button", "ww2-intro-arrow right hidden") as HTMLButtonElement;
	rightArrow.type = "button";
	rightArrow.title = "向右滚动";
	rightArrow.setAttribute("aria-label", "向右滚动");

	const syncCountryArrows = () => {
		const maxScroll = Math.max(0, countryRow.scrollWidth - countryRow.clientWidth);
		countryLeftArrow.classList.toggle("hidden", countryRow.scrollLeft <= 2);
		countryRightArrow.classList.toggle("hidden", maxScroll <= 2 || countryRow.scrollLeft >= maxScroll - 2);
	};

	const syncArrows = () => {
		syncCountryArrows();
		const maxScroll = Math.max(0, grid.scrollWidth - grid.clientWidth);
		leftArrow.classList.toggle("hidden", grid.scrollLeft <= 2);
		rightArrow.classList.toggle("hidden", maxScroll <= 2 || grid.scrollLeft >= maxScroll - 2);
	};

	const scrollCountriesByStep = (dir: number) => {
		const step = Math.max(180, Math.round(countryRow.clientWidth * 0.6));
		countryRow.scrollBy({ left: dir * step, behavior: "smooth" });
	};
	countryLeftArrow.onclick = () => scrollCountriesByStep(-1);
	countryRightArrow.onclick = () => scrollCountriesByStep(1);
	countryRow.addEventListener("scroll", syncCountryArrows, { passive: true });
	countryRow.addEventListener("wheel", event => {
		if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && countryRow.scrollWidth > countryRow.clientWidth) {
			event.preventDefault();
			countryRow.scrollLeft += event.deltaY;
			syncCountryArrows();
		}
	}, { passive: false });

	const scrollByStep = (dir: number) => {
		const step = Math.max(260, Math.round(grid.clientWidth * 0.65));
		grid.scrollBy({ left: dir * step, behavior: "smooth" });
	};
	leftArrow.onclick = () => scrollByStep(-1);
	rightArrow.onclick = () => scrollByStep(1);

	grid.addEventListener("scroll", syncArrows, { passive: true });
	grid.addEventListener("wheel", event => {
		if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && grid.scrollWidth > grid.clientWidth) {
			event.preventDefault();
			grid.scrollLeft += event.deltaY;
			syncArrows();
		}
	}, { passive: false });

	const onResize = () => syncArrows();
	window.addEventListener("resize", onResize);

	countryStage.append(countryLeftArrow, countryRow, countryRightArrow);
	stage.append(leftArrow, grid, rightArrow, loadingOverlay.el);
	wrap.append(countryStage, divider, stage);

	let selected = "china";
	let renderSeq = 0;
	const buttons: Array<{ id: string; el: HTMLElement }> = [];
	const render = () => {
		const seq = ++renderSeq;
		for (const item of buttons) item.el.classList.toggle("active", item.id === selected);
		grid.textContent = "";
		grid.scrollLeft = 0;
		const list = Object.entries((characters as any).character as Record<string, any>)
			.filter(([, data]) => String(data.group || "") === selected)
			.sort(([idA, dataA], [idB, dataB]) => introSort(idA, dataA, idB, dataB, selected));
		if (!list.length) {
			loadingOverlay.hide();
			grid.appendChild(mk("div", "ww2-intro-empty", "该国家暂无角色"));
			syncArrows();
			return;
		}
		for (const [id] of list) {
			const card = makeIntroCard(id);
			if (card) grid.appendChild(card);
		}
		const imgs = Array.from(grid.querySelectorAll("img")) as HTMLImageElement[];
		const hasPending = imgs.some(img => !img.complete);
		if (hasPending) {
			loadingOverlay.show("正在加载角色档案…");
			void waitForImages(imgs, (done, total) => {
				if (seq !== renderSeq) return;
				loadingOverlay.setText(`正在加载角色档案（${done}/${total}）…`);
			}).then(() => {
				if (seq !== renderSeq) return;
				loadingOverlay.hide();
				syncArrows();
			});
		} else {
			loadingOverlay.hide();
		}
		requestAnimationFrame(() => {
			syncArrows();
			setTimeout(syncArrows, 120);
		});
	};
	for (const country of INTRO_COUNTRIES) {
		const btn = mk("button", "ww2-intro-country") as HTMLButtonElement;
		btn.type = "button";
		btn.title = country.name;
		btn.setAttribute("aria-label", country.name);
		const img = mk("img") as HTMLImageElement;
		img.alt = country.name;
		img.src = introAsset(`extension/ww2kill/image/character-logo/${country.id}.png`);
		btn.appendChild(img);
		btn.onclick = () => {
			selected = country.id;
			btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
			render();
		};
		countryRow.appendChild(btn);
		buttons.push({ id: country.id, el: btn });
	}
	countryRow.scrollLeft = 0;
	render();
	return {
		el: wrap,
		syncArrows,
		cleanup: () => window.removeEventListener("resize", onResize),
	};
}

function buildArchiveCardsPanel(): { el: HTMLElement; onActivate: () => void } {
	const wrap = mk("div", "ww2-card-gallery-wrap");
	const scroller = mk("div", "ww2-card-gallery-scroll");
	const gallery = mk("div", "ww2-card-gallery");
	const loadingOverlay = createArchiveLoadingOverlay("正在加载卡牌档案…");
	scroller.appendChild(gallery);
	wrap.append(scroller, loadingOverlay.el);

	let built = false;
	let eagerImgs: HTMLImageElement[] = [];
	let loadSeq = 0;

	const ensureBuilt = () => {
		if (built) return;
		built = true;
		// 档案馆分类顺序：基本牌 → 锦囊牌（普通/延时）→ 武器牌 → 防具牌 → 载具。
		// 载具内部保持“虎式优先”，其余按名称。
		const categoryOf = (card: any): number => {
			const type = String(card?.type || "");
			if (type === "basic") return 0;
			if (type === "trick" || type === "delay") return 1;
			if (type === "equip") {
				const subtype = String(card?.subtype || "");
				if (subtype === "equip1") return 2;
				if (subtype === "equip2") return 3;
				if (subtype === "equip3" || subtype === "equip4") return 4;
			}
			return 9;
		};
		const CARD_IMG_ALIAS: Record<string, string> = {
			hualiu: "huailiu",
			zhuahuang: "zhuahuangfeidian",
			zixin: "zixing",
		};
		const cardMeta = (id: string): any =>
			(lib.card as any)?.[id] || (lib.card as any)?.[CARD_IMG_ALIAS[id]] || {};
		const ids = Object.keys(rename as Record<string, any>)
			.filter(id => !id.endsWith("_skill") && !/^tengjia[123]$/.test(id))
			.sort((a, b) => {
				const ca = cardMeta(a);
				const cb = cardMeta(b);
				const ga = categoryOf(ca);
				const gb = categoryOf(cb);
				if (ga !== gb) return ga - gb;
				if (ga === 1) {
					const ta = String(ca.type || "") === "delay" ? 1 : 0;
					const tb = String(cb.type || "") === "delay" ? 1 : 0;
					if (ta !== tb) return ta - tb;
				}
				if (ga === 4 && (a === "dawan" || b === "dawan")) return a === "dawan" ? -1 : 1;
				return String(rename[a]?.name || a).localeCompare(String(rename[b]?.name || b), "zh");
			});
		const EAGER_COUNT = 15;
		ids.forEach((id, idx) => {
			const tile = mk("div", "ww2-card-tile");
			tile.dataset.cardId = id;
			const img = mk("img") as HTMLImageElement;
			const label = get.translation(id) || (rename as any)[id]?.name || id;
			img.alt = label;
			img.loading = idx < EAGER_COUNT ? "eager" : "lazy";
			const imgId = CARD_IMG_ALIAS[id] || id;
			img.src = introAsset(`extension/ww2kill/image/card/ww2_${imgId}.jpg`);
			img.onerror = () => {
				img.style.display = "none";
				tile.classList.add("is-text-only");
			};
			if (idx < EAGER_COUNT) eagerImgs.push(img);
			const name = mk("div", "ww2-card-tile-name", label);
			tile.onclick = event => {
				event?.preventDefault();
				event?.stopPropagation();
				if (showCardDetail(id, () => showCardArchive(id))) return;
				showCardArchive(id);
			};
			tile.append(img, name);
			gallery.appendChild(tile);
		});
	};

	const onActivate = () => {
		ensureBuilt();
		const seq = ++loadSeq;
		const hasPending = eagerImgs.some(img => !img.complete);
		if (hasPending) {
			loadingOverlay.show("正在加载卡牌档案…");
			void waitForImages(eagerImgs, (done, total) => {
				if (seq !== loadSeq) return;
				loadingOverlay.setText(`正在加载卡牌档案（${done}/${total}）…`);
			}).then(() => {
				if (seq !== loadSeq) return;
				loadingOverlay.hide();
			});
		} else {
			loadingOverlay.hide();
		}
	};

	return { el: wrap, onActivate };
}

function buildArchiveAchievementsPanel(): HTMLElement {
	const wrap = mk("div", "ww2-archive-placeholder");
	wrap.appendChild(mk("div", "", "成就系统敬请期待"));
	return wrap;
}

/** 档案馆：融合角色介绍、卡牌介绍与成就占位。 */
function showArchive(initialTab: ArchiveTab = "chars"): void {
	document.getElementById("ww2-landing-modal")?.remove();
	const modal = mk("div");
	modal.id = "ww2-landing-modal";
	const box = mk("div", "box ww2-archive-box");

	const head = mk("div", "ww2-archive-head");
	const tabsWrap = mk("div", "ww2-archive-tabs");
	const close = mk("button", "ww2-archive-close") as HTMLButtonElement;
	close.type = "button";
	close.title = "关闭";
	close.setAttribute("aria-label", "关闭档案馆");

	const divider = mk("div", "ww2-archive-divider");
	const body = mk("div", "ww2-archive-body");

	const charsPanel = buildArchiveCharsPanel();
	const cardsPanel = buildArchiveCardsPanel();
	const achievementsPanel = buildArchiveAchievementsPanel();

	const closeModal = () => {
		charsPanel.cleanup();
		modal.remove();
	};
	close.onclick = closeModal;
	modal.onclick = e => { if (e.target === modal) closeModal(); };

	const tabDefs: Array<{ id: ArchiveTab; label: string }> = [
		{ id: "chars", label: "角色介绍" },
		{ id: "cards", label: "卡牌介绍" },
		{ id: "achievements", label: "成就" },
	];
	const tabButtons: Array<{ id: ArchiveTab; el: HTMLButtonElement }> = [];
	const switchTab = (id: ArchiveTab) => {
		for (const item of tabButtons) item.el.classList.toggle("active", item.id === id);
		charsPanel.el.classList.toggle("ww2-archive-panel-hidden", id !== "chars");
		cardsPanel.el.classList.toggle("ww2-archive-panel-hidden", id !== "cards");
		achievementsPanel.classList.toggle("ww2-archive-panel-hidden", id !== "achievements");
		if (id === "chars") requestAnimationFrame(() => charsPanel.syncArrows());
		else if (id === "cards") cardsPanel.onActivate();
	};
	for (const def of tabDefs) {
		const btn = mk("button", "ww2-archive-tab", def.label) as HTMLButtonElement;
		btn.type = "button";
		btn.onclick = () => switchTab(def.id);
		tabsWrap.appendChild(btn);
		tabButtons.push({ id: def.id, el: btn });
	}

	head.append(tabsWrap, close);
	body.append(charsPanel.el, cardsPanel.el, achievementsPanel);
	box.append(head, divider, body);
	modal.appendChild(box);
	document.body.appendChild(modal);
	switchTab(initialTab);
}

/** 没有详情图时的文字档案回退。 */
function showCardArchive(id: string): void {
	document.getElementById("ww2-card-archive")?.remove();
	const card = (lib.card as any)?.[id] || {};
	const name = get.translation(id) || id;
	let desc = get.translation(id + "_info");
	if (!desc || desc === id + "_info") desc = (lib.translate as any)?.[id + "_info"];
	if (!desc || desc === id + "_info") desc = (lib.translate as any)?.[id + "_skill_info"];
	if (!desc || desc === id + "_skill_info") desc = (card as any).info || (rename as any)[id]?.info || "暂无说明";
	const type = card.type === "basic" ? "基本牌" : card.type === "delay" ? "延时锦囊" : card.type === "equip" ? "装备牌" : "锦囊牌";
	const modal = mk("div");
	modal.id = "ww2-card-archive";
	modal.style.cssText = "position:fixed;inset:0;z-index:100010;background:rgba(0,0,0,.68);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";
	const panel = mk("div");
	panel.style.cssText = "position:relative;width:min(650px,92vw);max-height:78vh;overflow-y:auto;box-sizing:border-box;background:#231f1a;color:#eee;border:1px solid #8d7448;border-radius:8px;padding:16px 20px;text-align:left;";
	const h = mk("h3", "", `【${name}】`);
	h.style.cssText = "margin:0 0 8px;color:#e8d296;font-size:18px;font-family:'Songti SC','STSong','SimSun','WW2Songti',serif;";
	const kind = mk("div", "", type);
	kind.style.cssText = "display:inline-block;margin-bottom:12px;padding:2px 10px;border-radius:3px;background:#564468;color:#f0e7d5;font-size:12px;";
	const body = mk("div", "", desc);
	body.style.cssText = "color:#ddd;font-size:14px;line-height:1.75;white-space:pre-wrap;font-family:'Songti SC','STSong','SimSun','WW2Songti',serif;";
	panel.append(h, kind, body);
	const close = mk("button", "", "关闭");
	close.style.cssText = "margin-top:14px;padding:5px 16px;background:#3a3329;color:#eee;border:1px solid #8d7448;border-radius:4px;cursor:pointer;";
	close.onclick = () => modal.remove();
	panel.appendChild(close);
	modal.appendChild(panel);
	modal.onclick = e => { if (e.target === modal) modal.remove(); };
	document.body.appendChild(modal);
}

function createLanding(): void {
	if (document.getElementById("ww2-landing")) return;
	try {
		document.querySelectorAll("audio").forEach((a: any) => {
			if (a.dataset && a.dataset.ww2bgm) return;
			try { a.pause(); a.currentTime = 0; } catch (e) {}
		});
	} catch (e) {}
	installStyle();
	const root = mk("div");
	root.id = "ww2-landing";
	document.body.classList.add("ww2-landing");
	document.body.appendChild(root);
	void runFirstScreenLoading();
	const token = new URLSearchParams(location.search).get("reset_token");
	if (token) {
		showResetPassword(root, token);
		return;
	}
	accountRequest("/api/me")
		.then(data => { currentUser = data.user; showMain(root); })
		.catch((e: any) => {
			currentUser = null;
			showAuth(root);
			if (e && e.status !== 401) {
				const hint = mk("div", "hint", "账号服务不可用：" + e.message);
				hint.style.color = "#ff9b8f";
				root.querySelector(".landing-box")?.appendChild(hint);
			}
		});
}

export function returnToMainMenuFromGameOver(): void {
	if (typeof window === "undefined" || (window as any).__ww2OverExiting) return;
	(window as any).__ww2OverExiting = true;
	const isGuest = Boolean((game as any).online);
	const isMultiplayer = Boolean((game as any).ws || (game as any).onlineroom || isGuest);
	try {
		localStorage.removeItem(lib.configprefix + "directstart");
		localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
		localStorage.removeItem(LANDING_KEY());
	} catch {}
	try {
		(game as any).saveConfig?.("tmp_owner_roomId");
		(game as any).saveConfig?.("reconnect_info");
	} catch {}
	if (isMultiplayer) {
		try {
			if ((game as any).ws) (game as any).ws._nocallback = true;
			if (!isGuest) (game as any).send?.("server", "closeRoom");
		} catch {}
		try {
			(game as any).ws?.close?.();
		} catch {}
	}
	const cleanUrl = `${location.origin}${location.pathname}`;
	prepareCleanNavigation();
	if (location.href !== cleanUrl) {
		location.href = cleanUrl;
	} else {
		location.reload();
	}
}

export function setupGameOverConfirmControl(): void {
	if (typeof document === "undefined") return;
	const u = ui as any;
	try {
		if ((game as any).online && (game as any).ws) {
			(game as any).ws._nocallback = true;
		}
	} catch {}
	for (const key of ["tempnowuxie", "revive", "swap", "restart", "continue_game"]) {
		try {
			if (u[key]) {
				u[key].close?.();
				delete u[key];
			}
		} catch {}
	}
	if (u.exit) {
		try { u.exit.style.display = "none"; } catch {}
	}
	if (Array.isArray(u.controls)) {
		for (const ctrl of u.controls.slice()) {
			if (!ctrl || ctrl === u.ww2OverConfirm || ctrl === u.exit) continue;
			try { ctrl.close?.(); } catch {}
		}
	}
	if (u.ww2OverConfirm && u.ww2OverConfirm.isConnected) return;
	try {
		u.control?.show?.();
		u.ww2OverConfirm = ui.create.control("确认", () => {
			returnToMainMenuFromGameOver();
		});
	} catch {}
}

/** 回到原生菜单时，重新显示二战杀入口；对局结束时保留结算统计界面，直到用户点击“确认”。 */
export function installWw2LandingGuard(): void {
	if (typeof window === "undefined" || (window as any).__ww2LandingGuard) return;
	(window as any).__ww2LandingGuard = setInterval(() => {
		try {
			if (isLoadingScreenActive()) return;
			if ((_status as any).over) {
				setupGameOverConfirmControl();
				return;
			}
			const isMultiplayer = Boolean((game as any).ws || (game as any).onlineroom || (game as any).online);
			if (isMultiplayer) return;
			// 刚触发单机开局的重载保护期内（players 尚未建完前）不要把入口重新盖回来。
			if (Date.now() < Number((window as any).__ww2LaunchingUntil || 0)) return;
			const inGame = (game.players?.length ?? 0) > 0;
			const nativeMenu = document.querySelector(".main.menu");
			// 原生菜单重新出现（测试模式退出等）时，即使 players 还没清空，也盖回入口。
			if (inGame && !nativeMenu) return;
			if (document.getElementById("ww2-landing")) return;
			try {
				localStorage.removeItem(lib.configprefix + "directstart");
				localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
				localStorage.removeItem(LANDING_KEY());
			} catch (e) {}
			createLanding();
		} catch (e) {}
	}, 800);
}

export function installWw2Landing(): void {
	// 关闭无名杀默认的 beforeunload 离开确认弹窗，避免安卓 QQ 浏览器等在开局重载时弹出“是否从该页面导航至它处”。
	try {
		(lib.config as any).confirm_exit = false;
		window.onbeforeunload = null;
	} catch {}
	if (typeof document === "undefined" || document.getElementById("ww2-landing")) return;
	installWw2LandingGuard();
	const direct = localStorage.getItem(lib.configprefix + "directstart");
	const allowDirect = localStorage.getItem(lib.configprefix + "ww2kill_allow_directstart") === "1";
	const landingLaunch = localStorage.getItem(LANDING_KEY()) === "1";
	// 仅显式测试 URL 才允许绕过登录；不能再让持久化的测试模式配置绕过账户。
	const testMode = new URLSearchParams(location.search).has("ww2test");
	if (direct === "true" || direct === "1" || allowDirect || landingLaunch) {
		// 测试模式允许直接进入；正常模式必须确认登录，避免绕过账户入口。
		if (testMode) {
			dismissBootLoadingImmediately();
			localStorage.removeItem(lib.configprefix + "directstart");
			localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
			localStorage.removeItem(LANDING_KEY());
			return;
		}
		void runInGameLoading();
		accountRequest("/api/me")
			.then(data => {
				currentUser = data.user;
				localStorage.removeItem(lib.configprefix + "directstart");
				localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
				localStorage.removeItem(LANDING_KEY());
			})
			.catch(() => {
				(window as any).__ww2LaunchingUntil = 0;
				localStorage.removeItem(lib.configprefix + "directstart");
				localStorage.removeItem(lib.configprefix + "ww2kill_allow_directstart");
				localStorage.removeItem(LANDING_KEY());
				createLanding();
			});
		return;
	}
	createLanding();
}
