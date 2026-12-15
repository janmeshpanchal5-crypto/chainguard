import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  hasToolCall,
  isStepCount,
  streamText,
  toUIMessageStream,
} from "ai";
import { z } from "zod";
import { AGENT_INSTRUCTIONS, MAX_AGENT_STEPS } from "@/lib/agent/prompt";
import { submitAssessmentTool } from "@/lib/agent/assessment";
import type { ChainGuardUIMessage } from "@/lib/agent/ui-types";
import { classifyInput } from "@/lib/guardrails";
import { connectAgentToMcp } from "@/lib/mcp/client";
import { AGENT_MODEL_ID, GUARD_MODEL_ID, agentModel } from "@/lib/models";
import { sanitizeWorkspaceId } from "@/lib/data/store";

export const runtime = "nodejs";
export const maxDuration = 300;

const bodySchema = z.object({
  messages: z.array(z.any()).min(1).max(60),
  workspaceId: z.string().max(64).optional(),
});

function lastUserText(messages: ChainGuardUIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") {
      return m.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join(" ")
        .trim();
    }
  }
  return "";
}

/** Strip anything a client should not be able to inject into history (e.g. fake system messages). */
function sanitizeHistory(messages: ChainGuardUIMessage[]): ChainGuardUIMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      ...m,
      // Drop our own UI-only data parts before they are converted for the model.
      parts: m.parts.filter((p) => !p.type.startsWith("data-")),
    }));
}

function friendlyError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (/quota|429|rate limit|resource.?exhausted/i.test(msg)) {
    return "The AI provider is rate-limiting requests (free-tier quota). Wait ~30 seconds and press Retry.";
  }
  if (/api key|permission|401|403/i.test(msg)) {
    return "The AI provider rejected the API key. Check GOOGLE_GENERATIVE_AI_API_KEY on the server.";
  }
  if (/timeout|timed out|ETIMEDOUT|aborted/i.test(msg)) {
    return "The request timed out. Press Retry.";
  }
  console.error("[chat] unhandled error", error);
  return "Something went wrong while running the agent. Press Retry.";
}

export async function POST(req: Request) {
  let parsed: z.infer<typeof bodySchema>;
  try {
    parsed = bodySchema.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json(
      { error: "Server is missing GOOGLE_GENERATIVE_AI_API_KEY. See README → Setup." },
      { status: 500 },
    );
  }

  const workspaceId = sanitizeWorkspaceId(parsed.workspaceId);
  const messages = sanitizeHistory(parsed.messages as ChainGuardUIMessage[]);
  const userText = lastUserText(messages);

  const stream = createUIMessageStream<ChainGuardUIMessage>({
    onError: friendlyError,
    execute: async ({ writer }) => {
      // ---- 1. Input guardrail (cheap model) -------------------------------------------
      const guard = await classifyInput(userText, req.signal);
      writer.write({ type: "start", messageMetadata: { model: AGENT_MODEL_ID, guardModel: GUARD_MODEL_ID, startedAt: Date.now() } });
      writer.write({ type: "data-guardrail", id: "guardrail", data: guard });

      if (!guard.allowed) {
        const id = "guard-refusal";
        writer.write({ type: "text-start", id });
        writer.write({
          type: "text-delta",
          id,
          delta:
            guard.category === "off_topic"
              ? `I can only help with supply-chain operations (corridor disruptions, at-risk POs, supplier reroutes). ${guard.reason}`
              : `I can't process that request. ${guard.reason}`,
        });
        writer.write({ type: "text-end", id });
        writer.write({ type: "finish", messageMetadata: { finishedAt: Date.now(), finishReason: "guardrail" } });
        return;
      }

      // ---- 2. Agent loop over MCP tools ------------------------------------------------
      const mcp = await connectAgentToMcp(workspaceId);
      let stepCount = 0;
      try {
        const result = streamText({
          model: agentModel(),
          instructions: AGENT_INSTRUCTIONS,
          messages: await convertToModelMessages(messages),
          tools: { ...mcp.tools, submit_assessment: submitAssessmentTool },
          // Hard step limit + natural stop once the structured assessment is submitted.
          stopWhen: [isStepCount(MAX_AGENT_STEPS), hasToolCall("submit_assessment")],
          temperature: 0.2,
          maxRetries: 2,
          abortSignal: req.signal,
          providerOptions: {
            google: { thinkingConfig: { thinkingBudget: 0 } },
          },
          telemetry: { functionId: "chainguard-agent" },
          onStepEnd: (step) => {
            stepCount += 1;
            writer.write({
              type: "data-step",
              id: `step-${stepCount}`,
              data: {
                stepNumber: stepCount,
                inputTokens: step.usage?.inputTokens ?? 0,
                outputTokens: step.usage?.outputTokens ?? 0,
                finishReason: String(step.finishReason ?? ""),
                toolCalls: (step.toolCalls ?? []).map((c) => c.toolName),
              },
              transient: true,
            });
          },
          onToolExecutionEnd: (event) => {
            writer.write({
              type: "data-tooltiming",
              id: `timing-${event.toolCall.toolCallId}`,
              data: {
                toolCallId: event.toolCall.toolCallId,
                toolName: event.toolCall.toolName,
                ms: Math.round(event.toolExecutionMs ?? 0),
                ok: event.toolOutput?.type === "tool-result",
              },
            });
          },
        });

        writer.merge(
          toUIMessageStream({
            stream: result.stream,
            sendStart: false,
            onError: friendlyError,
            redactToolErrors: false,
            messageMetadata: ({ part }) => {
              if (part.type === "finish") {
                return {
                  finishedAt: Date.now(),
                  inputTokens: part.totalUsage?.inputTokens,
                  outputTokens: part.totalUsage?.outputTokens,
                  totalTokens: part.totalUsage?.totalTokens,
                  cachedInputTokens: part.totalUsage?.inputTokenDetails?.cacheReadTokens,
                  finishReason: part.finishReason,
                  steps: stepCount,
                };
              }
              return undefined;
            },
          }),
        );

        // Keep the MCP connection open until the agent loop has fully finished.
        try {
          await result.consumeStream();
        } catch {
          /* errors are already surfaced to the client via onError */
        }
      } finally {
        await mcp.close();
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
}
