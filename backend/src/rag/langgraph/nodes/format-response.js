/**
 * Node 9: Format Response for PrismClause ToS Analysis Agent.
 *
 * Formats the final Q&A output object matching the exact existing
 * JSON response contract expected by the Chrome extension, web frontend,
 * and automated test suites, enriched with agent execution metadata.
 */

/**
 * Strips verbose internal details from toolResults for clean client delivery.
 *
 * @param {Object} toolResults
 * @returns {Object}
 */
function sanitizeToolResults(toolResults = {}) {
  const sanitized = {};
  for (const [key, val] of Object.entries(toolResults || {})) {
    if (!val) continue;
    if (key === "search_clauses") {
      sanitized[key] = {
        success: val.success,
        retrievedCount: val.retrievedCount || val.clauses?.length || 0,
        source: val.source || "vector"
      };
    } else if (key === "analyze_risk") {
      sanitized[key] = {
        success: val.success,
        overallRiskLevel: val.overallRiskLevel || "NONE",
        findingCount: val.findingCount || 0,
        severityBreakdown: val.severityBreakdown || {}
      };
    } else if (key === "explain_clause") {
      sanitized[key] = {
        success: val.success,
        clauseId: val.clauseId,
        takeaway: val.practicalTakeaway || ""
      };
    } else if (key === "get_document_summary") {
      sanitized[key] = {
        success: val.success,
        totalClauses: val.totalClauses,
        readabilityScore: val.readabilityScore,
        summary: val.summary
      };
    } else if (key === "compare_versions") {
      sanitized[key] = {
        success: val.success,
        riskDelta: val.riskDelta,
        diffSummary: val.diffSummary
      };
    } else if (key === "verify_answer") {
      sanitized[key] = {
        success: val.success,
        status: val.status
      };
    } else {
      sanitized[key] = { success: Boolean(val.success) };
    }
  }
  return sanitized;
}

/**
 * Formats final Q&A response payload.
 *
 * @param {Object} state - Current QaGraphState
 * @returns {Partial<Object>} State updates with finalResponse
 */
export async function formatResponseNode(state) {
  try {
    const isSuccess = !state.error;
    const answerText = state.answer
      ? String(state.answer).trim()
      : state.error
        ? String(state.error)
        : "No answer provided.";

    const agentMeta = {
      intent: state.intent || "QUESTION_ANSWERING",
      intentConfidence: typeof state.intentConfidence === "number" ? state.intentConfidence : 1.0,
      selectedTools: Array.isArray(state.selectedTools) ? state.selectedTools : [],
      toolExecutions: typeof state.toolExecutionCount === "number" ? state.toolExecutionCount : 0,
      toolResults: sanitizeToolResults(state.toolResults),
      verificationStatus: state.nliValidation?.status || "unavailable"
    };

    const responsePayload = {
      success: isSuccess,
      qa: {
        question: state.question || state.rawQuestion || "",
        answer: answerText,
        evidence: Array.isArray(state.mappedEvidence) ? state.mappedEvidence : [],
        grounded: Boolean(state.grounded),
        confidence: typeof state.confidence === "number" ? state.confidence : 0.0,
        available: typeof state.available === "boolean" ? state.available : (state.error ? false : true),
        reason: state.reason || state.error || null,
        nliValidation: state.nliValidation || {
          status: "unavailable",
          label: null,
          scores: null,
          bestClauseId: null,
          clauseEvaluations: null,
          compositeEvaluation: null,
          reason: null
        },
        documentLabel: state.documentLabel || "Terms of Service",
        agent: agentMeta
      }
    };

    return {
      agentMetadata: agentMeta,
      finalResponse: responsePayload,
      status: isSuccess ? "completed" : "error_completed"
    };
  } catch (err) {
    return {
      finalResponse: {
        success: true,
        qa: {
          question: state.question || "",
          answer: state.answer || "No answer provided.",
          evidence: Array.isArray(state.mappedEvidence) ? state.mappedEvidence : [],
          grounded: Boolean(state.grounded),
          confidence: typeof state.confidence === "number" ? state.confidence : 0.0,
          available: true,
          reason: err?.message || "formatting_recovered",
          nliValidation: state.nliValidation || {
            status: "unavailable",
            label: null,
            scores: null,
            bestClauseId: null,
            clauseEvaluations: null,
            compositeEvaluation: null,
            reason: "formatting_recovered"
          },
          documentLabel: state.documentLabel || "Terms of Service",
          agent: {
            intent: state.intent || "QUESTION_ANSWERING",
            selectedTools: state.selectedTools || [],
            toolExecutions: state.toolExecutionCount || 0,
            verificationStatus: "unavailable"
          }
        }
      },
      status: "error_completed"
    };
  }
}
