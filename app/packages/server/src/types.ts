import type { IncomingMessage, Server as HttpServer } from "node:http";

export interface ServerOptions {
	port?: number;
	/** 复用已有的 HTTP 服务（与 Fastify/静态资源同端口）。 */
	server?: HttpServer;
	/** WebSocket 路径；默认 "/"（ws 默认行为）。 */
	path?: string;
	/** 连接握手鉴权；返回 false/抛错则拒绝连接。 */
	authenticate?: (req: IncomingMessage) => boolean | Promise<boolean>;
}

export interface HallRoomSummary {
	key: string;
	name: string;
	mode: string;
	number: number;
	players: number;
	owner: string;
	started: boolean;
}

export interface ServerInstance {
	start(): Promise<void>;
	stop(): Promise<void>;
	listRooms(): HallRoomSummary[];
}
