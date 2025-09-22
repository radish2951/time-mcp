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
			"time_now",
			"指定タイムゾーンの現在時刻をISO形式で返す",
			{
				tz: z.string().describe("IANA タイムゾーン。例 Asia/Tokyo").optional()
			},
			async ({ tz = "Asia/Tokyo" }) => {
				const now = new Date();

				// 指定タイムゾーンの時刻をISO形式で取得
				const formatter = new Intl.DateTimeFormat("sv-SE", {
					timeZone: tz,
					year: "numeric", month: "2-digit", day: "2-digit",
					hour: "2-digit", minute: "2-digit", second: "2-digit",
					fractionalSecondDigits: 3,
					hourCycle: "h23"
				});

				const parts = formatter.formatToParts(now);
				const get = (type: Intl.DateTimeFormatPartTypes) =>
					parts.find(p => p.type === type)?.value ?? "";

				const isoString = `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}.${get("fractionalSecond")}`;

				const payload = { iso: isoString, tz };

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
