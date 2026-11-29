/**
 * Node 2: Classify Intent for PrismClause ToS Analysis Agent.
 *
 * Intelligently determines the user's inquiry intent to guide tool selection
 * and agent reasoning without unnecessary latency.
 */

export const INTENT_TYPES = {
  RISK_ASSESSMENT: "RISK_ASSESSMENT",
  CLAUSE_EXPLANATION: "CLAUSE_EXPLANATION",
  DOCUMENT_SUMMARY: "DOCUMENT_SUMMARY",
  VERSION_COMPARISON: "VERSION_COMPARISON",
  QUESTION_ANSWERING: "QUESTION_ANSWERING"
};

const SUMMARY_PATTERNS = [
  /\b(?:summarize|summary|overview|tldr|tl;dr|high-level\s+view|breakdown\s+of\s+(?:this\s+)?(?:document|policy|terms))\b/i,
  /\bwhat\s+(?:is|are)\s+this\s+(?:document|agreement|policy)\s+(?:about|saying)\b/i
];

const RISK_PATTERNS = [
  /\b(?:red\s*flags?|risks?|dangerous|worst\s+terms?|catches?|what\s+should\s+i\s+watch\s+out\s+for|what\s+rights?\s+do\s+i\s+(?:lose|surrender|give\s+up))\b/i,
  /\b(?:is\s+(?:this|it)\s+safe|should\s+i\s+sign|should\s+i\s+agree|sketchy|predatory|hazard)\b/i,
  /\b(?:risk\s+assessment|risk\s+analysis|evaluate\s+risks?)\b/i
];

const EXPLAIN_PATTERNS = [
  /\b(?:explain\s+(?:clause|section|provision|paragraph)\s*[\w.-]+)\b/i,
  /\b(?:what\s+does\s+(?:clause|section)\s*[\w.-]+\s+mean)\b/i,
  /\b(?:explain\s+(?:the\s+)?(?:arbitration|refund|cancellation|data|liability|governing\s+law)\s+(?:clause|section|terms?))\b/i,
  /\b(?:break\s+down|clarify|interpret)\s+(?:clause|provision|section)\b/i
];

const COMPARE_PATTERNS = [
  /\b(?:compare|comparison|diff|what\s+changed|differences?\s+between)\b/i,
  /\b(?:version\s*1\s*(?:vs\.?|and)\s*version\s*2|v1\s*vs\.?\s*v2|old\s*(?:terms|policy|clause)\s*(?:vs\.?|and)\s*new)\b/i
];

/**
 * Classifies the intent of the incoming user question.
 *
 * @param {Object} state - Current agent graph state
 * @returns {Promise<Partial<Object>>} State updates
 */
export async function classifyIntentNode(state) {
  if (state.error || !state.question) {
    return {
      intent: INTENT_TYPES.QUESTION_ANSWERING,
      intentConfidence: 0.0,
      status: "intent_classification_skipped"
    };
  }

  const q = String(state.question || "").trim();

  // 1. Version Comparison Check
  if (COMPARE_PATTERNS.some((pat) => pat.test(q))) {
    return {
      intent: INTENT_TYPES.VERSION_COMPARISON,
      intentConfidence: 0.95,
      intentReasoning: "User query explicitly requested a comparison or diff between versions/clauses.",
      status: "intent_classified"
    };
  }

  // 2. Document Summary Check
  if (SUMMARY_PATTERNS.some((pat) => pat.test(q))) {
    return {
      intent: INTENT_TYPES.DOCUMENT_SUMMARY,
      intentConfidence: 0.93,
      intentReasoning: "User query requested an overall summary, overview, or TLDR of the document.",
      status: "intent_classified"
    };
  }

  // 3. Clause Explanation Check
  if (EXPLAIN_PATTERNS.some((pat) => pat.test(q))) {
    return {
      intent: INTENT_TYPES.CLAUSE_EXPLANATION,
      intentConfidence: 0.94,
      intentReasoning: "User query requested a detailed, beginner-friendly explanation of a specific clause or section.",
      status: "intent_classified"
    };
  }

  // 4. Overall Risk Assessment Check
  if (RISK_PATTERNS.some((pat) => pat.test(q))) {
    return {
      intent: INTENT_TYPES.RISK_ASSESSMENT,
      intentConfidence: 0.92,
      intentReasoning: "User query asked to detect red flags, evaluate risks, or identify surrendered rights.",
      status: "intent_classified"
    };
  }

  // 5. Default: Factual or Specific Question Answering
  return {
    intent: INTENT_TYPES.QUESTION_ANSWERING,
    intentConfidence: 0.9,
    intentReasoning: "User query is a specific factual or policy question requiring targeted evidence retrieval.",
    status: "intent_classified"
  };
}
