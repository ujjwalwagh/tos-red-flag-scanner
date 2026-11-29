/**
 * Node 5: Prepare Context & Evidence for PrismClause ToS Analysis Agent.
 *
 * Integrates evidence retrieved from search_clauses (or fallback vector/lexical retrieval),
 * expands hits with sibling clauses and exception triggers (expandEvidenceWithExceptions),
 * incorporates findings from agent tools (analyze_risk, explain_clause, get_document_summary),
 * and assesses whether sufficient evidence exists for answering.
 */

import { expandEvidenceWithExceptions } from "../../../api/controllers/analyze.controller.js";

/**
 * Fallback lexical retrieval scoring when vector service is absent or in test mode.
 * Combines substantive query term matching, stop-word filtering, and operational
 * procedure intent boosts (cancellation, refunds, dispute resolution, privacy rights).
 *
 * @param {string} question
 * @param {Array<Object>} clauses
 * @returns {Array<Object>}
 */
export function defaultLexicalRetriever(question, clauses) {
  if (!Array.isArray(clauses) || clauses.length === 0) return [];

  const STOP_WORDS = new Set([
    "a", "an", "the", "and", "or", "of", "to", "in", "on", "at", "for", "with",
    "from", "by", "is", "are", "was", "were", "be", "been", "being",
    "can", "could", "may", "might", "will", "would", "shall", "should", "must",
    "do", "does", "did", "have", "has", "had", "how", "what", "when", "where",
    "who", "why", "which", "this", "that", "these", "those", "my", "your", "our",
    "their", "his", "her", "its", "i", "you", "we", "they", "it"
  ]);

  const allTerms = String(question || "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);

  if (allTerms.length === 0) {
    return clauses.slice(0, 5).map((c, idx) => ({
      clauseId: String(c.clauseId || c.clause_id || `clause_${idx + 1}`),
      text: String(c.text || "").slice(0, 1500).trim(),
      section: String(c.section || "").trim()
    }));
  }

  const substantiveTerms = allTerms.filter((t) => !STOP_WORDS.has(t));
  const queryTerms = substantiveTerms.length > 0 ? substantiveTerms : allTerms;

  const isCancelQuery = /\b(cancel|cancellation|terminate|termination|unsubscribe)\b/i.test(question);
  const isRefundQuery = /\b(refund|money back|reimburse)\b/i.test(question);
  const isDisputeQuery = /\b(arbitrat|court|dispute|sue|class action)\b/i.test(question);
  const isPrivacyQuery = /\b(privacy|personal data|share data|sell data|delete data|erasure)\b/i.test(question);

  const OPERATIONAL_CANCEL_REGEX = /\b(?:you\s+may\s+cancel|how\s+to\s+cancel|cancel\s+(?:your\s+)?(?:paid\s+)?subscription|cancel\s+(?:at\s+any\s+time|anytime)|cancel\s+(?:your\s+)?account|unsubscrib(?:e|ing)|cancellation\s+(?:will\s+take\s+effect|takes\s+effect|procedure|policy)|prompts\s+on\s+the\s+account\s+page|account\s+settings|customer\s+support\s+team\s+here\s+for\s+instructions\s+on\s+how\s+to\s+cancel)\b/i;
  const OPERATIONAL_REFUND_REGEX = /\b(?:how\s+to\s+request\s+a\s+refund|refund\s+eligib|refund\s+policy|no\s+refunds?|non-refundable)\b/i;
  const OPERATIONAL_DISPUTE_REGEX = /\b(?:binding\s+individual\s+arbitration|dispute\s+resolution|class\s+action\s+waiver)\b/i;
  const OPERATIONAL_PRIVACY_REGEX = /\b(?:request\s+(?:data\s+)?deletion|right\s+to\s+eras(?:e|ure)|we\s+do\s+not\s+sell|opt-?out)\b/i;

  const scored = clauses.map((c, originalIdx) => {
    const textLower = String(c.text || "").toLowerCase();
    const secLower = String(c.section || "").toLowerCase();

    let score = 0;
    let matchedTerms = 0;

    for (const term of queryTerms) {
      const inText = textLower.includes(term);
      const inSec = secLower.includes(term);
      if (inText || inSec) {
        matchedTerms += 1;
        score += inText ? 2 : 0;
        score += inSec ? 3 : 0;
      }
    }

    if (queryTerms.length > 1 && matchedTerms === queryTerms.length) {
      score += 4;
    }

    if (isCancelQuery) {
      if (OPERATIONAL_CANCEL_REGEX.test(textLower) || OPERATIONAL_CANCEL_REGEX.test(secLower)) {
        score += 10;
      }
      if (secLower.includes("cancel") || secLower.includes("cancellation")) {
        score += 6;
      } else if (secLower.includes("payment") || secLower.includes("billing") || secLower.includes("renewal")) {
        score += 2;
      }
    } else if (isRefundQuery) {
      if (OPERATIONAL_REFUND_REGEX.test(textLower) || OPERATIONAL_REFUND_REGEX.test(secLower)) {
        score += 10;
      }
      if (secLower.includes("refund")) {
        score += 6;
      }
    } else if (isDisputeQuery) {
      if (OPERATIONAL_DISPUTE_REGEX.test(textLower) || OPERATIONAL_DISPUTE_REGEX.test(secLower)) {
        score += 10;
      }
      if (secLower.includes("arbitrat") || secLower.includes("dispute")) {
        score += 6;
      }
    } else if (isPrivacyQuery) {
      if (OPERATIONAL_PRIVACY_REGEX.test(textLower) || OPERATIONAL_PRIVACY_REGEX.test(secLower)) {
        score += 10;
      }
      if (secLower.includes("privacy") || secLower.includes("data") || secLower.includes("rights")) {
        score += 6;
      }
    }

    return { clause: c, originalIdx, score };
  });

  scored.sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx);

  return scored.slice(0, 8).map(({ clause: c }, idx) => ({
    clauseId: String(c.clauseId || c.clause_id || `clause_${idx + 1}`),
    text: String(c.text || "").slice(0, 1500).trim(),
    section: String(c.section || "").trim()
  }));
}

