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
			"Get current time in ISO format for specified timezone",
			{
				tz: z.string().describe("IANA timezone (e.g. Asia/Tokyo)").default("Asia/Tokyo")
			},
			async ({ tz }) => {
				const now = new Date();

				// Get time in ISO format for specified timezone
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
				const dayOfWeek = now.toLocaleDateString("en-US", { timeZone: tz, weekday: "short" });

				const payload = { iso: isoString, tz, dayOfWeek };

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

		if (url.pathname === "/mcp") {
			return TimeMCP.serve("/mcp").fetch(request, env, ctx);
		}

		return new Response("Not found", { status: 404 });
	},
};
