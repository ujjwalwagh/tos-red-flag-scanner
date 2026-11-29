/**
 * Node 3: Agent Reasoning and Tool Selection for PrismClause ToS Analysis Agent.
 *
 * Dynamically reasons about the user inquiry, intent, and available document context
 * to select the minimal, optimal toolset required to answer the question reliably.
 */

import { INTENT_TYPES } from "./classify-intent.js";

const HIGH_RISK_DOMAINS_REGEX = /\b(arbitrat|class action|refund|money back|cancel|cancellation|renew|auto-renew|data|privacy|tracking|share|sell|personal info|terminate|termination|suspend|liability|indemnif|governing law|jurisdiction|unilateral|modify|change terms)\b/i;

/**
 * Extracts a clause identifier if explicitly referenced in the user question.
 *
 * @param {string} question
 * @returns {string|null}
 */
export function extractReferencedClauseId(question = "") {
  const match = question.match(/\b(?:clause|section|provision|paragraph)\s*#?([a-zA-Z0-9_.-]+)\b/i);
  if (match && match[1]) {
    const raw = match[1].toLowerCase();
    if (raw.startsWith("clause_") || raw.startsWith("c_")) {
      return raw;
    }
    if (/^\d+$/.test(raw)) {
      return `clause_${raw}`;
    }
    return raw;
  }
  return null;
}

/**
 * Creates the reasonAndSelectToolsNode with optional custom selector for testing.
 *
 * @param {Object} [options={}]
 * @param {Function} [options.toolSelector] - Optional custom planner: (state) => Promise<Array<Object>>
 * @returns {Function} LangGraph node function
 */
export function createReasonAndSelectToolsNode(options = {}) {
  const customSelector = options.toolSelector || null;

  return async function reasonAndSelectToolsNode(state) {
    if (state.error) {
      return { status: "tool_selection_skipped" };
    }

    const currentCount = state.toolExecutionCount || 0;
    const maxCalls = state.maxToolCalls || 5;

    // Safety guard: prevent infinite tool loops
    if (currentCount >= maxCalls) {
      return {
        selectedTools: [],
        toolPlan: [],
        status: "max_tools_reached"
      };
    }

    if (typeof customSelector === "function") {
      try {
        const customPlan = await customSelector(state);
        if (Array.isArray(customPlan)) {
          return {
            selectedTools: customPlan.map((p) => p.toolName).filter(Boolean),
            toolPlan: customPlan,
            status: "tools_selected"
          };
        }
      } catch {
        // Fall back to deterministic reasoning below
      }
    }

    const intent = state.intent || INTENT_TYPES.QUESTION_ANSWERING;
    const q = String(state.question || "").trim();
    const plan = [];

    switch (intent) {
      case INTENT_TYPES.DOCUMENT_SUMMARY: {
        plan.push({
          tool: "get_document_summary",
          toolName: "get_document_summary",
          args: { detailLevel: "brief" }
        });
        break;
      }

      case INTENT_TYPES.RISK_ASSESSMENT: {
        plan.push({
          tool: "search_clauses",
          toolName: "search_clauses",
          args: { query: q, topK: 6 }
        });
        plan.push({
          tool: "analyze_risk",
          toolName: "analyze_risk",
          args: {}
        });
        break;
      }

      case INTENT_TYPES.CLAUSE_EXPLANATION: {
        const referencedId = extractReferencedClauseId(q);
        plan.push({
          tool: "search_clauses",
          toolName: "search_clauses",
          args: { query: q, topK: 5 }
        });
        plan.push({
          tool: "explain_clause",
          toolName: "explain_clause",
          args: {
            clauseId: referencedId || "clause_1"
          }
        });
        break;
      }

      case INTENT_TYPES.VERSION_COMPARISON: {
        plan.push({
          tool: "compare_versions",
          toolName: "compare_versions",
          args: {
            oldText: state.policyText || (state.clauses?.[0]?.text ?? ""),
            newText: q
          }
        });
        break;
      }

      case INTENT_TYPES.QUESTION_ANSWERING:
      default: {
        // Search clauses is primary
        plan.push({
          tool: "search_clauses",
          toolName: "search_clauses",
          args: { query: q, topK: 5 }
        });

        // If the question explicitly pertains to a high-risk consumer protection domain,
        // also plan risk analysis so the agent has structured risk data alongside raw text
        if (HIGH_RISK_DOMAINS_REGEX.test(q)) {
          plan.push({
            toolName: "analyze_risk",
            args: {}
          });
        }
        break;
      }
    }

    // Filter plan to available budget
    const remainingBudget = Math.max(0, maxCalls - currentCount);
    const boundedPlan = plan.slice(0, remainingBudget);

    return {
      selectedTools: boundedPlan.map((p) => p.toolName),
      toolPlan: boundedPlan,
      status: "tools_selected"
    };
  };
}

/**
 * Pre-configured default reasonAndSelectToolsNode.
 */
export const defaultReasonAndSelectToolsNode = createReasonAndSelectToolsNode();
