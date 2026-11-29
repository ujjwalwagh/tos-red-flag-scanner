/**
 * LangChain Tool Definitions for PrismClause ToS Analysis Agent.
 *
 * Implements reusable LangChain tools wrapping existing project capabilities:
 * 1. search_clauses: Semantic vector search + lexical fallback + exception expansion.
 * 2. analyze_risk: Deterministic 14-category legal risk heuristics and severity classification.
 * 3. explain_clause: Beginner-friendly plain-English clause breakdown with practical takeaways.
 * 4. get_document_summary: High-level document overview, clause count, and readability index.
 * 5. compare_versions: LCS word-level redline diffing and directional risk trajectory between versions.
 * 6. verify_answer: Factual entailment verification against source clauses via DeBERTa NLI.
 */

import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { analyzeSegment } from "../../analysis/rule-engine/clause-analyzer.js";
import { RULE_DEFINITIONS } from "../../analysis/rule-engine/rule-definitions.js";
import { computeReadability } from "../../analysis/semantic/readability.js";
import { computeWordDiff } from "../../negotiation/redline-differ.js";
import { expandEvidenceWithExceptions } from "../../api/controllers/analyze.controller.js";
import { defaultLexicalRetriever } from "../langgraph/nodes/prepare-context.js";

/**
 * Creates the search_clauses LangChain tool.
 *
 * @param {Object} context - Execution context containing clauses and optional retriever
 * @returns {import("@langchain/core/tools").StructuredTool}
 */
export function createSearchClausesTool(context = {}) {
  return tool(
    async ({ query, topK = 5 }) => {
      if (!query || typeof query !== "string" || !query.trim()) {
        return {
          success: false,
          error: "A non-empty search query is required.",
          retrievedCount: 0,
          clauses: []
        };
      }

      const cleanQuery = query.trim();
      const limit = Math.max(1, Math.min(10, Number(topK) || 5));
      const availableClauses = Array.isArray(context.clauses) ? context.clauses : [];

      if (availableClauses.length === 0) {
        return {
          success: false,
          error: "No document clauses are available in the current context.",
          retrievedCount: 0,
          clauses: []
        };
      }

      let stage1Hits = [];
      let source = "lexical";

      if (typeof context.retriever === "function") {
        try {
          stage1Hits = await context.retriever(cleanQuery, availableClauses);
          source = "vector_retriever";
        } catch {
          stage1Hits = defaultLexicalRetriever(cleanQuery, availableClauses);
          source = "lexical_fallback";
        }
      } else {
        stage1Hits = defaultLexicalRetriever(cleanQuery, availableClauses);
      }

      const expanded = expandEvidenceWithExceptions(stage1Hits, availableClauses, cleanQuery).slice(0, limit);

      return {
        success: true,
        query: cleanQuery,
        source,
        retrievedCount: expanded.length,
        clauses: expanded.map((c, idx) => ({
          clauseId: String(c.clauseId || c.clause_id || `clause_${idx + 1}`),
          text: String(c.text || "").slice(0, 1500).trim(),
          section: String(c.section || "").trim(),
          similarityScore: typeof c.similarityScore === "number" ? c.similarityScore : null
        }))
      };
    },
    {
      name: "search_clauses",
      description:
        "Search the uploaded Terms of Service for clauses relevant to a legal topic, query, or question using semantic and lexical retrieval.",
      schema: z.object({
        query: z.string().describe("The legal concept, topic, or question to search for (e.g., 'refund policy', 'arbitration', 'data sharing')"),
        topK: z.number().optional().default(5).describe("Maximum number of relevant clauses to return (1 to 10)")
      })
    }
  );
}

/**
 * Creates the analyze_risk LangChain tool.
 *
 * @param {Object} context - Execution context
 * @returns {import("@langchain/core/tools").StructuredTool}
 */
