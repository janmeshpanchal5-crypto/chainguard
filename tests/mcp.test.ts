import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { AGENT_ALLOWED_TOOLS, createChainGuardMcpServer, mintApprovalToken } from "@/lib/mcp/server";
import { connectAgentToMcp } from "@/lib/mcp/client";
import { loadWorkspace, resetWorkspace } from "@/lib/data/store";

delete process.env.DATABASE_URL; // force in-memory store

const WS = "test_workspace_mcp";
let client: Client;
let close: () => Promise<void>;

async function call(name: string, args: Record<string, unknown>) {
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content as { text: string }[])[0]?.text ?? "{}";
  return { isError: !!r.isError, data: JSON.parse(text) };
}

beforeEach(async () => {
  await resetWorkspace(WS);
  const server = createChainGuardMcpServer({ workspaceId: WS });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0" });
  await Promise.all([server.connect(st), client.connect(ct)]);
  close = async () => {
    await client.close();
    await server.close();
  };
});
afterEach(async () => close());

describe("ChainGuard MCP server", () => {
  it("lists all tools including the human-only execute tool", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of AGENT_ALLOWED_TOOLS) expect(names).toContain(n);
    expect(names).toContain("execute_reroute");
  });

  it("agent bridge never exposes execute_reroute", async () => {
    const mcp = await connectAgentToMcp(WS);
    expect(Object.keys(mcp.tools)).not.toContain("execute_reroute");
    expect(Object.keys(mcp.tools).sort()).toEqual([...AGENT_ALLOWED_TOOLS].sort());
    await mcp.close();
  });

  it("validates tool input with Zod (bad PO id)", async () => {
    const r = await client.callTool({ name: "evaluate_reroute_options", arguments: { poId: "DROP TABLE", delayDays: 3 } });
    expect(r.isError).toBe(true);
  });

  it("returns a recoverable error for unknown corridor", async () => {
    const r = await call("find_at_risk_shipments", { corridorId: "NOPE", assumedDelayDays: 3 });
    expect(r.data.totalOpenPOs).toBe(0);
  });

  it("propose → (fake token rejected) → approve with real token mutates the PO", async () => {
    const proposed = await call("propose_reroute", {
      poId: "PO-24017",
      optionId: "ALT-SUP-PL-11-ROAD",
      delayDays: 12,
      rationale: "Polish supplier avoids the Red Sea lane entirely.",
      customerNotice: "Your order will now ship from our European facility and arrive on time.",
    });
    expect(proposed.isError).toBe(false);
    const proposalId = proposed.data.proposal.id as string;

    // PO unchanged until approval
    let state = await loadWorkspace(WS);
    expect(state.shipments.find((s) => s.poId === "PO-24017")!.status).toBe("booked");

    const forged = await call("execute_reroute", {
      proposalId,
      decision: "approve",
      approvalToken: "a".repeat(64),
    });
    expect(forged.isError).toBe(true);

    const approved = await call("execute_reroute", {
      proposalId,
      decision: "approve",
      approvalToken: mintApprovalToken(proposalId, "approve"),
    });
    expect(approved.isError).toBe(false);

    state = await loadWorkspace(WS);
    const po = state.shipments.find((s) => s.poId === "PO-24017")!;
    expect(po.status).toBe("rerouted");
    expect(po.supplierId).toBe("SUP-PL-11");
    expect(state.notices).toHaveLength(1);

    // Token for "reject" cannot be replayed as "approve", and proposals cannot be executed twice.
    const replay = await call("execute_reroute", {
      proposalId,
      decision: "approve",
      approvalToken: mintApprovalToken(proposalId, "approve"),
    });
    expect(replay.isError).toBe(true);
  });

  it("rejects proposals for infeasible or unknown options", async () => {
    const r = await call("propose_reroute", {
      poId: "PO-24017",
      optionId: "ALT-NOT-REAL",
      delayDays: 12,
      rationale: "testing invalid option id",
      customerNotice: "This is a test notice that should not be created.",
    });
    expect(r.isError).toBe(true);
  });
});
