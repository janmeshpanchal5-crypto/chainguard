import { loadWorkspace, resetWorkspace, sanitizeWorkspaceId, storeBackend } from "@/lib/data/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Current ERP state for the side panel (POs, proposals, notices, audit log). */
export async function GET(req: Request) {
  const id = sanitizeWorkspaceId(new URL(req.url).searchParams.get("workspaceId"));
  try {
    const state = await loadWorkspace(id);
    return Response.json({
      workspaceId: id,
      backend: storeBackend(),
      shipments: state.shipments,
      suppliers: state.suppliers.map((s) => ({ id: s.id, name: s.name, country: s.country })),
      corridors: state.corridors.map((c) => ({ id: c.id, name: c.name })),
      proposals: state.proposals,
      notices: state.notices,
      audit: state.audit.slice(0, 30),
    });
  } catch (err) {
    console.error("[workspace] load failed", err);
    return Response.json({ error: "Could not load workspace." }, { status: 500 });
  }
}

/** Reset the demo data for this workspace. */
export async function POST(req: Request) {
  const id = sanitizeWorkspaceId(new URL(req.url).searchParams.get("workspaceId"));
  try {
    await resetWorkspace(id);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[workspace] reset failed", err);
    return Response.json({ error: "Could not reset workspace." }, { status: 500 });
  }
}
