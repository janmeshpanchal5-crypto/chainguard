/**
 * Observability bootstrap (Next.js instrumentation hook).
 *
 * - AI SDK v7 emits OpenTelemetry GenAI spans through @ai-sdk/otel: one root span per agent
 *   run, one span per step, per LLM call (tokens, latency, finish reason) and per tool execution.
 * - If LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY are set, spans are exported to Langfuse.
 * - Independently of Langfuse, the chat route streams per-step token usage and per-tool
 *   latency to the UI, so observability is visible in the demo even without an account.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { registerTelemetry } = await import("ai");
  const { OpenTelemetry } = await import("@ai-sdk/otel");

  if (process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY) {
    const { NodeTracerProvider } = await import("@opentelemetry/sdk-trace-node");
    const { LangfuseSpanProcessor } = await import("@langfuse/otel");
    const provider = new NodeTracerProvider({
      spanProcessors: [
        new LangfuseSpanProcessor({
          // Serverless functions can freeze right after responding; export spans eagerly.
          exportMode: process.env.VERCEL ? "immediate" : "batched",
          shouldExportSpan: () => true,
        }),
      ],
    });
    provider.register();
    console.log("[otel] Langfuse span export enabled");
  }

  registerTelemetry(new OpenTelemetry({ agentSpanName: "functionId" }));
}