export function createAnalyzeRiskTool(context = {}) {
  return tool(
    async ({ clauseIds, categories }) => {
      let targetClauses = Array.isArray(context.clauses) ? context.clauses : [];

      if (Array.isArray(clauseIds) && clauseIds.length > 0) {
        const idSet = new Set(clauseIds.map(String));
        targetClauses = targetClauses.filter((c) => idSet.has(String(c.clauseId || c.clause_id)));
      } else if (Array.isArray(context.retrievedEvidence) && context.retrievedEvidence.length > 0) {
        targetClauses = context.retrievedEvidence;
      }

      if (targetClauses.length === 0) {
        return {
          success: false,
          error: "No clauses available to analyze.",
          findingCount: 0,
          findings: []
        };
      }

      const findings = [];
      for (const clause of targetClauses) {
        const segmentText = typeof clause === "string" ? clause : String(clause.text || "");
        if (!segmentText.trim()) continue;

        const clauseFindings = analyzeSegment({
          text: segmentText,
          clauseId: String(clause.clauseId || clause.clause_id || "")
        });
        findings.push(...clauseFindings);
      }

      let filteredFindings = findings;
      if (Array.isArray(categories) && categories.length > 0) {
        const catSet = new Set(categories.map((c) => String(c).toUpperCase().trim()));
        filteredFindings = findings.filter(
          (f) => catSet.has(String(f.categoryId || "").toUpperCase()) || catSet.has(String(f.category || "").toUpperCase())
        );
      }

      const high = filteredFindings.filter((f) => f.severity === "HIGH").length;
      const medium = filteredFindings.filter((f) => f.severity === "MEDIUM").length;
      const low = filteredFindings.filter((f) => f.severity === "LOW" || f.severity === "INFO").length;

      return {
        success: true,
        analyzedClauseCount: targetClauses.length,
        findingCount: filteredFindings.length,
        overallRiskLevel: high > 0 ? "HIGH" : medium > 0 ? "MEDIUM" : low > 0 ? "LOW" : "NONE",
        severityBreakdown: { high, medium, low },
        findings: filteredFindings.slice(0, 15).map((f) => ({
          id: f.id,
          title: f.title,
          categoryId: f.categoryId,
          category: f.category,
          severity: f.severity,
          confidence: f.confidence,
          clauseId: f.clauseId,
          explanation: f.explanation,
          evidence: f.evidence
        }))
      };
    },
    {
      name: "analyze_risk",
      description:
        "Run the 14-category deterministic legal risk analysis engine on document clauses to detect legal red flags, severity ratings, and evidence.",
      schema: z.object({
        clauseIds: z
          .array(z.string())
          .optional()
          .describe("Optional specific clause IDs to evaluate. If omitted, evaluates all retrieved or document clauses."),
        categories: z
          .array(z.string())
          .optional()
          .describe("Optional list of specific legal categories to filter for (e.g., 'ARBITRATION', 'AUTO_RENEWAL', 'PRIVACY_DATA_SHARING')")
      })
    }
  );
}

/**
 * Creates the explain_clause LangChain tool.
 *
 * @param {Object} context - Execution context
 * @returns {import("@langchain/core/tools").StructuredTool}
 */
export function createExplainClauseTool(context = {}) {
  return tool(
    async ({ clauseId, clauseText }) => {
      let text = typeof clauseText === "string" ? clauseText.trim() : "";
      let foundClause = null;

      if (!text && Array.isArray(context.clauses)) {
        foundClause = context.clauses.find((c) => String(c.clauseId || c.clause_id) === String(clauseId));
        if (foundClause) text = String(foundClause.text || "").trim();
      }

      if (!text && Array.isArray(context.retrievedEvidence)) {
        foundClause = context.retrievedEvidence.find((c) => String(c.clauseId || c.clause_id) === String(clauseId));
        if (foundClause) text = String(foundClause.text || "").trim();
      }

      if (!text) {
        return {
          success: false,
          error: `Clause with ID "${clauseId}" was not found in the uploaded document.`,
          clauseId
        };
      }

      const findings = analyzeSegment({ text, clauseId });

      let explanationText = "";
      if (findings.length > 0) {
        explanationText = findings.map((f) => `${f.title}: ${f.explanation}`).join(" ");
      } else {
        explanationText =
          "This provision establishes standard operational or administrative terms. No high-risk red flags were triggered under standard consumer protection rules.";
      }

      const hasHighRisk = findings.some((f) => f.severity === "HIGH");

      return {
        success: true,
        clauseId: String(clauseId),
        clauseText: text.slice(0, 1000),
        detectedRiskCount: findings.length,
        risks: findings.map((f) => ({
          title: f.title,
          category: f.category,
          severity: f.severity
        })),
        plainEnglishExplanation: explanationText,
        practicalTakeaway: hasHighRisk
          ? "Caution: This clause substantially limits your legal rights or imposes one-sided obligations."
          : "Standard provision: Common commercial term without severe legal restrictions."
      };
    },
    {
      name: "explain_clause",
      description:
        "Explain a specific contractual clause in simple, plain English detailing its practical meaning, obligations, and consumer impact.",
      schema: z.object({
        clauseId: z.string().describe("The ID of the clause to explain (e.g., 'clause_1', 'clause_54')"),
        clauseText: z.string().optional().describe("Optional raw text of the clause if not indexed by ID")
      })
    }
  );
}

