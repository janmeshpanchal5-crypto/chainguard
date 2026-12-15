import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import { sanitizeWorkspaceId } from "@/lib/data/store";
import { createChainGuardMcpServer, mintApprovalToken } from "@/lib/mcp/server";

export const runtime = "nodejs";

const bodySchema = z.object({
  workspaceId: z.string().max(64).optional(),
  proposalId: z.string().regex(/^PRP-[A-Z0-9]{8}$/),
  decision: z.enum(["approve", "reject"]),
  note: z.string().max(400).optional(),
});

/**
 * Human-in-the-loop endpoint. Only reached when a person clicks Approve/Reject on a
 * proposal card. This route mints the HMAC approval token and calls the MCP
 * `execute_reroute` tool — the LLM never sees this tool or the token.
 *
 * (In production this route would also check the approver's identity/role.)
 */
export async function POST(req: Request) {
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid approval request." }, { status: 400 });
  }
  const workspaceId = sanitizeWorkspaceId(body.workspaceId);

  const server = createChainGuardMcpServer({ workspaceId });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "chainguard-approvals", version: "0.1.0" });
  try {
    await Promise.all([server.connect(st), client.connect(ct)]);
    const result = await client.callTool({
      name: "execute_reroute",
      arguments: {
        proposalId: body.proposalId,
        decision: body.decision,
        approvalToken: mintApprovalToken(body.proposalId, body.decision),
        ...(body.note ? { note: body.note } : {}),
      },
    });
    const text = (result.content as { type: string; text?: string }[])
      .map((c) => c.text ?? "")
      .join("");
    const data = JSON.parse(text || "{}");
    if (result.isError) return Response.json({ error: data.error ?? "Execution failed." }, { status: 409 });
    return Response.json(data);
  } catch (err) {
    console.error("[approvals] failed", err);
    return Response.json({ error: "Could not apply the decision. Please retry." }, { status: 500 });
  } finally {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  }
}
