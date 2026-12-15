import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { sanitizeWorkspaceId } from "@/lib/data/store";
import { createChainGuardMcpServer } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public MCP endpoint (Streamable HTTP, stateless JSON mode).
 * Any MCP client can connect to https://<deployment>/api/mcp and use ChainGuard's tools.
 * Pass `x-workspace-id` to target a specific workspace (defaults to "public-demo").
 * `execute_reroute` is listed but unusable without a human-minted approval token.
 */
async function handle(req: Request): Promise<Response> {
  const workspaceId = sanitizeWorkspaceId(req.headers.get("x-workspace-id"));
  const server = createChainGuardMcpServer({ workspaceId });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: safe on serverless
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } catch (err) {
    console.error("[mcp-http] error", err);
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null },
      { status: 500 },
    );
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
