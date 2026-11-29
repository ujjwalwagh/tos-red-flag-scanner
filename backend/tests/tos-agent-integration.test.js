/**
 * PrismClause — Dedicated ToS Analysis Agent Integration & Safety Test Suite.
 *
 * Verifies:
 * 1. Dedicated Agent Unit Tests (standalone coordinator, entry points, parameter normalization, single execution).
 * 2. Controller Integration Tests (feature flag enabled vs disabled, procedural fallback on agent failure).
 * 3. Controlled Synthetic Sample Workflow (subscription renewal end-to-end).
 * 4. Failure & Safety Guard Cases (empty/malformed inputs, missing context, tool/graph errors, grounding/NLI failures).
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  TosAnalysisAgent,
  tosAnalysisAgent,
  runTosAnalysisAgent
} from "../src/rag/agent/index.js";
import { qaDocumentController } from "../src/api/controllers/analyze.controller.js";
import { config } from "../src/config/env.js";
import { AppError } from "../src/security/security.js";

// Synthetic test document per specification
const SYNTHETIC_SUBSCRIPTION_DOC = [
  {
    clauseId: "clause_sub_auto_1",
    section: "Subscriptions & Renewal",
    text: "Your subscription automatically renews every month. We may change the subscription price by providing notice. You may cancel your subscription before the next renewal date."
  },
  {
    clauseId: "clause_gov_law_2",
    section: "Governing Law",
    text: "This agreement is governed by the laws of the State of California without regard to conflict of law principles."
  }
];

function createMockResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
}

// ===========================================================================
// SECTION 1: Dedicated Agent Unit Tests
// ===========================================================================

test("Agent Unit: imports successfully as class, singleton, and runner function", () => {
  assert.ok(TosAnalysisAgent, "TosAnalysisAgent class must be exported");
  assert.ok(tosAnalysisAgent instanceof TosAnalysisAgent, "tosAnalysisAgent must be an instance of TosAnalysisAgent");
  assert.equal(typeof runTosAnalysisAgent, "function", "runTosAnalysisAgent must be a callable function");
  assert.equal(tosAnalysisAgent.name, "PrismClause ToS Analysis Agent");
  assert.equal(tosAnalysisAgent.version, "1.0.0");
});

test("Agent Unit: passes valid input parameters to the graph runner accurately", async () => {
  let passedParams = null;
  const mockRunner = async (params) => {
    passedParams = params;
    return {
      success: true,
      qa: {
        question: params.question,
        answer: "Automatic renewal occurs monthly.",
        grounded: true,
        confidence: 0.9,
        evidence: params.clauses
      }
    };
  };

  const agent = new TosAnalysisAgent({ graphRunner: mockRunner });
  const result = await agent.analyze({
    question: "  What does this document say about automatic renewal?  ",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC,
    documentType: "TERMS",
    documentLabel: "Subscription Terms",
    requestId: "req_unit_001",
    qaSessionId: "qa_session_001"
  });

  assert.ok(passedParams, "Runner must have been invoked");
  assert.equal(passedParams.question, "What does this document say about automatic renewal?", "Question must be trimmed");
  assert.equal(passedParams.clauses.length, 2);
  assert.equal(passedParams.documentLabel, "Subscription Terms");
  assert.equal(passedParams.requestId, "req_unit_001");
  assert.equal(passedParams.qaSessionId, "qa_session_001");

  assert.equal(result.success, true);
  assert.equal(result.qa.agent.coordinator, "tos_analysis_agent");
});

test("Agent Unit: validates and rejects invalid inputs with AppError", async () => {
  await assert.rejects(
    async () => {
      await tosAnalysisAgent.analyze(null);
    },
    (err) => err instanceof AppError && err.statusCode === 400
  );

  await assert.rejects(
    async () => {
      await tosAnalysisAgent.analyze({ question: "", clauses: SYNTHETIC_SUBSCRIPTION_DOC });
    },
    (err) => err instanceof AppError && err.statusCode === 400 && /Question must be a non-empty string/.test(err.message)
  );

  await assert.rejects(
    async () => {
      await tosAnalysisAgent.analyze({ question: "Valid question?", clauses: [] });
    },
    (err) => err instanceof AppError && err.statusCode === 400 && /Either clauses array or policyText/.test(err.message)
  );
});

test("Agent Unit: returns graph success response conforming strictly to API contract", async () => {
  const mockRunner = async (p) => ({
    success: true,
    qa: {
      question: p.question,
      answer: "Monthly automatic renewal is enforced.",
      evidence: [SYNTHETIC_SUBSCRIPTION_DOC[0]],
      grounded: true,
      confidence: 0.92,
      available: true,
      reason: null,
      nliValidation: {
        status: "entailed",
        label: "entailment",
        scores: { entailment: 0.92, contradiction: 0.03, neutral: 0.05 }
      },
      documentLabel: p.documentLabel,
      agent: {
        intent: "QUESTION_ANSWERING",
        selectedTools: ["search_clauses"]
      }
    }
  });

  const agent = new TosAnalysisAgent({ graphRunner: mockRunner });
  const res = await agent.analyze({
    question: "How does renewal work?",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC
  });

  assert.equal(res.success, true);
  assert.ok(res.qa);
  assert.equal(res.qa.question, "How does renewal work?");
  assert.equal(res.qa.grounded, true);
  assert.equal(res.qa.agent.coordinator, "tos_analysis_agent");
  assert.equal(res.qa.agent.intent, "QUESTION_ANSWERING");
});

test("Agent Unit: invokes graph runner exactly once per analyze call (no duplicate execution)", async () => {
  let callCount = 0;
  const mockRunner = async (p) => {
    callCount += 1;
    return {
      success: true,
      qa: {
        question: p.question,
        answer: "Verified.",
        grounded: true,
        confidence: 0.9
      }
    };
  };

  const agent = new TosAnalysisAgent({ graphRunner: mockRunner });
  await agent.analyze({
    question: "Check renewal policy?",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC
  });

  assert.equal(callCount, 1, "Graph runner must be invoked exactly once");
});

// ===========================================================================
// SECTION 2: Controller Integration Tests (Flag Enabled, Flag Disabled, Fallback)
// ===========================================================================

test("Controller Integration (Flag Enabled): controller delegates to tosAnalysisAgent and returns 200", async () => {
  const originalFlag = config.ai.enableLangGraphQa;
  config.ai.enableLangGraphQa = true;

  try {
    const mockClient = {
      isCircuitClosed: () => true,
      withDocumentVectors: async (docId, clauses, cb) => cb({ success: true }),
      queryVectors: async () => ({
        success: true,
        results: [{ ...SYNTHETIC_SUBSCRIPTION_DOC[0], similarityScore: 0.89 }]
      }),
      validateNli: async () => ({
        available: true,
        validation: { status: "entailed", label: "entailment" }
      })
    };

    const mockProvider = {
      name: "mock-gemini",
      async answerQuestion() {
        return {
          available: true,
          data: {
            answer: "Your subscription automatically renews every month unless cancelled prior to renewal.",
            grounded: true,
            confidence: 0.95,
            relevantClauseIds: ["clause_sub_auto_1"]
          }
        };
      }
    };

    const req = {
      body: {
        question: "What does this document say about automatic renewal?",
        clauses: SYNTHETIC_SUBSCRIPTION_DOC
      },
      app: {
        locals: {
          aiClient: mockClient,
          aiProvider: mockProvider
        }
      }
    };

    const res = createMockResponse();
    let nextCalled = false;

    await qaDocumentController(req, res, (err) => {
      nextCalled = true;
      if (err) throw err;
    });

    assert.equal(nextCalled, false, "next() must not be called on success");
    assert.equal(res.statusCode, 200);
    assert.ok(res.body);
    assert.equal(res.body.success, true);
    assert.equal(res.body.qa.grounded, true);
    assert.ok(res.body.qa.agent, "Agent metadata must be present when flag is enabled");
    assert.equal(res.body.qa.agent.coordinator, "tos_analysis_agent");
  } finally {
    config.ai.enableLangGraphQa = originalFlag;
  }
});

test("Controller Integration (Flag Disabled): uses procedural pipeline without calling agent", async () => {
  const originalFlag = config.ai.enableLangGraphQa;
  config.ai.enableLangGraphQa = false;

  try {
    const mockClient = {
      isCircuitClosed: () => true,
      withDocumentVectors: async (docId, clauses, cb) => cb({ success: true }),
      queryVectors: async () => ({
        success: true,
        results: [{ ...SYNTHETIC_SUBSCRIPTION_DOC[0], similarityScore: 0.85 }]
      }),
      validateNli: async () => ({
        available: true,
        validation: { status: "entailed", label: "entailment" }
      })
    };

    const mockProvider = {
      name: "mock-gemini",
      async answerQuestion() {
        return {
          available: true,
          data: {
            answer: "The agreement states subscriptions renew automatically each month.",
            grounded: true,
            confidence: 0.9,
            relevantClauseIds: ["clause_sub_auto_1"]
          }
        };
      }
    };

    const req = {
      body: {
        question: "Does the subscription renew automatically?",
        clauses: SYNTHETIC_SUBSCRIPTION_DOC
      },
      app: {
        locals: {
          aiClient: mockClient,
          aiProvider: mockProvider
        }
      }
    };

    const res = createMockResponse();

    await qaDocumentController(req, res, (err) => {
      if (err) throw err;
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.qa.grounded, true);
    assert.equal(res.body.qa.agent, null, "Agent metadata must be null for procedural pipeline");
  } finally {
    config.ai.enableLangGraphQa = originalFlag;
  }
});

test("Controller Integration (Agent Failure): gracefully falls back to procedural pipeline", async () => {
  const originalFlag = config.ai.enableLangGraphQa;
  config.ai.enableLangGraphQa = true;

  // Temporarily replace agent runner to simulate sudden coordinator crash
  const originalRunner = tosAnalysisAgent.graphRunner;
  tosAnalysisAgent.graphRunner = async () => {
    throw new Error("Simulated agent state machine failure before Gemini call");
  };

  try {
    const mockClient = {
      isCircuitClosed: () => true,
      withDocumentVectors: async (docId, clauses, cb) => cb({ success: true }),
      queryVectors: async () => ({
        success: true,
        results: [{ ...SYNTHETIC_SUBSCRIPTION_DOC[0], similarityScore: 0.85 }]
      }),
      validateNli: async () => ({
        available: true,
        validation: { status: "entailed", label: "entailment" }
      })
    };

    const mockProvider = {
      name: "mock-gemini",
      async answerQuestion() {
        return {
          available: true,
          data: {
            answer: "Fallback answer: Subscription renews automatically every month.",
            grounded: true,
            confidence: 0.88,
            relevantClauseIds: ["clause_sub_auto_1"]
          }
        };
      }
    };

    const req = {
      body: {
        question: "What does this document say about automatic renewal?",
        clauses: SYNTHETIC_SUBSCRIPTION_DOC
      },
      app: {
        locals: {
          aiClient: mockClient,
          aiProvider: mockProvider
        }
      }
    };

    const res = createMockResponse();

    await qaDocumentController(req, res, (err) => {
      if (err) throw err;
    });

    // Verification: Request succeeded via procedural fallback without throwing 500
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.qa.answer.includes("Fallback answer"));
    assert.equal(res.body.qa.agent, null, "Fallback result is marked procedural (agent: null)");
  } finally {
    tosAnalysisAgent.graphRunner = originalRunner;
    config.ai.enableLangGraphQa = originalFlag;
  }
});

// ===========================================================================
// SECTION 3: Controlled End-to-End Sample Workflow
// ===========================================================================

test("Full Workflow: synthetic subscription renewal clause end-to-end through agent coordinator", async () => {
  let vectorQueryExecuted = false;
  let nliExecuted = false;
  let providerExecuted = false;

  const mockClient = {
    isCircuitClosed: () => true,
    async withDocumentVectors(docId, clauses, callback) {
      return await callback({ success: true, count: clauses.length });
    },
    async queryVectors(docId, query, limit) {
      vectorQueryExecuted = true;
      return {
        success: true,
        results: [
          {
            clauseId: "clause_sub_auto_1",
            text: "Your subscription automatically renews every month. We may change the subscription price by providing notice. You may cancel your subscription before the next renewal date.",
            section: "Subscriptions & Renewal",
            similarityScore: 0.91
          }
        ]
      };
    },
    async validateNli(answer, evidence) {
      nliExecuted = true;
      return {
        available: true,
        validation: {
          status: "entailed",
          label: "entailment",
          scores: { entailment: 0.94, contradiction: 0.02, neutral: 0.04 },
          bestClauseId: "clause_sub_auto_1",
          clauseEvaluations: [{ clauseId: "clause_sub_auto_1", label: "entailment", score: 0.94 }]
        }
      };
    }
  };

  const mockProvider = {
    name: "mock-gemini-pro",
    async answerQuestion({ question, retrievedEvidence, preparedContext, documentLabel }) {
      providerExecuted = true;
      assert.ok(retrievedEvidence.length > 0, "Retrieved evidence must reach provider");
      assert.equal(retrievedEvidence[0].clauseId, "clause_sub_auto_1");
      return {
        available: true,
        data: {
          answer: "The agreement states that your subscription automatically renews each month. You may cancel before the next renewal date.",
          grounded: true,
          confidence: 0.95,
          relevantClauseIds: ["clause_sub_auto_1"]
        }
      };
    }
  };

  const response = await runTosAnalysisAgent({
    question: "What does this document say about automatic renewal?",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC,
    client: mockClient,
    provider: mockProvider,
    qaSessionId: "qa_verify_session_101",
    requestId: "req_verify_sample_101"
  });

  // Verify all components executed
  assert.equal(vectorQueryExecuted, true, "Vector retrieval tool must execute");
  assert.equal(providerExecuted, true, "Provider answer generation must execute");
  assert.equal(nliExecuted, true, "DeBERTa NLI verification must execute");

  // Verify response contract
  assert.equal(response.success, true);
  assert.equal(response.qa.grounded, true);
  assert.equal(response.qa.nliValidation.status, "entailed");
  assert.equal(response.qa.evidence.length, 1);
  assert.equal(response.qa.evidence[0].clauseId, "clause_sub_auto_1");
  assert.equal(response.qa.agent.coordinator, "tos_analysis_agent");
});

// ===========================================================================
// SECTION 4: Failure & Safety Guard Cases
// ===========================================================================

test("Failure Safety: empty or too-short question is rejected by agent validation", async () => {
  await assert.rejects(
    async () => {
      await runTosAnalysisAgent({
        question: "   ",
        clauses: SYNTHETIC_SUBSCRIPTION_DOC
      });
    },
    (err) => err instanceof AppError && err.statusCode === 400
  );
});

test("Failure Safety: out-of-scope question with zero evidence returns ungrounded result (Refusal Invariant)", async () => {
  const mockClient = {
    isCircuitClosed: () => true,
    async withDocumentVectors(docId, clauses, callback) {
      return await callback({ success: true });
    },
    async queryVectors() {
      // Out of scope query produces no vector hits
      return { success: true, results: [] };
    },
    async validateNli() {
      throw new Error("NLI MUST NOT BE CALLED WHEN UNGROUNDED (Refusal Invariant)");
    }
  };

  const mockProvider = {
    name: "mock-gemini",
    async answerQuestion() {
      return {
        available: true,
        data: {
          answer: "I cannot find any mention of pet vaccination or dogs in this agreement.",
          grounded: false,
          confidence: 0.0,
          relevantClauseIds: []
        }
      };
    }
  };

  const response = await runTosAnalysisAgent({
    question: "Can I bring my dog to your data center for pet vaccination?",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC,
    client: mockClient,
    provider: mockProvider,
    qaSessionId: "qa_out_of_scope"
  });

  assert.equal(response.success, true);
  assert.equal(response.qa.grounded, false);
  assert.equal(response.qa.nliValidation.status, "uncertain", "Ungrounded answer must skip NLI and mark uncertain");
  assert.equal(response.qa.nliValidation.reason, "insufficient_evidence_unanswered");
});

test("Failure Safety: tool execution failure is shielded and does not crash agent", async () => {
  const failingClient = {
    isCircuitClosed: () => false,
    async withDocumentVectors() {
      throw new Error("ChromaDB connection timeout");
    },
    async queryVectors() {
      throw new Error("Vector query error");
    },
    async validateNli() {
      return { available: false, error: "nli_service_down" };
    }
  };

  const mockProvider = {
    name: "mock-gemini",
    async answerQuestion() {
      return {
        available: true,
        data: {
          answer: "According to the clauses, subscriptions automatically renew monthly.",
          grounded: true,
          confidence: 0.85,
          relevantClauseIds: ["clause_sub_auto_1"]
        }
      };
    }
  };

  const response = await runTosAnalysisAgent({
    question: "Does my plan renew automatically?",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC,
    client: failingClient,
    provider: mockProvider
  });

  assert.equal(response.success, true);
  assert.equal(response.qa.grounded, true);
  assert.ok(response.qa.evidence.length > 0, "Fallback lexical retriever must provide evidence even when vector service fails");
});

test("Failure Safety: AI provider unavailable returns structured failure without crashing", async () => {
  const mockClient = {
    isCircuitClosed: () => true,
    async withDocumentVectors(docId, clauses, callback) {
      return await callback({ success: true });
    },
    async queryVectors() {
      return { success: true, results: [] };
    },
    async validateNli() {
      return { available: false };
    }
  };

  const nullProvider = {
    name: "null-provider",
    async answerQuestion() {
      return {
        available: false,
        reason: "missing_gemini_api_key"
      };
    }
  };

  const response = await runTosAnalysisAgent({
    question: "Can I cancel my subscription?",
    clauses: SYNTHETIC_SUBSCRIPTION_DOC,
    client: mockClient,
    provider: nullProvider
  });

  assert.equal(response.success, true);
  assert.equal(response.qa.available, false);
  assert.equal(response.qa.grounded, false);
});
