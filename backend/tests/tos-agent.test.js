/**
 * PrismClause — Integrated LangChain + LangGraph AI Agent Test Suite.
 *
 * Verifies:
 * 1. Six LangChain Tools: search_clauses, analyze_risk, explain_clause,
 *    get_document_summary, compare_versions, verify_answer.
 * 2. Tool Registry creation and tool schema definitions.
 * 3. 5-Category Intent Classification (RISK_ASSESSMENT, CLAUSE_EXPLANATION,
 *    DOCUMENT_SUMMARY, VERSION_COMPARISON, QUESTION_ANSWERING).
 * 4. Agent Reasoning and Dynamic Tool Selection.
 * 5. Resilient Tool Execution with timeouts and error shielding.
 * 6. Iteration Bounds (maxToolCalls enforcement to prevent loops).
 * 7. Context Preparation with Tool Result Integration.
 * 8. Refusal Invariant & Routing (skips NLI when ungrounded).
 * 9. End-to-End 9-Stage Agent Workflow Execution.
 * 10. Ephemeral Zero-Retention Privacy Invariant (no checkpointer).
 */

import test from "node:test";
import assert from "node:assert/strict";

// LangChain Tools
import {
  createSearchClausesTool,
  createAnalyzeRiskTool,
  createExplainClauseTool,
  createGetDocumentSummaryTool,
  createCompareVersionsTool,
  createVerifyAnswerTool,
  createAgentToolRegistry
} from "../src/rag/langchain/tools.js";

// LangGraph Components
import {
  buildQaGraph,
  defaultQaGraph,
  QaGraphAnnotation,
  executeTosAgent,
  routeAfterValidation,
  routeAfterIntent,
  routeAfterReasoning,
  routeAfterTools,
  routeAfterContext,
  routeAfterGrounding
} from "../src/rag/langgraph/index.js";

import { classifyIntentNode } from "../src/rag/langgraph/nodes/classify-intent.js";
import { createReasonAndSelectToolsNode } from "../src/rag/langgraph/nodes/reason-and-select-tools.js";
import { createExecuteToolsNode } from "../src/rag/langgraph/nodes/execute-tools.js";
import { createPrepareContextNode } from "../src/rag/langgraph/nodes/prepare-context.js";
import { validateGroundingNode } from "../src/rag/langgraph/nodes/validate-grounding.js";
import { buildQaPromptVariables } from "../src/rag/langchain/prompt-templates.js";
import { buildQaPrompt } from "../src/ai/providers/gemini-provider.js";

// Standalone ToS Analysis Agent Coordinator
import {
  TosAnalysisAgent,
  tosAnalysisAgent,
  runTosAnalysisAgent
} from "../src/rag/agent/index.js";

const SAMPLE_TERMS = [
  {
    clauseId: "c_arbitration_1",
    section: "Dispute Resolution",
    text: "All disputes shall be resolved through binding arbitration. You agree to waive any right to participate in a class action lawsuit against the company."
  },
  {
    clauseId: "c_renewal_2",
    section: "Billing & Renewal",
    text: "Your subscription will automatically renew at the end of each billing cycle unless cancelled at least 48 hours prior to renewal. Your payment method will be charged automatically."
  },
  {
    clauseId: "c_cancel_3",
    section: "Cancellation",
    text: "You may cancel your recurring subscription at any time through your account dashboard or by contacting support."
  },
  {
    clauseId: "c_data_4",
    section: "Data Sharing",
    text: "We may disclose and share your personal data, telemetry, and usage patterns with third-party advertising partners and affiliates without restriction."
  },
  {
    clauseId: "c_termination_5",
    section: "Termination",
    text: "Company reserves the unilateral right to terminate or suspend your account immediately, without notice or liability, for any reason whatsoever."
  }
];

// ===========================================================================
// SECTION 1: LangChain Tools Unit Tests
// ===========================================================================

test("LangChain Tool: search_clauses retrieves relevant clauses with lexical fallback", async () => {
  const tool = createSearchClausesTool({ clauses: SAMPLE_TERMS });
  const result = await tool.invoke({ query: "arbitration waiver", topK: 3 });

  assert.equal(result.success, true);
  assert.ok(result.retrievedCount > 0);
  assert.ok(result.clauses.some((c) => c.clauseId === "c_arbitration_1"));
});

