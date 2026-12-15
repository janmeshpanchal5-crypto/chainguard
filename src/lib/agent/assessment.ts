import { tool } from "ai";
import { z } from "zod";

/**
 * Structured final output of an agent run. The agent must finish by calling
 * `submit_assessment`; the UI renders it as an executive summary card. The schema is
 * the contract between the LLM and the application — if the model produces something
 * invalid, the SDK rejects the tool call and the model is asked to retry.
 */
export const assessmentSchema = z.object({
  headline: z.string().min(5).max(140).describe("One-line situation summary"),
  overallRisk: z.enum(["low", "medium", "high"]),
  corridorsChecked: z
    .array(
      z.object({
        corridorId: z.string(),
        riskLevel: z.enum(["low", "medium", "high"]),
        estimatedDelayDays: z.number().int().min(0).max(60),
        keyEvidence: z.string().max(240),
      }),
    )
    .min(1)
    .max(4),
  atRiskPurchaseOrders: z
    .array(
      z.object({
        poId: z.string().regex(/^PO-\d{4,6}$/),
        customer: z.string().max(80),
        projectedSlaPenaltyUsd: z.number().min(0),
        recommendedOptionId: z.string().max(60).nullable(),
        proposalId: z.string().max(20).nullable().describe("Proposal id if propose_reroute was called"),
      }),
    )
    .max(10),
  totalExposureUsd: z.number().min(0).describe("Sum of projected SLA penalties if nothing is done"),
  projectedSavingsUsd: z.number().describe("Savings vs. holding course for the proposed actions"),
  nextSteps: z.array(z.string().max(200)).min(1).max(5),
  caveats: z.array(z.string().max(200)).max(4),
});

export type Assessment = z.infer<typeof assessmentSchema>;

export const submitAssessmentTool = tool({
  description:
    "Call this exactly once, as your final step, to submit the structured assessment. Use numbers from tool results only.",
  inputSchema: assessmentSchema,
  execute: async (assessment) => ({ accepted: true, assessment }),
});