/**
 * Creates the get_document_summary LangChain tool.
 *
 * @param {Object} context - Execution context
 * @returns {import("@langchain/core/tools").StructuredTool}
 */
export function createGetDocumentSummaryTool(context = {}) {
  return tool(
    async () => {
      const clauses = Array.isArray(context.clauses) ? context.clauses : [];
      const fullText =
        context.policyText ||
        clauses
          .map((c) => (typeof c === "string" ? c : String(c.text || "")))
          .join("\n\n");

      const readability = computeReadability(fullText);

      // Analyze a sample of clauses for risk category prevalence
      const sample = clauses.slice(0, 80);
      const findings = [];
      for (const c of sample) {
        findings.push(...analyzeSegment(c));
      }

      const categoryCounts = {};
      for (const f of findings) {
        const cat = f.categoryId || f.category || "OTHER";
        categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      }

      const dominantCategories = Object.entries(categoryCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([cat, count]) => ({ category: cat, occurrences: count }));

      const highRiskCount = findings.filter((f) => f.severity === "HIGH").length;

      return {
        success: true,
        documentLabel: context.documentLabel || "Terms of Service",
        totalClauses: clauses.length,
        wordCount: readability?.metrics?.wordCount || 0,
        readabilityScore: readability?.score ?? 50,
        readabilityLevel: readability?.level || "moderate",
        readabilityWarning: readability?.warning || "",
        highRiskFindingsSample: highRiskCount,
        dominantRiskCategories: dominantCategories,
        summary: `Document contains ${clauses.length} parsed clauses. The readability complexity score is ${readability?.score ?? 50}/100 (${readability?.level || "moderate"}). Sampled analysis identified ${highRiskCount} high-risk provisions across key domains: ${dominantCategories.map((c) => c.category).join(", ") || "standard provisions"}.`
      };
    },
    {
      name: "get_document_summary",
      description:
        "Retrieve an overall summary and legal complexity profile of the uploaded Terms of Service, including clause counts, readability score, and dominant risk areas.",
      schema: z.object({
        detailLevel: z.enum(["brief", "detailed"]).optional().default("brief").describe("Level of detail for summary")
      })
    }
  );
}

/**
 * Creates the compare_versions LangChain tool.
 *
 * @returns {import("@langchain/core/tools").StructuredTool}
 */
export function createCompareVersionsTool() {
  return tool(
    async ({ oldText, newText }) => {
      if (typeof oldText !== "string" || typeof newText !== "string") {
        return {
          success: false,
          error: "Both oldText and newText strings must be provided for comparison."
        };
      }

      const wordDiff = computeWordDiff(oldText, newText);
      const oldFindings = analyzeSegment({ text: oldText });
      const newFindings = analyzeSegment({ text: newText });

      let riskDelta = "NEUTRAL";
      if (
        newFindings.length > oldFindings.length ||
        newFindings.some((nf) => nf.severity === "HIGH" && !oldFindings.some((of) => of.id === nf.id))
      ) {
        riskDelta = "INCREASED_RISK";
      } else if (newFindings.length < oldFindings.length) {
        riskDelta = "DECREASED_RISK";
      }

      return {
        success: true,
        hasChanges: oldText.trim() !== newText.trim(),
        stats: wordDiff.stats || {
          wordsAdded: 0,
          wordsRemoved: 0,
          wordsUnchanged: 0
        },
        riskDelta,
        previousRiskCount: oldFindings.length,
        revisedRiskCount: newFindings.length,
        diffSummary: `Comparison: +${wordDiff.stats?.wordsAdded || 0} words added, -${wordDiff.stats?.wordsRemoved || 0} words removed. Risk trajectory: ${riskDelta}.`
      };
    },
    {
      name: "compare_versions",
      description:
        "Compare two Terms of Service provisions or policy texts to identify word-level additions, deletions, and directional risk trajectory.",
      schema: z.object({
        oldText: z.string().describe("The original or earlier clause/policy text"),
        newText: z.string().describe("The updated or revised clause/policy text")
      })
    }
  );
}