test("LangChain Tool: search_clauses handles empty query and empty context gracefully", async () => {
  const emptyContextTool = createSearchClausesTool({ clauses: [] });
  const res1 = await emptyContextTool.invoke({ query: "cancel" });
  assert.equal(res1.success, false);
  assert.equal(res1.retrievedCount, 0);

  const populatedTool = createSearchClausesTool({ clauses: SAMPLE_TERMS });
  const res2 = await populatedTool.invoke({ query: "   " });
  assert.equal(res2.success, false);
  assert.equal(res2.retrievedCount, 0);
});

test("LangChain Tool: analyze_risk detects high-risk clauses and produces severity breakdown", async () => {
  const tool = createAnalyzeRiskTool({ clauses: SAMPLE_TERMS });
  const result = await tool.invoke({
    clauseIds: ["c_arbitration_1", "c_renewal_2", "c_termination_5"]
  });

  assert.equal(result.success, true);
  assert.ok(result.findingCount > 0);
  assert.equal(result.overallRiskLevel, "HIGH");
  assert.ok(result.severityBreakdown.high >= 1);
});

test("LangChain Tool: analyze_risk filters findings by specified categories", async () => {
  const tool = createAnalyzeRiskTool({ clauses: SAMPLE_TERMS });
  const result = await tool.invoke({
    categories: ["ARBITRATION"]
  });

  assert.equal(result.success, true);
  for (const f of result.findings) {
    const cat = (f.categoryId || f.category || "").toUpperCase();
    assert.ok(cat.includes("ARBITRATION") || cat.includes("DISPUTE"));
  }
});

test("LangChain Tool: explain_clause breaks down high-risk clause into plain English", async () => {
  const tool = createExplainClauseTool({ clauses: SAMPLE_TERMS });
  const result = await tool.invoke({ clauseId: "c_arbitration_1" });

  assert.equal(result.success, true);
  assert.equal(result.clauseId, "c_arbitration_1");
  assert.ok(result.plainEnglishExplanation.length > 20);
  assert.ok(result.practicalTakeaway.includes("Caution:"));
});

test("LangChain Tool: explain_clause returns error if clause ID is not found", async () => {
  const tool = createExplainClauseTool({ clauses: SAMPLE_TERMS });
  const result = await tool.invoke({ clauseId: "c_nonexistent_99" });

  assert.equal(result.success, false);
  assert.ok(result.error.includes("not found"));
});

test("LangChain Tool: get_document_summary computes readability and risk profile", async () => {
  const tool = createGetDocumentSummaryTool({
    clauses: SAMPLE_TERMS,
    documentLabel: "Sample Terms of Service"
  });
  const result = await tool.invoke({ detailLevel: "brief" });

  assert.equal(result.success, true);
  assert.equal(result.totalClauses, 5);
  assert.ok(typeof result.readabilityScore === "number");
  assert.ok(result.dominantRiskCategories.length > 0);
  assert.ok(result.summary.includes("Sample Terms of Service") || result.summary.includes("Document contains"));
});

test("LangChain Tool: compare_versions calculates word diff and directional risk trajectory", async () => {
  const tool = createCompareVersionsTool();
  const oldText = "You may cancel your subscription at any time without fees.";
  const newText =
    "You may cancel your subscription subject to a 50% early termination fee and mandatory arbitration of any dispute.";

  const result = await tool.invoke({ oldText, newText });

  assert.equal(result.success, true);
  assert.equal(result.hasChanges, true);
  assert.equal(result.riskDelta, "INCREASED_RISK");
  assert.ok(result.stats.wordsAdded > 0);
});

