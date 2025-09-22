import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

// Define our MCP agent with tools
export class TimeMCP extends McpAgent {
	server = new McpServer({
		name: "time-mcp",
		version: "1.0.0",
	});

	async init() {
		this.server.tool(
			"time.now",
			"指定タイムゾーンの現在時刻を返す",
			{
				tz: z.string().describe("IANA タイムゾーン。例 Asia/Tokyo").optional(),
				format: z.enum(["iso", "unix", "local"]).default("iso")
			},
			async ({ tz = "UTC", format }) => {
				const now = new Date();

				const toLocal = (d: Date, zone: string) => {
					// ローカル表記 YYYY-MM-DD HH:mm:ss を生成
					const parts = new Intl.DateTimeFormat("sv-SE", {
						timeZone: zone,
						year: "numeric", month: "2-digit", day: "2-digit",
						hour: "2-digit", minute: "2-digit", second: "2-digit",
						hourCycle: "h23"
					}).formatToParts(d);

					const get = (t: Intl.DateTimeFormatPartTypes) =>
						parts.find(p => p.type === t)?.value ?? "";
					return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
				};

				let payload: unknown;

				if (format === "unix") {
					payload = { epochSec: Math.floor(now.getTime() / 1000), tz };
				} else if (format === "local") {
					payload = { local: toLocal(now, tz), tz };
				} else {
					payload = { isoUtc: now.toISOString(), tz };
				}

				return {
					content: [{ type: "text", text: JSON.stringify(payload) }]
				};
			}
		);
	}
}

export default {
	fetch(request: Request, env: Env, ctx: ExecutionContext) {
		const url = new URL(request.url);

		if (url.pathname === "/sse" || url.pathname === "/sse/message") {
			return TimeMCP.serveSSE("/sse").fetch(request, env, ctx);
		}

		if (url.pathname === "/mcp") {
			return TimeMCP.serve("/mcp").fetch(request, env, ctx);
		}

		return new Response("Not found", { status: 404 });
	},
};