/**
 * Builds a structured textual context incorporating evidence and tool findings.
 *
 * @param {Array<Object>} evidenceList
 * @param {Object} toolResults
 * @returns {string}
 */
export function formatPreparedContext(evidenceList = [], toolResults = {}) {
  const parts = [];

  // 1. Tool Insights: Risk Analysis
  if (toolResults?.analyze_risk?.success && Array.isArray(toolResults.analyze_risk.findings)) {
    const findings = toolResults.analyze_risk.findings;
    if (findings.length > 0) {
      parts.push("=== DETECTED LEGAL RISK FINDINGS (RULE ENGINE) ===");
      for (const f of findings.slice(0, 5)) {
        parts.push(`- [${f.severity}] ${f.title} (Clause: ${f.clauseId}): ${f.explanation}`);
      }
      parts.push("");
    }
  }

  // 2. Tool Insights: Clause Explanation
  if (toolResults?.explain_clause?.success) {
    const exp = toolResults.explain_clause;
    parts.push(`=== CLAUSE BREAKDOWN FOR ${exp.clauseId} ===`);
    parts.push(`Plain English: ${exp.plainEnglishExplanation}`);
    parts.push(`Takeaway: ${exp.practicalTakeaway}`);
    parts.push("");
  }

  // 3. Tool Insights: Document Summary
  if (toolResults?.get_document_summary?.success) {
    const sum = toolResults.get_document_summary;
    parts.push("=== DOCUMENT OVERVIEW ===");
    parts.push(sum.summary);
    parts.push("");
  }

  // 4. Primary Contract Evidence Clauses
  if (Array.isArray(evidenceList) && evidenceList.length > 0) {
    parts.push("=== PRIMARY CONTRACTUAL EVIDENCE ===");
    for (const c of evidenceList) {
      const cid = c.clauseId || c.clause_id || "clause";
      const sec = c.section ? ` [Section: ${c.section}]` : "";
      parts.push(`[Clause ID: ${cid}]${sec}:\n"""\n${String(c.text || "").trim()}\n"""\n`);
    }
  }

  return parts.join("\n").trim();
}

/**
 * Prepares evidence context for downstream answering.
 *
 * @param {Object} [options={}]
 * @param {Function} [options.retriever] - Optional async retrieval function: (question, clauses) => Promise<Array>
 * @returns {Function} LangGraph node function
 */
export function createPrepareContextNode(options = {}) {
  const customRetriever = options.retriever || null;

  return async function prepareContextNode(state) {
    if (state.error || !state.question || !Array.isArray(state.clauses) || state.clauses.length === 0) {
      return {
        retrievedEvidence: [],
        hasSufficientEvidence: false,
        preparedContext: "",
        status: state.error ? "error" : "context_prepared"
      };
    }

    let stage1Hits = [];
    let evidenceSource = "keyword";
    let expanded = [];

    // Check if search_clauses tool has already executed in this workflow
    const searchToolExecuted = Boolean(state.toolResults && "search_clauses" in state.toolResults);

    if (searchToolExecuted) {
      // Evidence was already retrieved and expanded by search_clauses tool
      stage1Hits = Array.isArray(state.retrievedEvidence) ? state.retrievedEvidence : [];
      evidenceSource = "tool_search_clauses";
      // Avoid duplicate exception expansion: search_clauses already ran expandEvidenceWithExceptions
      expanded = stage1Hits;
    } else if (Array.isArray(state.retrievedEvidence) && state.retrievedEvidence.length > 0) {
      stage1Hits = state.retrievedEvidence;
      evidenceSource = "pre_retrieved";
      expanded = expandEvidenceWithExceptions(stage1Hits, state.clauses, state.question);
    } else if (typeof customRetriever === "function") {
      try {
        stage1Hits = await customRetriever(state.question, state.clauses);
        evidenceSource = "custom_retriever";
      } catch {
        stage1Hits = defaultLexicalRetriever(state.question, state.clauses);
        evidenceSource = "keyword_fallback";
      }
      expanded = expandEvidenceWithExceptions(stage1Hits, state.clauses, state.question);
    } else {
      stage1Hits = defaultLexicalRetriever(state.question, state.clauses);
      expanded = expandEvidenceWithExceptions(stage1Hits, state.clauses, state.question);
    }

    const hasSufficient = Array.isArray(expanded) && expanded.length > 0;
    const preparedContext = formatPreparedContext(expanded, state.toolResults || {});

    return {
      retrievedEvidence: expanded,
      hasSufficientEvidence: hasSufficient,
      evidenceSource,
      preparedContext,
      status: "context_prepared"
    };
  };
}

/**
 * Pre-configured default prepareContextNode.
 */
export const defaultPrepareContextNode = createPrepareContextNode();