test("LangChain Tool: verify_answer validates claim against evidence with mock NLI client", async () => {
  const mockNli = async (answer, evidence) => {
    assert.ok(evidence.length > 0);
    return {
      available: true,
      validation: {
        status: "supported",
        label: "entailment",
        scores: { entailment: 0.95, contradiction: 0.02, neutral: 0.03 },
        bestClauseId: evidence[0].clauseId
      }
    };
  };

  const tool = createVerifyAnswerTool({
    clauses: SAMPLE_TERMS,
    nliClient: mockNli
  });

  const result = await tool.invoke({
    answerText: "Disputes are subject to binding individual arbitration.",
    evidenceClauseIds: ["c_arbitration_1"]
  });

  assert.equal(result.success, true);
  assert.equal(result.validation.status, "supported");
});

test("LangChain Tool: createAgentToolRegistry produces complete tool map and array", () => {
  const registry = createAgentToolRegistry({ clauses: SAMPLE_TERMS });

  assert.ok(registry.toolMap instanceof Map);
  assert.equal(registry.tools.length, 6);
  assert.ok(registry.toolMap.has("search_clauses"));
  assert.ok(registry.toolMap.has("analyze_risk"));
  assert.ok(registry.toolMap.has("explain_clause"));
  assert.ok(registry.toolMap.has("get_document_summary"));
  assert.ok(registry.toolMap.has("compare_versions"));
  assert.ok(registry.toolMap.has("verify_answer"));
});

// ===========================================================================
// SECTION 2: 5-Category Intent Classification
// ===========================================================================

test("LangGraph Node: classify_intent categorizes RISK_ASSESSMENT accurately", async () => {
  const res = await classifyIntentNode({
    question: "What are the biggest risks, red flags, and dangerous clauses in these terms?"
  });

  assert.equal(res.intent, "RISK_ASSESSMENT");
  assert.ok(res.intentConfidence >= 0.8);
});

test("LangGraph Node: classify_intent categorizes CLAUSE_EXPLANATION accurately", async () => {
  const res = await classifyIntentNode({
    question: "Can you explain clause 3 in plain English so I understand what it means?"
  });

  assert.equal(res.intent, "CLAUSE_EXPLANATION");
});

test("LangGraph Node: classify_intent categorizes DOCUMENT_SUMMARY accurately", async () => {
  const res = await classifyIntentNode({
    question: "Give me an executive summary and overview of this entire document."
  });

  assert.equal(res.intent, "DOCUMENT_SUMMARY");
});

test("LangGraph Node: classify_intent categorizes VERSION_COMPARISON accurately", async () => {
  const res = await classifyIntentNode({
    question: "Compare the old version with the new version and tell me what changed."
  });

  assert.equal(res.intent, "VERSION_COMPARISON");
});

test("LangGraph Node: classify_intent categorizes standard QUESTION_ANSWERING accurately", async () => {
  const res = await classifyIntentNode({
    question: "How do I cancel my monthly subscription?"
  });

  assert.equal(res.intent, "QUESTION_ANSWERING");
});

// ===========================================================================
// SECTION 3: Agent Reasoning, Tool Selection & Loop Bounds
// ===========================================================================

test("LangGraph Node: reason_and_select_tools generates plan aligned with intent", async () => {
  const reasoner = createReasonAndSelectToolsNode();

  const riskState = {
    question: "What are the red flags?",
    intent: "RISK_ASSESSMENT",
    clauses: SAMPLE_TERMS
  };
  const riskUpdate = await reasoner(riskState);
  assert.ok(riskUpdate.selectedTools.includes("analyze_risk"));
  assert.ok(riskUpdate.toolPlan.some((p) => p.tool === "analyze_risk"));

  const summaryState = {
    question: "Summarize this agreement",
    intent: "DOCUMENT_SUMMARY",
    clauses: SAMPLE_TERMS
  };
  const summaryUpdate = await reasoner(summaryState);
  assert.ok(summaryUpdate.selectedTools.includes("get_document_summary"));
});

test("LangGraph Node: reason_and_select_tools enforces maxToolCalls bound", async () => {
  const reasoner = createReasonAndSelectToolsNode();

  const exhaustedState = {
    question: "Find risks and explain them",
    intent: "RISK_ASSESSMENT",
    toolExecutionCount: 5,
    maxToolCalls: 5,
    clauses: SAMPLE_TERMS
  };

  const update = await reasoner(exhaustedState);
  assert.equal(update.toolPlan.length, 0, "Must not plan additional tools once limit is reached");
});

