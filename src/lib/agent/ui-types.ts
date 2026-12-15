import type { UIMessage } from "ai";
import type { GuardResult } from "../guardrails";

export interface RunMetadata {
  model?: string;
  guardModel?: string;
  startedAt?: number;
  finishedAt?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cachedInputTokens?: number;
  finishReason?: string;
  steps?: number;
}

export type ChainGuardDataParts = {
  guardrail: GuardResult;
  step: { stepNumber: number; inputTokens: number; outputTokens: number; finishReason: string; toolCalls: string[] };
  tooltiming: { toolCallId: string; toolName: string; ms: number; ok: boolean };
  stepLimit: { maxSteps: number; reached: boolean };
};

export type ChainGuardUIMessage = UIMessage<RunMetadata, ChainGuardDataParts>;
