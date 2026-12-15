import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { jsonSchema, tool, type ToolSet } from "ai";
import { AGENT_ALLOWED_TOOLS, createChainGuardMcpServer } from "./server";

/**
 * Connects the agent to the ChainGuard MCP server as a real MCP client.
 *
 * We use a linked in-memory transport rather than calling our own /api/mcp over HTTP:
 * same MCP protocol and tool contract (tools are discovered via `tools/list` and invoked via
 * `tools/call`), but no extra network hop, no self-referencing URL, and no auth problems
 * on Vercel preview deployments. Swapping to StreamableHTTPClientTransport is a one-line
 * change if the MCP server is ever deployed separately.
 */

/** Per-run limits on how often each tool may be called (guardrail against loops / spam). */
const PER_RUN_LIMITS: Record<string, number> = {
  list_corridors: 2,
  check_corridor_disruptions: 4,
  find_at_risk_shipments: 4,
  get_backup_suppliers: 4,
  evaluate_reroute_options: 5,
  propose_reroute: 3,
};

export async function connectAgentToMcp(workspaceId: string) {
  const server = createChainGuardMcpServer({ workspaceId });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "chainguard-agent", version: "0.1.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const { tools: mcpTools } = await client.listTools();
  const allowed = new Set<string>(AGENT_ALLOWED_TOOLS);
  const calls = new Map<string, number>();

  const tools: ToolSet = {};
  for (const t of mcpTools) {
    if (!allowed.has(t.name)) continue; // execute_reroute is never exposed to the LLM
    tools[t.name] = tool({
      description: t.description ?? t.title ?? t.name,
      inputSchema: jsonSchema(t.inputSchema as Parameters<typeof jsonSchema>[0]),
      execute: async (args: unknown, options?: { abortSignal?: AbortSignal }) => {
        const n = (calls.get(t.name) ?? 0) + 1;
        calls.set(t.name, n);
        const limit = PER_RUN_LIMITS[t.name] ?? 3;
        if (n > limit) {
          throw new Error(
            `Tool budget exceeded: ${t.name} may be called at most ${limit} times per run. Summarise with what you have.`,
          );
        }
        const result = await client.callTool(
          { name: t.name, arguments: (args ?? {}) as Record<string, unknown> },
          undefined,
          { signal: options?.abortSignal, timeout: 20_000 },
        );
        const text = Array.isArray(result.content)
          ? result.content
              .filter((c): c is { type: "text"; text: string } => (c as { type: string }).type === "text")
              .map((c) => c.text)
              .join("\n")
          : "";
        if (result.isError) {
          let message = text;
          try {
            message = (JSON.parse(text) as { error?: string }).error ?? text;
          } catch {
            /* plain-text error */
          }
          // Thrown errors become tool-error results the model can recover from.
          throw new Error(message || `${t.name} failed`);
        }
        return (result.structuredContent as Record<string, unknown> | undefined) ?? safeParse(text);
      },
    });
  }

  return {
    tools,
    close: async () => {
      await client.close().catch(() => {});
      await server.close().catch(() => {});
    },
  };
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}