/**
 * Creates the verify_answer LangChain tool.
 *
 * @param {Object} context - Execution context
 * @returns {import("@langchain/core/tools").StructuredTool}
 */
export function createVerifyAnswerTool(context = {}) {
  return tool(
    async ({ answerText, evidenceClauseIds }) => {
      if (!answerText || typeof answerText !== "string" || !answerText.trim()) {
        return {
          success: false,
          error: "answerText must be a non-empty string.",
          status: "unavailable"
        };
      }

      if (!Array.isArray(evidenceClauseIds) || evidenceClauseIds.length === 0) {
        return {
          success: false,
          error: "evidenceClauseIds array is required.",
          status: "unavailable"
        };
      }

      const idSet = new Set(evidenceClauseIds.map(String));
      const allKnown = [...(context.retrievedEvidence || []), ...(context.clauses || [])];
      const matchedEvidence = [];
      const seen = new Set();

      for (const c of allKnown) {
        const cid = String(c.clauseId || c.clause_id);
        if (idSet.has(cid) && !seen.has(cid)) {
          seen.add(cid);
          matchedEvidence.push({
            clauseId: cid,
            text: String(c.text || "").trim(),
            section: String(c.section || "").trim()
          });
        }
      }

      if (matchedEvidence.length === 0) {
        return {
          success: false,
          error: "None of the specified clause IDs matched document evidence.",
          status: "unavailable"
        };
      }

      if (typeof context.nliClient === "function") {
        try {
          const res = await context.nliClient(answerText, matchedEvidence);
          return { success: true, ...res };
        } catch (err) {
          return { success: false, error: err.message, status: "unavailable" };
        }
      } else if (context.nliClient && typeof context.nliClient.validateNli === "function") {
        try {
          const res = await context.nliClient.validateNli(answerText, matchedEvidence);
          return { success: true, ...res };
        } catch (err) {
          return { success: false, error: err.message, status: "unavailable" };
        }
      }

      return {
        success: true,
        status: "unavailable",
        reason: "nli_client_not_configured"
      };
    },
    {
      name: "verify_answer",
      description:
        "Verify whether an answer or claim is factually entailed by specific document clauses using DeBERTa Natural Language Inference.",
      schema: z.object({
        answerText: z.string().describe("The drafted answer text to verify"),
        evidenceClauseIds: z.array(z.string()).describe("List of clause IDs to use as factual premises")
      })
    }
  );
}

/**
 * Creates the complete registry of LangChain tools for the agent.
 *
 * @param {Object} context - Execution context containing clauses, retriever, nliClient, etc.
 * @returns {{ toolMap: Map<string, import("@langchain/core/tools").StructuredTool>, tools: Array<import("@langchain/core/tools").StructuredTool> }}
 */
export function createAgentToolRegistry(context = {}) {
  const searchTool = createSearchClausesTool(context);
  const analyzeRiskTool = createAnalyzeRiskTool(context);
  const explainTool = createExplainClauseTool(context);
  const summaryTool = createGetDocumentSummaryTool(context);
  const compareTool = createCompareVersionsTool();
  const verifyTool = createVerifyAnswerTool(context);

  const tools = [searchTool, analyzeRiskTool, explainTool, summaryTool, compareTool, verifyTool];
  const toolMap = new Map(tools.map((t) => [t.name, t]));

  return { tools, toolMap };
}