// ===========================================================================
// SECTION 4: Resilient Tool Execution & Error Shielding
// ===========================================================================

test("LangGraph Node: execute_tools runs planned tools and shields against failure", async () => {
  const executor = createExecuteToolsNode();

  const state = {
    question: "Are there arbitration rules?",
    clauses: SAMPLE_TERMS,
    toolPlan: [
      { tool: "search_clauses", args: { query: "arbitration" } },
      { tool: "invalid_tool_name", args: {} } // intentionally nonexistent tool
    ],
    toolExecutionCount: 0
  };

  const update = await executor(state);

  assert.equal(update.toolExecutionCount, 2);
  assert.ok(update.toolResults.search_clauses);
  assert.equal(update.toolResults.search_clauses.success, true);
  assert.ok(update.toolResults.invalid_tool_name);
  assert.equal(update.toolResults.invalid_tool_name.success, false);
});

// ===========================================================================
// SECTION 5: Conditional Routing & Refusal Invariant
// ===========================================================================

test("LangGraph Routing: directs through all 9-stage workflow phases", () => {
  // 1. routeAfterValidation
  assert.equal(routeAfterValidation({ error: "Validation failure" }), "format_response");
  assert.equal(routeAfterValidation({ question: "Valid question" }), "classify_intent");
  assert.equal(routeAfterValidation({ error: null }), "prepare_context"); // directQa / legacy mode

  // 2. routeAfterIntent
  assert.equal(routeAfterIntent({ error: "Intent error" }), "format_response");
  assert.equal(routeAfterIntent({ intent: "RISK_ASSESSMENT" }), "reason_and_select_tools");

  // 3. routeAfterReasoning
  assert.equal(
    routeAfterReasoning({
      toolPlan: [{ tool: "search_clauses", args: {} }],
      toolExecutionCount: 0,
      maxToolCalls: 5
    }),
    "execute_tools"
  );
  assert.equal(
    routeAfterReasoning({
      toolPlan: [],
      toolExecutionCount: 0
    }),
    "prepare_context"
  );

  // 4. routeAfterTools
  assert.equal(routeAfterTools({ error: "Execution error" }), "format_response");
  assert.equal(routeAfterTools({ error: null }), "prepare_context");

  // 5. routeAfterContext
  assert.equal(routeAfterContext({ error: "Context error" }), "format_response");
  assert.equal(routeAfterContext({ error: null }), "generate_answer");

  // 6. routeAfterGrounding (Refusal Invariant: ungrounded answers must skip NLI)
  assert.equal(routeAfterGrounding({ grounded: false }), "format_response");
  assert.equal(routeAfterGrounding({ grounded: true, error: null }), "verify_nli");
});

// ===========================================================================
// SECTION 6: End-to-End Integrated Agent Execution
// ===========================================================================

test("LangGraph Agent: end-to-end execution with tools, reasoning, and NLI verification", async () => {
  let generatorCalled = false;
  let nliCalled = false;

  const mockGenerator = async (vars, state) => {
    generatorCalled = true;
    assert.ok(vars.question.includes("arbitration"));
    return {
      answer: "The terms require mandatory binding individual arbitration and waive class action lawsuits.",
      grounded: true,
      confidence: 0.95,
      relevantClauseIds: ["c_arbitration_1"]
    };
  };

  const mockNli = async (answer, evidence) => {
    nliCalled = true;
    return {
      available: true,
      validation: {
        status: "supported",
        label: "entailment",
        scores: { entailment: 0.97, contradiction: 0.01, neutral: 0.02 },
        bestClauseId: "c_arbitration_1"
      }
    };
  };

  const graph = buildQaGraph({
    generator: mockGenerator,
    nliClient: mockNli
  });

  const output = await graph.invoke({
    question: "Do I have to go to arbitration if there is a dispute?",
    clauses: SAMPLE_TERMS,
    documentLabel: "Terms of Service"
  });

  assert.equal(generatorCalled, true);
  assert.equal(nliCalled, true);
  assert.ok(output.finalResponse);
  assert.equal(output.finalResponse.success, true);

  const qa = output.finalResponse.qa;
  assert.equal(qa.grounded, true);
  assert.equal(qa.nliValidation.status, "supported");
  assert.equal(qa.evidence[0].clauseId, "c_arbitration_1");

  // Verify Agent Metadata Payload
  assert.ok(qa.agent);
  assert.ok(qa.agent.intent);
  assert.ok(Array.isArray(qa.agent.selectedTools));
  assert.ok(typeof qa.agent.toolExecutions === "number");
  assert.equal(qa.agent.verificationStatus, "supported");
});

