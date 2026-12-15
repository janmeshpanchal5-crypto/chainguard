import { neon } from "@neondatabase/serverless";
import { createSeedState, type WorkspaceState } from "./types";

/**
 * Workspace store.
 *
 * Every browser gets its own isolated "workspace" (a full copy of the demo ERP) so
 * concurrent reviewers never see each other's mutations. The whole workspace is a
 * small JSON document, which keeps persistence trivial:
 *
 *  - DATABASE_URL set  -> Neon Postgres (one JSONB row per workspace). Survives across
 *                          serverless instances, which is what we want in production.
 *  - otherwise         -> in-process Map. Fine for local dev and tests.
 *
 * Trade-off: read-modify-write of a document is not safe under heavy concurrent writes to
 * the *same* workspace, but a workspace belongs to a single browser session, so that is
 * acceptable here (see README "Known limitations").
 */

const memory = new Map<string, WorkspaceState>();
const WORKSPACE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

export function sanitizeWorkspaceId(raw: string | null | undefined): string {
  if (raw && WORKSPACE_ID_RE.test(raw)) return raw;
  return "public-demo";
}

function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  return neon(url);
}

let tableReady: Promise<void> | null = null;
async function ensureTable() {
  const sql = getSql();
  if (!sql) return;
  if (!tableReady) {
    tableReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS chainguard_workspaces (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  await tableReady;
}

export async function loadWorkspace(id: string): Promise<WorkspaceState> {
  const sql = getSql();
  if (!sql) {
    let state = memory.get(id);
    if (!state) {
      state = createSeedState();
      memory.set(id, state);
    }
    return structuredClone(state);
  }
  await ensureTable();
  const rows = (await sql`SELECT data FROM chainguard_workspaces WHERE id = ${id}`) as {
    data: WorkspaceState;
  }[];
  if (rows.length > 0) return rows[0].data;
  const seeded = createSeedState();
  await saveWorkspace(id, seeded);
  return seeded;
}

export async function saveWorkspace(id: string, state: WorkspaceState): Promise<void> {
  const sql = getSql();
  if (!sql) {
    memory.set(id, structuredClone(state));
    return;
  }
  await ensureTable();
  await sql`INSERT INTO chainguard_workspaces (id, data, updated_at)
            VALUES (${id}, ${JSON.stringify(state)}::jsonb, now())
            ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
}

export async function resetWorkspace(id: string): Promise<WorkspaceState> {
  const fresh = createSeedState();
  await saveWorkspace(id, fresh);
  return fresh;
}

/** Load -> mutate -> save helper. */
export async function updateWorkspace<T>(
  id: string,
  mutate: (state: WorkspaceState) => T | Promise<T>,
): Promise<T> {
  const state = await loadWorkspace(id);
  const result = await mutate(state);
  await saveWorkspace(id, state);
  return result;
}

export function storeBackend(): "postgres" | "memory" {
  return process.env.DATABASE_URL ? "postgres" : "memory";
}
