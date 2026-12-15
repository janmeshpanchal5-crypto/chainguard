import { google } from "@ai-sdk/google";

/**
 * Model routing:
 *  - guard model: small/cheap/fast — runs on every request (input classification).
 *  - agent model: stronger reasoning + tool calling — runs the multi-step loop.
 *
 * Model aliases ("-latest") are used by default so the deployment keeps working when
 * Google retires specific versions; pin exact versions via env for reproducible evals.
 */
export const AGENT_MODEL_ID = process.env.AGENT_MODEL || "gemini-flash-latest";
export const GUARD_MODEL_ID = process.env.GUARD_MODEL || "gemini-flash-lite-latest";

export const agentModel = () => google(AGENT_MODEL_ID);
export const guardModel = () => google(GUARD_MODEL_ID);