test("LangGraph Agent: executes risk assessment intent using analyze_risk tool end-to-end", async () => {
  const mockGenerator = async (vars, state) => {
    assert.ok(state.toolResults?.analyze_risk || state.preparedContext.includes("Risk"));
    return {
      answer: "The terms contain high-risk provisions including mandatory arbitration and unilateral termination.",
      grounded: true,
      confidence: 0.92,
      relevantClauseIds: ["c_arbitration_1", "c_termination_5"]
    };
  };

  const graph = buildQaGraph({
    generator: mockGenerator
  });

  const output = await graph.invoke({
    question: "What are the legal red flags and risk levels in this agreement?",
    clauses: SAMPLE_TERMS
  });

  assert.ok(output.finalResponse.success);
  assert.equal(output.finalResponse.qa.agent.intent, "RISK_ASSESSMENT");
  assert.ok(output.finalResponse.qa.agent.selectedTools.includes("analyze_risk"));
  assert.ok(output.finalResponse.qa.agent.toolExecutions >= 1);
});

// ===========================================================================
// SECTION 7: Privacy & Ephemeral Invariant
// ===========================================================================

test("LangGraph Agent: enforces zero-retention ephemeral privacy (no checkpointer)", () => {
  const graph = buildQaGraph();
  assert.equal(graph.checkpointer, undefined, "Agent graph must never attach a persistent checkpointer");
});

// ===========================================================================
// SECTION 8: Regression Tests for Duplication & Overhead Prevention
// ===========================================================================

test("Regression: prepare_context does NOT call customRetriever when search_clauses already executed with zero hits", async () => {
  let retrieverCallCount = 0;
  const mockRetriever = async () => {
    retrieverCallCount += 1;
    return [];
  };

  const prepareContext = createPrepareContextNode({ retriever: mockRetriever });

  // State where search_clauses already ran in execute_tools and found 0 hits
  const state = {
    question: "What is your hardware warranty policy?",
    clauses: SAMPLE_TERMS,
    toolResults: {
      search_clauses: {
        success: true,
        query: "warranty",
        source: "vector_retriever",
        retrievedCount: 0,
        clauses: []
      }
    },
    retrievedEvidence: []
  };

  const update = await prepareContext(state);

  // Must NOT re-trigger vector indexing / retriever when search_clauses already executed
  assert.equal(retrieverCallCount, 0, "Must not re-call retriever if search_clauses already ran");
  assert.equal(update.hasSufficientEvidence, false);
  assert.equal(update.retrievedEvidence.length, 0);
  assert.equal(update.evidenceSource, "tool_search_clauses");
});

test("Regression: prepare_context does NOT re-expand evidence if search_clauses already executed", async () => {
  const prepareContext = createPrepareContextNode();

  const preExpandedEvidence = [
    { clauseId: "c_cancel_3", text: SAMPLE_TERMS[2].text, section: "Cancellation" }
  ];

  const state = {
    question: "How do I cancel?",
    clauses: SAMPLE_TERMS,
    toolResults: {
      search_clauses: {
        success: true,
        retrievedCount: 1,
        clauses: preExpandedEvidence
      }
    },
    retrievedEvidence: preExpandedEvidence
  };

  const update = await prepareContext(state);

  assert.equal(update.retrievedEvidence.length, 1);
  assert.equal(update.retrievedEvidence[0].clauseId, "c_cancel_3");
  assert.equal(update.evidenceSource, "tool_search_clauses");
});

