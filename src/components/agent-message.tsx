"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Shield,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";
import type { ChainGuardUIMessage } from "@/lib/agent/ui-types";
import { cn } from "./format";
import { ApprovalCard, AssessmentCard, AtRiskTable, DisruptionCard, OptionsMatrix } from "./tool-cards";

/* eslint-disable @typescript-eslint/no-explicit-any */

const TOOL_LABELS: Record<string, string> = {
  list_corridors: "List shipping corridors",
  check_corridor_disruptions: "Check live corridor disruptions",
  find_at_risk_shipments: "Find at-risk purchase orders",
  get_backup_suppliers: "Look up backup suppliers",
  evaluate_reroute_options: "Compute reroute economics",
  propose_reroute: "Create reroute proposal (needs approval)",
  submit_assessment: "Submit structured assessment",
};

function toolNameOf(part: any): string | null {
  if (part.type === "dynamic-tool") return part.toolName;
  if (typeof part.type === "string" && part.type.startsWith("tool-")) return part.type.slice(5);
  return null;
}

export function AgentMessage({
  message,
  isStreaming,
  workspaceId,
  proposalStatus,
  onWorkspaceChanged,
}: {
  message: ChainGuardUIMessage;
  isStreaming: boolean;
  workspaceId: string;
  proposalStatus: Record<string, string>;
  onWorkspaceChanged: () => void;
}) {
  const timings = new Map<string, { ms: number; ok: boolean }>();
  let guard: any = null;
  for (const p of message.parts as any[]) {
    if (p.type === "data-tooltiming") timings.set(p.data.toolCallId, p.data);
    if (p.type === "data-guardrail") guard = p.data;
  }
  const meta = message.metadata;
  let stepNo = 0;

  return (
    <div className="space-y-2">
      {guard && <GuardBadge guard={guard} />}

      {(message.parts as any[]).map((part, i) => {
        if (part.type === "text") {
          if (!part.text?.trim()) return null;
          return (
            <p key={i} className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
              {part.text}
            </p>
          );
        }
        if (part.type === "reasoning") return null;
        const name = toolNameOf(part);
        if (!name) return null;
        stepNo += 1;
        return (
          <ToolStep
            key={part.toolCallId ?? i}
            index={stepNo}
            name={name}
            part={part}
            timing={timings.get(part.toolCallId)}
            workspaceId={workspaceId}
            proposalStatus={proposalStatus}
            onWorkspaceChanged={onWorkspaceChanged}
          />
        );
      })}

      {isStreaming && (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="pulse-dot h-2 w-2 rounded-full bg-indigo-400" /> Agent is working…
        </div>
      )}

      {meta?.finishedAt && meta.startedAt && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-white/5 pt-2 text-[11px] text-slate-500">
          <span>⏱ {((meta.finishedAt - meta.startedAt) / 1000).toFixed(1)}s</span>
          {meta.steps !== undefined && <span>🔁 {meta.steps} LLM steps</span>}
          {meta.totalTokens !== undefined && (
            <span>
              🔢 {meta.totalTokens?.toLocaleString()} tokens ({meta.inputTokens?.toLocaleString()} in /{" "}
              {meta.outputTokens?.toLocaleString()} out
              {meta.cachedInputTokens ? `, ${meta.cachedInputTokens.toLocaleString()} cached` : ""})
            </span>
          )}
          {meta.model && <span>🧠 {meta.model}</span>}
          {meta.guardModel && <span>🛡 guard: {meta.guardModel}</span>}
          {meta.finishReason && <span>finish: {meta.finishReason}</span>}
        </div>
      )}
    </div>
  );
}

function GuardBadge({ guard }: { guard: any }) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px]",
        guard.allowed ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/15 text-rose-300",
      )}
      title={guard.reason}
    >
      {guard.allowed ? <Shield className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
      Input guardrail: {guard.allowed ? "passed" : "blocked"} · {guard.layer.replace("_", " ")} · {guard.latencyMs}ms
    </div>
  );
}

function ToolStep({
  index,
  name,
  part,
  timing,
  workspaceId,
  proposalStatus,
  onWorkspaceChanged,
}: {
  index: number;
  name: string;
  part: any;
  timing?: { ms: number; ok: boolean };
  workspaceId: string;
  proposalStatus: Record<string, string>;
  onWorkspaceChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const state: string = part.state;
  const running = state === "input-streaming" || state === "input-available";
  const failed = state === "output-error";
  const done = state === "output-available";
  const output = part.output;

  let rich: React.ReactNode = null;
  if (done && output) {
    if (name === "check_corridor_disruptions") rich = <DisruptionCard data={output} />;
    else if (name === "find_at_risk_shipments") rich = <AtRiskTable data={output} />;
    else if (name === "evaluate_reroute_options") rich = <OptionsMatrix data={output} />;
    else if (name === "propose_reroute" && output.proposal)
      rich = (
        <ApprovalCard
          data={output}
          workspaceId={workspaceId}
          liveStatus={proposalStatus[output.proposal.id]}
          onDecided={onWorkspaceChanged}
        />
      );
    else if (name === "submit_assessment") rich = <AssessmentCard data={output} />;
  }

  return (
    <div className="rounded-xl border border-white/5 bg-slate-900/30">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs"
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] text-slate-300">
          {index}
        </span>
        {running ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-300" />
        ) : failed ? (
          <XCircle className="h-3.5 w-3.5 text-rose-400" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
        )}
        <Wrench className="h-3 w-3 text-slate-500" />
        <span className="font-medium text-slate-200">{TOOL_LABELS[name] ?? name}</span>
        <span className="font-mono text-[10px] text-slate-500">{name}</span>
        {timing && <span className="ml-auto text-[10px] text-slate-500">{timing.ms}ms</span>}
        <span className={cn(!timing && "ml-auto")}>
          {open ? <ChevronDown className="h-3.5 w-3.5 text-slate-500" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-500" />}
        </span>
      </button>

      {failed && (
        <div className="mx-3 mb-2 rounded-md bg-rose-500/10 px-2 py-1 text-xs text-rose-200">
          Tool error (agent will recover): {part.errorText}
        </div>
      )}

      {rich && <div className="px-3 pb-3">{rich}</div>}

      {open && (
        <div className="grid gap-2 border-t border-white/5 p-3 md:grid-cols-2">
          <JsonBlock label="Input" value={part.input} />
          <JsonBlock label="Output" value={failed ? { error: part.errorText } : output} />
        </div>
      )}
    </div>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <pre className="max-h-64 overflow-auto scroll-thin rounded-md bg-slate-950/70 p-2 text-[10px] leading-snug text-slate-300">
        {value === undefined ? "…" : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
