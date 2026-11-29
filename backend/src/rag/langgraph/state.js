/**
 * LangGraph State Definition for TOS Red Flag Scanner Q&A and Agent Orchestration.
 *
 * Defines the request-scoped, in-memory state annotation schema for LangGraph.
 * Strictly ephemeral: no database persistence, no disk storage, no API keys stored in state.
 */

import { Annotation } from "@langchain/langgraph";

/**
 * Reducer that replaces the existing value with the incoming update,
 * or keeps current value if update is undefined.
 */
function replaceReducer(current, update) {
  return update !== undefined ? update : current;
}

/**
 * Reducer for merging tool results objects.
 */
function mergeObjectReducer(current, update) {
  if (!update) return current;
  return { ...(current || {}), ...update };
}

/**
 * Reducer for appending items to an array without duplicates.
 */
function arrayAppendReducer(current, update) {
  if (!update) return current || [];
  if (!Array.isArray(update)) return current || [];
  const existing = Array.isArray(current) ? current : [];
  return Array.from(new Set([...existing, ...update]));
}

/**
 * LangGraph state schema for Agent & Q&A orchestration.
 */
export const QaGraphAnnotation = Annotation.Root({
  // Request & Session metadata (ephemeral)
  requestId: Annotation({ reducer: replaceReducer, default: () => "" }),
  documentId: Annotation({ reducer: replaceReducer, default: () => "" }),
  userId: Annotation({ reducer: replaceReducer, default: () => "" }),
  sessionId: Annotation({ reducer: replaceReducer, default: () => "" }),
  documentType: Annotation({ reducer: replaceReducer, default: () => "TERMS" }),
  documentLabel: Annotation({ reducer: replaceReducer, default: () => "Terms of Service" }),
  isPartial: Annotation({ reducer: replaceReducer, default: () => false }),

  // User input
  question: Annotation({ reducer: replaceReducer, default: () => "" }),
  rawQuestion: Annotation({ reducer: replaceReducer, default: () => "" }),
  clauses: Annotation({ reducer: replaceReducer, default: () => [] }),
  policyText: Annotation({ reducer: replaceReducer, default: () => "" }),

  // Agent Intent & Reasoning
  intent: Annotation({ reducer: replaceReducer, default: () => "QUESTION_ANSWERING" }),
  intentConfidence: Annotation({ reducer: replaceReducer, default: () => 1.0 }),
  intentReasoning: Annotation({ reducer: replaceReducer, default: () => "" }),
  selectedTools: Annotation({ reducer: arrayAppendReducer, default: () => [] }),
  toolPlan: Annotation({ reducer: replaceReducer, default: () => [] }),
  toolResults: Annotation({ reducer: mergeObjectReducer, default: () => ({}) }),
  toolExecutionCount: Annotation({ reducer: (c, u) => (typeof u === "number" ? u : (c || 0)), default: () => 0 }),
  maxToolCalls: Annotation({ reducer: replaceReducer, default: () => 5 }),

  // Evidence context
  retrievedEvidence: Annotation({ reducer: replaceReducer, default: () => [] }),
  hasSufficientEvidence: Annotation({ reducer: replaceReducer, default: () => false }),
  evidenceSource: Annotation({ reducer: replaceReducer, default: () => "none" }), // "vector" | "keyword" | "tool" | "none"
  preparedContext: Annotation({ reducer: replaceReducer, default: () => "" }),

  // Generated response & validation
  draftAnswer: Annotation({ reducer: replaceReducer, default: () => "" }),
  answer: Annotation({ reducer: replaceReducer, default: () => "" }),
  grounded: Annotation({ reducer: replaceReducer, default: () => false }),
  confidence: Annotation({ reducer: replaceReducer, default: () => 0.0 }),
  relevantClauseIds: Annotation({ reducer: replaceReducer, default: () => [] }),
  mappedEvidence: Annotation({ reducer: replaceReducer, default: () => [] }),
  evidenceToValidate: Annotation({ reducer: replaceReducer, default: () => [] }),
  available: Annotation({ reducer: replaceReducer, default: () => true }),
  reason: Annotation({ reducer: replaceReducer, default: () => null }),

  // NLI verification
  nliValidation: Annotation({
    reducer: replaceReducer,
    default: () => ({
      status: "unavailable",
      label: null,
      scores: null,
      bestClauseId: null,
      clauseEvaluations: null,
      compositeEvaluation: null,
      reason: null
    })
  }),

  // Agent metadata
  agentMetadata: Annotation({ reducer: replaceReducer, default: () => null }),

  // Graph execution status & error shielding
  status: Annotation({ reducer: replaceReducer, default: () => "initialized" }),
  error: Annotation({ reducer: replaceReducer, default: () => null }),

  // Final response envelope matching existing API contract
  finalResponse: Annotation({ reducer: replaceReducer, default: () => null })
});

// Alias for semantic clarity
export const AgentGraphAnnotation = QaGraphAnnotation;