test("Regression: DOCUMENT_SUMMARY plans only get_document_summary and excludes redundant analyze_risk", async () => {
  const reasoner = createReasonAndSelectToolsNode();

  const state = {
    question: "Give me an executive summary and TLDR of this agreement",
    intent: "DOCUMENT_SUMMARY",
    clauses: SAMPLE_TERMS
  };

  const update = await reasoner(state);

  assert.equal(update.toolPlan.length, 1, "DOCUMENT_SUMMARY must schedule exactly one tool");
  assert.equal(update.toolPlan[0].tool, "get_document_summary");
  assert.equal(
    update.toolPlan.some((p) => p.tool === "analyze_risk" || p.toolName === "analyze_risk"),
    false,
    "DOCUMENT_SUMMARY must not schedule redundant analyze_risk"
  );
});

test("Regression: buildQaPromptVariables and buildQaPrompt incorporate preparedContext without losing clause IDs", () => {
  const customContext = [
    "=== DETECTED LEGAL RISK FINDINGS (RULE ENGINE) ===",
    "- [HIGH] Mandatory Arbitration Clause (Clause: c_arbitration_1): Requires private arbitration.",
    "",
    "=== PRIMARY CONTRACT EVIDENCE ===",
    '[Clause ID: c_arbitration_1] [Section: Dispute Resolution]:',
    '"""',
    'All disputes shall be resolved through binding arbitration.',
    '"""'
  ].join("\n");

  // 1. Test buildQaPromptVariables from LangChain templates
  const vars = buildQaPromptVariables({
    question: "Do I have to arbitrate?",
    retrievedEvidence: [{ clauseId: "c_arbitration_1", text: "All disputes shall be resolved..." }],
    preparedContext: customContext,
    documentLabel: "Terms of Service"
  });

  assert.ok(vars.formattedEvidence.includes("DETECTED LEGAL RISK FINDINGS"));
  assert.ok(vars.formattedEvidence.includes("[Clause ID: c_arbitration_1]"));
  assert.equal(vars.question, "Do I have to arbitrate?");

  // 2. Test buildQaPrompt from Gemini provider
  const prompt = buildQaPrompt({
    question: "Do I have to arbitrate?",
    retrievedEvidence: [{ clauseId: "c_arbitration_1", text: "All disputes shall be resolved..." }],
    preparedContext: customContext,
    documentLabel: "Terms of Service"
  });

  assert.ok(prompt.includes("DETECTED LEGAL RISK FINDINGS"));
  assert.ok(prompt.includes("[Clause ID: c_arbitration_1]"));
  assert.ok(prompt.includes("SUPPLIED TERMS OF SERVICE EVIDENCE:"));
});

// ===========================================================================
// SECTION 10: Standalone ToS Analysis Agent Coordinator Tests
// ===========================================================================

test("Agent Coordinator: independently importable as class, singleton, and runner function", () => {
  assert.ok(TosAnalysisAgent, "TosAnalysisAgent class must be exported");
  assert.ok(tosAnalysisAgent, "tosAnalysisAgent singleton instance must be exported");
  assert.equal(typeof runTosAnalysisAgent, "function", "runTosAnalysisAgent function must be exported");

  const customAgent = new TosAnalysisAgent();
  assert.equal(customAgent.name, "PrismClause ToS Analysis Agent");
  assert.equal(customAgent.version, "1.0.0");
  assert.equal(tosAnalysisAgent.name, "PrismClause ToS Analysis Agent");
});

test("Agent Coordinator: exposes LangChain tool registry via getTools()", () => {
  const registry = tosAnalysisAgent.getTools({ clauses: SAMPLE_TERMS });
  assert.ok(registry, "Registry must be returned");
  assert.ok(Array.isArray(registry.tools), "tools must be an Array");
  assert.ok(registry.toolMap instanceof Map, "toolMap must be a Map");
  assert.equal(registry.tools.length, 6, "Agent must coordinate exactly 6 LangChain tools");
  assert.equal(registry.toolMap.size, 6, "toolMap must contain exactly 6 tools");
  assert.ok(registry.toolMap.has("search_clauses"));
  assert.ok(registry.toolMap.has("analyze_risk"));
  assert.ok(registry.toolMap.has("explain_clause"));
  assert.ok(registry.toolMap.has("get_document_summary"));
  assert.ok(registry.toolMap.has("compare_versions"));
  assert.ok(registry.toolMap.has("verify_answer"));
});

