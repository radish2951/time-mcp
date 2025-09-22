# 進め方の全体像

1. 最短コース
   Cloudflare の公開テンプレートを CLI で複製し、ローカルで起動して MCP Inspector で接続確認、そのまま wrangler でデプロイ。これが最短です。([Cloudflare Docs][1])

2. 実装スタイル
   テンプレートは Cloudflare Agents の `McpAgent` を継承して MCP Server を構築します。内部では公式 TypeScript SDK が使われ、`this.server.tool()` でツールを追加していきます。([Cloudflare Docs][2])

3. 輸送方式
   クライアントがリモート MCP を話せる場合は Streamable HTTP か SSE 経由で直接接続。まだローカル専用の MCP クライアントには `mcp-remote` プロキシを使って橋渡しできます。([Model Context Protocol][3])

4. 長時間ストリーミングの挙動
   Workers 上のエージェントはストリーミング応答の総時間に実質的な上限を設けず、SSE を安定運用できます。([Cloudflare Docs][4])

5. レートとプラン
   無料プランはバースト 1000 req/min などの制限があります。今回の「時刻」用途では十分ですが、公開運用時は留意してください。([Cloudflare Docs][5])

---

# 手順

## 1. 雛形の作成と起動

ターミナルで実行

```bash
# テンプレートから新規作成
npm create cloudflare@latest -- time-mcp --template=cloudflare/ai/demos/remote-mcp-authless

cd time-mcp

# ローカル開発サーバ起動
npm start
# 既定で http://localhost:8788/sse に MCP サーバが立ちます
```

MCP Inspector の起動

```bash
npx @modelcontextprotocol/inspector@latest
# ブラウザで http://localhost:5173 を開き
# サーバ URL に http://localhost:8788/sse を入力して Connect
```

上記は Cloudflare の公式ガイドの手順そのままです。([Cloudflare Docs][1])

## 2. 時刻ツールの追加

テンプレートの MCP サーバ本体にツールを一つ追加します。例として `src/mcp.ts` など、`McpAgent` を継承しているクラスの `init()` に追記します。

```ts
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export class TimeMCP extends McpAgent {
  server = new McpServer({ name: "time-mcp", version: "1.0.0" });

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
```

`this.server.tool()` でツール名と Zod スキーマを定義し、戻り値は MCP のコンテンツ配列にテキストを載せます。`McpAgent` と `McpServer` の使い方は Cloudflare と MCP 公式の API リファレンスに準拠しています。([Cloudflare Docs][2])

## 3. デプロイ

```bash
npx wrangler@latest deploy
# 例: https://time-mcp.your-account.workers.dev/sse が公開エンドポイント
```

この公開 URL は、そのまま MCP Inspector から指定できます。([Cloudflare Docs][1])

## 4. Claude Desktop などローカル専用クライアントからの接続

まだ「リモート MCP 接続」に未対応のクライアントへは `mcp-remote` を仲介させます。設定ファイルの一例

```json
{
  "mcpServers": {
    "time": {
      "command": "npx",
      "args": ["mcp-remote", "https://time-mcp.your-account.workers.dev/sse"]
    }
  }
}
```

`mcp-remote` はローカル MCP クライアントとリモート MCP サーバの間を中継します。([Cloudflare Docs][1])

---

# 設計メモ

* 輸送と互換性
  MCP 仕様の「Streamable HTTP」と SSE は最新の標準で、Cloudflare のテンプレートは既にこの経路を提供します。従来の stdio だけの実装に比べ、リモート運用が容易です。([Model Context Protocol][3])

* ストリーミングの安定性
  Workers のエージェントは長時間のストリーミング応答を中断しない設計です。時刻ツールはストリーミング不要ですが、将来拡張でログストリームなどを出す時にも有利です。([Cloudflare Docs][4])

* 公開か認証つきか
  最初は「Authless」のテンプレートで十分です。ユーザー識別やスコープ制御が必要になったら、Cloudflare の OAuth Provider を有効にしたテンプレートへ切り替えます。ガイドは GitHub OAuth を例に手順化されています。([Cloudflare Docs][1])

* 制限とコスト
  無料プランのバースト制限は 1000 req/min 程度です。社内利用や個人用途のユーティリティには十分ですが、広く公開する場合は有料プランやレート制御を検討してください。([Cloudflare Docs][5])

* デバッグ
  MCP Inspector はツール一覧の確認、実行、返り値の確認、設定エクスポートまで一通り行えます。まずはローカルで Inspector につなぎ、動作を確かめてから本番へデプロイする流れが定石です。([Model Context Protocol][6])

---

# まとめ

Cloudflare の公式テンプレートと MCP の TypeScript SDKを使えば、Workers 上に「時刻を返すだけのリモート MCP サーバ」をすぐに構築できます。最短の導線はテンプレート作成、`time.now` ツール追加、Inspector で確認、wrangler でデプロイの順です。将来、認証やツール拡張が必要になっても同じ流れで拡張できます。([Cloudflare Docs][1])

必要であれば、この方針で実際に動く最小プロジェクトのファイル構成例や、`wrangler.toml` の具体例もお出しします。

[1]: https://developers.cloudflare.com/agents/guides/remote-mcp-server/ "Build a Remote MCP server · Cloudflare Agents docs"
[2]: https://developers.cloudflare.com/agents/model-context-protocol/mcp-agent-api/ "McpAgent — API Reference · Cloudflare Agents docs"
[3]: https://modelcontextprotocol.io/docs/concepts/transports "Transports - Model Context Protocol"
[4]: https://developers.cloudflare.com/agents/api-reference/http-sse/?utm_source=chatgpt.com "HTTP and Server-Sent Events"
[5]: https://developers.cloudflare.com/workers/platform/limits/?utm_source=chatgpt.com "Limits · Cloudflare Workers docs"
[6]: https://modelcontextprotocol.io/docs/tools/inspector?utm_source=chatgpt.com "MCP Inspector"
