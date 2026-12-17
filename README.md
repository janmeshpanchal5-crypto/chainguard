# ChainGuard — Supply-Chain Disruption & Rerouting Agent

> **An AI agent that helps e-commerce operations managers protect customer SLAs** by detecting live shipping-lane
> disruptions, finding purchase orders that will miss their delivery promise, evaluating backup suppliers and freight
> modes against cost/SLA/budget constraints, and **proposing reroutes that only execute after a human approves them.**

**Live demo:** [https://chainguard-inky.vercel.app](https://chainguard-inky.vercel.app) · **Demo video:** `<your-drive-link>`

---

## 1. The problem

When a trade lane is disrupted (Red Sea diversions, port congestion, typhoons), an ops manager has to answer, fast:

1. *Which of my open POs are actually affected?*
2. *Which ones will breach the customer SLA, and what will that cost in penalties?*
3. *What are my options — wait, air-freight, or switch to a near-shore supplier — and which is cheapest after risk?*
4. *Then: update the PO and tell the customer.*

That is a multi-step investigation across external signals, the ERP and supplier catalogues, with arithmetic that must be
right and a final action that must not happen without a human. That is exactly what an **agent** (not a chatbot) is for.

## 2. What the agent does

```
User goal ──▶ Input guardrail (heuristics + flash-lite classifier)
          ──▶ Agent loop (Gemini, max 14 steps) over MCP tools:
               list_corridors
               check_corridor_disruptions   ← LIVE Open-Meteo weather + LIVE GDELT news + forwarder advisories
               find_at_risk_shipments       ← projects SLA breach per PO
               get_backup_suppliers
               evaluate_reroute_options     ← deterministic cost / ETA / penalty / budget / risk engine
               propose_reroute              ← creates a PENDING proposal (no mutation)
               submit_assessment            ← Zod-validated structured summary
          ──▶ UI renders cards: risk card · at-risk table · option matrix · ✋ approval card · executive summary
Human clicks Approve ──▶ /api/approvals mints HMAC token ──▶ MCP execute_reroute ──▶ PO updated + customer notice + audit log
```

## 3. Architecture

```mermaid
flowchart LR
  subgraph Browser["Next.js client (React + TS)"]
    UI["useChat stream + Stop/Retry"]
    Cards["Generative UI cards"]
    ERP["Live ERP panel"]
  end
  subgraph Server["Next.js route handlers (Node runtime, Vercel)"]
    Chat["/api/chat\nguardrail → streamText loop"]
    Appr["/api/approvals\nhuman decision → HMAC token"]
    MCPHTTP["/api/mcp\nStreamable HTTP (public)"]
    WS["/api/workspace"]
  end
  subgraph MCP["ChainGuard MCP server"]
    T1["read/analyse/propose tools"]
    T2["execute_reroute (token required)"]
  end
  Gemini[("Gemini\nflash = agent\nflash-lite = guard")]
  Ext[("Open-Meteo · GDELT")]
  DB[("Neon Postgres\nor in-memory")]
  LF[("Langfuse via OpenTelemetry")]

  UI --> Chat
  Chat -- in-memory MCP transport --> T1
  Chat <--> Gemini
  Cards --> Appr -- in-memory MCP transport --> T2
  MCPHTTP --> MCP
  T1 --> Ext
  T1 & T2 --> DB
  ERP --> WS --> DB
  Chat -. spans .-> LF
```

### Project layout

| Path | Purpose |
| --- | --- |
| `src/lib/mcp/server.ts` | MCP server: 7 tools with Zod input schemas, trust tiers, HMAC approval tokens |
| `src/lib/mcp/client.ts` | MCP client → AI SDK tools bridge, tool allow-list, per-run tool budgets |
| `src/lib/economics.ts` | Deterministic reroute economics (unit-tested) |
| `src/lib/signals.ts` | Live weather/news with timeouts, caching, untrusted-text sanitisation |
| `src/lib/guardrails.ts` | Layered input guardrail (limits → regex → LLM classifier w/ structured output) |
| `src/lib/agent/*` | System prompt, step limit, `submit_assessment` schema, UI message types |
| `src/app/api/chat/route.ts` | Streaming agent endpoint (UI message stream, per-step/tool metrics, friendly errors) |
| `src/app/api/approvals/route.ts` | Human-in-the-loop execution endpoint |
| `src/app/api/mcp/route.ts` | Public MCP endpoint (stateless Streamable HTTP) |
| `src/components/*` | Agent timeline, tool cards, approval card, ERP panel |
| `tests/*` | 24 unit/integration tests (economics, guardrails, MCP security) |
| `evals/run-evals.ts` | LLM trajectory + guardrail evals |

## 4. How each requirement is met

| Requirement | Implementation |
| --- | --- |
| **Tool calling** | LLM chooses among 6 MCP tools + `submit_assessment`. Inputs validated by Zod on the MCP server; outputs are structured JSON. |
| **Step limit** | `stopWhen: [isStepCount(14), hasToolCall("submit_assessment")]` plus **per-tool call budgets** (e.g. max 3 proposals per run). |
| **MCP** | Own MCP server, consumed by the agent via the MCP protocol (`tools/list`, `tools/call`) and **exposed publicly at `/api/mcp`**. |
| **Orchestration** | Vercel AI SDK v7 `streamText` tool loop. |
| **Structured outputs** | `submit_assessment` (Zod schema → rendered as summary card), guardrail verdict via `Output.object` (Zod), all tool inputs Zod-validated. |
| **Observability** | AI SDK → OpenTelemetry GenAI spans (`@ai-sdk/otel`) → **Langfuse** (run → step → LLM call → tool spans, tokens, latency). The UI also shows per-tool latency, per-run tokens, steps and model. |
| **Guardrails** | Prompt-injection heuristics + LLM classifier, untrusted-data handling for news, server-side recomputation of costs, tool allow-list, HMAC approval tokens, graceful tool/LLM error handling. |
| **Streaming + stop** | UI message stream; **Stop** aborts the request and the server's `abortSignal`. |
| **Agent transparency** | Every step shows tool name, status, latency and expandable raw input/output. |
| **Human-in-the-loop** | ERP mutations are impossible for the LLM; only an Approve/Reject click mints a token. |
| **UX states** | Loading indicators, tool error banners, provider-error mapping (rate limit, bad key, timeout) with **Retry**. |
| *Good to have:* Generative UI | Risk card, at-risk table, options matrix, approval card, assessment card. |
| *Good to have:* Evals | `npm test` (deterministic) + `npm run eval` (LLM trajectories & guardrails). |
| *Good to have:* Model routing | flash-lite for guardrail classification, flash for the agent loop. |

## 5. Key technical decisions & trade-offs

**1. The LLM never does money math.** `evaluate_reroute_options` computes ETAs, penalties, cancellation refunds,
surplus carrying cost, budget checks and a reliability risk premium deterministically. `propose_reroute` *recomputes*
cost server-side from `optionId`, so a hallucinated number can never reach the approval card.
*Alternative:* let the model reason over raw data — rejected because numbers would be unreproducible and untestable.

**2. HITL enforced by architecture, not by prompt.** The execute tool is not in the agent's tool list *and* requires an
HMAC token that only `/api/approvals` mints after a click. Even a fully jailbroken model cannot mutate a PO.
*Alternative:* AI SDK's built-in tool-approval flow — good, but approval then lives in the chat protocol; my approach keeps
the security boundary server-side and also works for external MCP clients.

**3. Single agent, not multi-agent.** The task is a linear investigation with shared context; splitting it into
"weather agent / supplier agent" would add latency, tokens and hand-off failure modes without a quality gain.

**4. MCP over an in-memory transport for our own agent.** Same protocol and tool contract as the public HTTP endpoint,
without a self-HTTP hop or deployment-protection issues on Vercel. Switching to `StreamableHTTPClientTransport` is one line.

**5. Per-browser workspaces stored as one JSON document.** Each reviewer gets an isolated copy of the ERP (no one sees
another reviewer's approvals), with a **Reset demo** button. Neon Postgres when `DATABASE_URL` is set, in-memory otherwise.
*Trade-off:* read-modify-write isn't safe under concurrent writes to the *same* workspace — acceptable because a
workspace belongs to a single browser.

**6. Live data with deterministic fallback.** Weather and news are real and key-less; a seeded forwarder-advisory feed
guarantees the demo always has a disruption to work on even if GDELT is slow.

**7. Guardrail fails open after heuristics.** If the classifier is rate-limited, the request proceeds (heuristics already
passed). Safe here because the agent has no destructive capability; in a system with autonomous writes I'd fail closed.

## 6. Setup

```bash
git clone <repo> && cd chainguard
npm install
cp .env.example .env.local     # add GOOGLE_GENERATIVE_AI_API_KEY (free at aistudio.google.com/apikey)
npm run dev                    # http://localhost:3000
npm test                       # 24 deterministic tests
npm run eval                   # LLM evals (uses your API key)
```

**Deploy to Vercel:** import the repo, set `GOOGLE_GENERATIVE_AI_API_KEY`, `APPROVAL_SECRET`, and (recommended)
`DATABASE_URL` from a Neon database (Vercel Marketplace → Neon, free) and optional `LANGFUSE_*` keys.

**Use the MCP server from another client:**
```bash
npx @modelcontextprotocol/inspector   # transport: Streamable HTTP, URL: https://<deployment>/api/mcp
```

## 7. Known limitations

- Supplier, PO and advisory data are seeded demo data; weather and news are live.
- Delay estimation is a transparent heuristic (advisory delay + weather risk), not a predictive model.
- News headlines are only shown/used as evidence; no full-article reading or source-credibility scoring.
- Approvals have no authentication/role check (would use SSO + approver role in production).
- Gemini free-tier rate limits can interrupt long runs; the UI surfaces this with a Retry button.
- No cross-session memory: each run re-investigates from current ERP state (which is itself the durable memory).

## 8. How I used AI tools

I used an AI coding assistant to scaffold components, explore the (new) AI SDK v7 API, and draft tests. I made the
architecture decisions (trust tiers, deterministic economics, workspace isolation) and reviewed every file.

**Examples of AI-generated code I had to fix:**

1. **Outdated SDK API.** The first draft of the chat route used AI SDK v5-era patterns (`stepCountIs`,
   `experimental_telemetry`, `result.toUIMessageStreamResponse()`, `system:`). The installed version was **v7**, where these
   were renamed or moved (`isStepCount`, `telemetry`, `toUIMessageStream({ stream: result.stream })`, `instructions`), and
   OpenTelemetry moved to `@ai-sdk/otel`. I read the bundled v7 migration guide in `node_modules/ai/docs` and rewrote it.
2. **Type error from an assumed Promise.** Generated code called `result.consumeStream().catch(...)`, but in v7 it returns a
   `PromiseLike` (no `.catch`). Fixed with `try { await … } catch {}`.
3. **Unsafe trust in model numbers.** An early `propose_reroute` accepted `incrementalCost` from the model. I changed it to
   accept only `optionId` and recompute cost on the server, and added a test for invalid option ids.

## 9. Demo script (2–5 min)

1. Click **"Red Sea impact on EU orders"** → watch steps stream (live weather/news card, at-risk table, option matrix).
2. Point at the **approval card**: numbers, over-budget warning, customer notice. Show the ERP panel — nothing changed yet.
3. Click **Approve** → PO flips to *rerouted*, customer notice + audit entries appear.
4. Run the **prompt-injection test** → blocked by the guardrail before any LLM tool call.
5. Code walkthrough: `src/lib/mcp/server.ts` trust tiers + HMAC token; `economics.ts`.
6. Decision to explain: *"HITL is enforced by architecture, not by prompt."*