test("Agent Coordinator: exposes LangGraph compiled workflow via getWorkflow()", () => {
  const workflow = tosAnalysisAgent.getWorkflow();
  assert.ok(workflow, "Workflow must be returned");
  assert.equal(typeof workflow.invoke, "function", "Compiled graph must have invoke method");
});

test("Agent Coordinator: validates inputs and rejects invalid parameters with AppError", async () => {
  await assert.rejects(
    async () => {
      await tosAnalysisAgent.analyze(null);
    },
    { message: /Invalid agent invocation parameters/ }
  );

  await assert.rejects(
    async () => {
      await tosAnalysisAgent.analyze({ question: "", clauses: SAMPLE_TERMS });
    },
    { message: /Question must be a non-empty string/ }
  );

  await assert.rejects(
    async () => {
      await tosAnalysisAgent.analyze({ question: "Valid question?", clauses: [] });
    },
    { message: /Either clauses array or policyText must be provided/ }
  );
});

test("Agent Coordinator: delegates to LangGraph workflow runner and annotates coordinator metadata", async () => {
  let runnerCalledWith = null;

  const mockRunner = async (params) => {
    runnerCalledWith = params;
    return {
      success: true,
      qa: {
        question: params.question,
        answer: "You may cancel via account settings.",
        grounded: true,
        confidence: 0.95,
        evidence: [{ clauseId: "c_cancel_3", text: "You may cancel..." }],
        available: true,
        nliValidation: { status: "entailed", label: "entailment" }
      }
    };
  };

  const agent = new TosAnalysisAgent({ graphRunner: mockRunner });
  const result = await agent.analyze({
    question: "How can I cancel?",
    clauses: SAMPLE_TERMS,
    requestId: "req_test_123"
  });

  assert.ok(runnerCalledWith, "Graph runner must be invoked by agent");
  assert.equal(runnerCalledWith.question, "How can I cancel?");
  assert.equal(runnerCalledWith.requestId, "req_test_123");
  assert.equal(result.success, true);
  assert.equal(result.qa.agent.coordinator, "tos_analysis_agent");
  assert.equal(result.qa.agent.name, "PrismClause ToS Analysis Agent");
});

test("Agent Coordinator: executes end-to-end with grounding and NLI verification", async () => {
  const mockClient = {
    isCircuitClosed: () => true,
    async withDocumentVectors(docId, clauses, callback) {
      return await callback({ success: true, count: clauses.length });
    },
    async queryVectors(docId, query, limit) {
      return {
        success: true,
        results: [
          {
            clauseId: "c_arbitration_1",
            text: "All disputes shall be resolved through binding arbitration.",
            section: "Dispute Resolution",
            similarityScore: 0.88
          }
        ]
      };
    },
    async validateNli(answer, evidence) {
      return {
        available: true,
        validation: {
          status: "entailed",
          label: "entailment",
          scores: { entailment: 0.95, contradiction: 0.02, neutral: 0.03 }
        }
      };
    }
  };

  const mockProvider = {
    name: "mock-gemini",
    async answerQuestion({ question, retrievedEvidence }) {
      return {
        available: true,
        data: {
          answer: "Yes, all disputes require binding arbitration.",
          grounded: true,
          confidence: 0.95,
          relevantClauseIds: ["c_arbitration_1"]
        }
      };
    }
  };

  const result = await runTosAnalysisAgent({
    question: "Do I have to arbitrate disputes?",
    clauses: SAMPLE_TERMS,
    client: mockClient,
    provider: mockProvider,
    qaSessionId: "qa_test_session"
  });

  assert.equal(result.success, true);
  assert.equal(result.qa.grounded, true);
  assert.equal(result.qa.nliValidation.status, "entailed");
  assert.equal(result.qa.agent.coordinator, "tos_analysis_agent");
});
