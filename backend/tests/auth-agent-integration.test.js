import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";

import { createAuthMiddleware } from "../src/security/auth.js";
import { qaDocumentController } from "../src/api/controllers/analyze.controller.js";
import { scanPolicyController } from "../src/api/controllers/scan.controller.js";
import { tosAnalysisAgent } from "../src/rag/agent/index.js";
import { config } from "../src/config/env.js";
import {
  analyzeConfirmedPolicy,
  queryPolicyDocument
} from "../../extension/background/service-worker.js";

const VALID_TOKEN = "tos_test_auth_agent_token_abcdef123456";
const INVALID_TOKEN = "tos_wrong_token_99999999999999999999";

const SAMPLE_CLAUSES = [
  {
    clauseId: "clause_1",
    text: "Your subscription will automatically renew every month unless cancelled at least 48 hours before the billing date.",
    section: "Subscriptions"
  },
  {
    clauseId: "clause_2",
    text: "All fees are strictly non-refundable once billed.",
    section: "Billing"
  }
];

function createMockAiProvider(overrides = {}) {
  return {
    name: "mock-gemini",
    isAvailable: () => true,
    answerQuestion: async () => ({
      available: true,
      data: {
        answer: "Subscription renews automatically each month and fees are non-refundable.",
        grounded: true,
        confidence: 0.95,
        relevantClauseIds: ["clause_1", "clause_2"]
      }
    }),
    ...overrides
  };
}

function createMockAiClient(overrides = {}) {
  return {
    isAvailable: () => true,
    queryVectors: async () => ({
      available: true,
      results: [
        { clauseId: "clause_1", text: SAMPLE_CLAUSES[0].text, similarity: 0.92, similarityScore: 0.92 },
        { clauseId: "clause_2", text: SAMPLE_CLAUSES[1].text, similarity: 0.88, similarityScore: 0.88 }
      ]
    }),
    validateNli: async () => ({
      available: true,
      validation: { status: "supported", label: "entailment" }
    }),
    verifyNliGrounding: async () => ({
      status: "supported",
      label: "entailment",
      scores: { entailment: 0.98, neutral: 0.01, contradiction: 0.01 },
      bestClauseId: "clause_1",
      clauseEvaluations: [
        { clauseId: "clause_1", label: "entailment", scores: { entailment: 0.98, neutral: 0.01, contradiction: 0.01 } }
      ],
      compositeEvaluation: { status: "supported", highestContradictionScore: 0.01 }
    }),
    ...overrides
  };
}

/**
 * Helper to create an isolated Express app with auth and QA routes.
 */
function buildTestApp({ authEnabled = true, tokens = [VALID_TOKEN] } = {}) {
  const app = express();
  app.use(express.json());

  app.locals.aiProvider = createMockAiProvider();
  app.locals.aiClient = createMockAiClient();

  const authMiddleware = createAuthMiddleware({ enabled: authEnabled, tokens });
  app.use("/api", authMiddleware);

  app.post("/api/analyze/qa", (req, res, next) => {
    return qaDocumentController(req, res, next);
  });

  app.post("/api/scan", (req, res, next) => {
    return scanPolicyController(req, res, next);
  });

  return app;
}

/**
 * Helper to perform HTTP request to test server.
 */
function makeRequest(port, path, { method = "POST", headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (payload && !reqHeaders["Content-Type"]) {
      reqHeaders["Content-Type"] = "application/json";
    }
    if (payload && !reqHeaders["Content-Length"]) {
      reqHeaders["Content-Length"] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method,
        headers: reqHeaders
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          let data;
          try { data = JSON.parse(raw); } catch { data = raw; }
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/* ------------------------------------------------------------------
 * 1. Valid authorization reaches the intended controller
 * ------------------------------------------------------------------ */
test("1. Valid authorization reaches the intended controller", async () => {
  const app = buildTestApp({ authEnabled: true });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = server.address().port;

  try {
    const res = await makeRequest(port, "/api/analyze/qa", {
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      body: {
        question: "Does my subscription renew automatically?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.qa);
    assert.match(res.body.qa.answer, /renew/i);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

/* ------------------------------------------------------------------
 * 2. Missing authorization returns the expected authentication error
 * ------------------------------------------------------------------ */
test("2. Missing authorization returns the expected authentication error", async () => {
  const app = buildTestApp({ authEnabled: true });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = server.address().port;

  try {
    // A. Missing Authorization header completely
    const unauthRes = await makeRequest(port, "/api/analyze/qa", {
      body: {
        question: "Does my subscription renew automatically?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });

    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.body.error, "Authorization header is missing.");
    assert.match(unauthRes.headers["www-authenticate"], /Bearer/);

    // B. Missing Authorization on /api/scan endpoint
    const scanUnauthRes = await makeRequest(port, "/api/scan", {
      body: {
        policyText: "A".repeat(600),
        scanMode: "broad"
      }
    });

    assert.equal(scanUnauthRes.status, 401);
    assert.equal(scanUnauthRes.body.error, "Authorization header is missing.");

    // C. Malformed / Invalid token
    const invalidTokenRes = await makeRequest(port, "/api/analyze/qa", {
      headers: { authorization: `Bearer ${INVALID_TOKEN}` },
      body: {
        question: "Does my subscription renew automatically?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });

    assert.equal(invalidTokenRes.status, 401);
    assert.match(invalidTokenRes.body.error, /invalid or expired/i);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

/* ------------------------------------------------------------------
 * 3. The extension analysis request includes the required authorization
 * ------------------------------------------------------------------ */
test("3. The extension analysis request includes the required authorization", async () => {
  let receivedScanAuth = null;
  let receivedQaAuth = null;

  const mockServer = http.createServer((req, res) => {
    if (req.url === "/api/scan") {
      receivedScanAuth = req.headers["authorization"] || null;
      if (req.headers["authorization"] !== `Bearer ${VALID_TOKEN}`) {
        res.writeHead(401, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "Authorization header is missing." }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ success: true, flags: [], segments: [] }));
    }

    if (req.url === "/api/analyze/qa") {
      receivedQaAuth = req.headers["authorization"] || null;
      if (req.headers["authorization"] !== `Bearer ${VALID_TOKEN}`) {
        res.writeHead(401, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "Authorization header is missing." }));
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ success: true, qa: { answer: "Grounded answer", grounded: true } }));
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((r) => mockServer.listen(0, "127.0.0.1", r));
  const port = mockServer.address().port;
  const targetBaseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Extension analyzeConfirmedPolicy passes configured token
    const scanPayload = {
      candidate: { url: "https://example.com/terms", category: "TERMS" },
      extractedText: "A".repeat(600),
      confirmed: true,
      documentType: "TERMS"
    };

    const scanResult = await analyzeConfirmedPolicy(scanPayload, targetBaseUrl, VALID_TOKEN);
    assert.equal(scanResult.ok, true);
    assert.equal(receivedScanAuth, `Bearer ${VALID_TOKEN}`);

    // 2. Extension queryPolicyDocument passes configured token
    const qaPayload = {
      question: "Can I get a refund?",
      policyText: "A".repeat(600),
      documentType: "TERMS"
    };

    const qaResult = await queryPolicyDocument(qaPayload, targetBaseUrl, VALID_TOKEN);
    assert.equal(qaResult.ok, true);
    assert.equal(receivedQaAuth, `Bearer ${VALID_TOKEN}`);

    // 3. Extension analysis request rejects when token is missing
    const unauthScanResult = await analyzeConfirmedPolicy(scanPayload, targetBaseUrl, "");
    assert.equal(unauthScanResult.ok, false);
    assert.equal(unauthScanResult.status, 401);
  } finally {
    await new Promise((r) => mockServer.close(r));
  }
});

/* ------------------------------------------------------------------
 * 4. Authentication failure does not invoke the ToS Analysis Agent
 * ------------------------------------------------------------------ */
test("4. Authentication failure does not invoke the ToS Analysis Agent", async () => {
  const origAnalyze = tosAnalysisAgent.analyze;
  let agentCallCount = 0;

  tosAnalysisAgent.analyze = async (...args) => {
    agentCallCount += 1;
    return origAnalyze.apply(tosAnalysisAgent, args);
  };

  const app = buildTestApp({ authEnabled: true });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = server.address().port;

  try {
    // Request without token
    const res1 = await makeRequest(port, "/api/analyze/qa", {
      body: {
        question: "Does my subscription renew automatically?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });
    assert.equal(res1.status, 401);
    assert.equal(agentCallCount, 0, "Agent must not be invoked on missing auth");

    // Request with invalid token
    const res2 = await makeRequest(port, "/api/analyze/qa", {
      headers: { authorization: `Bearer ${INVALID_TOKEN}` },
      body: {
        question: "Does my subscription renew automatically?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });
    assert.equal(res2.status, 401);
    assert.equal(agentCallCount, 0, "Agent must not be invoked on invalid auth");
  } finally {
    tosAnalysisAgent.analyze = origAnalyze;
    await new Promise((r) => server.close(r));
  }
});

/* ------------------------------------------------------------------
 * 5. Successful authorization allows the controller to invoke the dedicated agent
 * ------------------------------------------------------------------ */
test("5. Successful authorization allows the controller to invoke the dedicated agent", async () => {
  const origEnableLangGraph = config.ai.enableLangGraphQa;
  config.ai.enableLangGraphQa = true;

  const app = buildTestApp({ authEnabled: true });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = server.address().port;

  try {
    const res = await makeRequest(port, "/api/analyze/qa", {
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      body: {
        question: "Does this subscription renew automatically?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.qa);
    // Dedicated agent coordinator metadata verification
    assert.equal(res.body.qa.agent.coordinator, "tos_analysis_agent");
    assert.ok(Array.isArray(res.body.qa.agent.selectedTools));
    assert.ok(res.body.qa.agent.intent);
  } finally {
    config.ai.enableLangGraphQa = origEnableLangGraph;
    await new Promise((r) => server.close(r));
  }
});

/* ------------------------------------------------------------------
 * 6. Existing procedural fallback and feature flag behavior remain unchanged
 * ------------------------------------------------------------------ */
test("6. Existing procedural fallback and feature flag behavior remain unchanged", async () => {
  const origEnableLangGraph = config.ai.enableLangGraphQa;

  const app = buildTestApp({ authEnabled: true });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = server.address().port;

  try {
    // A. Procedural mode when flag is false
    config.ai.enableLangGraphQa = false;
    const procRes = await makeRequest(port, "/api/analyze/qa", {
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      body: {
        question: "Can I cancel my subscription?",
        clauses: SAMPLE_CLAUSES,
        documentType: "TERMS"
      }
    });

    assert.equal(procRes.status, 200);
    assert.equal(procRes.body.success, true);
    assert.equal(procRes.body.qa.agent, null, "Procedural engine returns agent: null");

    // B. Graceful fallback when agent coordinator encounters unexpected failure
    config.ai.enableLangGraphQa = true;
    const origAnalyze = tosAnalysisAgent.analyze;
    tosAnalysisAgent.analyze = async () => {
      throw new Error("Simulated upstream agent graph error");
    };

    try {
      const fallbackRes = await makeRequest(port, "/api/analyze/qa", {
        headers: { authorization: `Bearer ${VALID_TOKEN}` },
        body: {
          question: "Can I cancel my subscription?",
          clauses: SAMPLE_CLAUSES,
          documentType: "TERMS"
        }
      });

      assert.equal(fallbackRes.status, 200);
      assert.equal(fallbackRes.body.success, true);
      assert.equal(fallbackRes.body.qa.agent, null, "Falls back to procedural Q&A on agent failure");
      assert.ok(fallbackRes.body.qa.answer);
    } finally {
      tosAnalysisAgent.analyze = origAnalyze;
    }
  } finally {
    config.ai.enableLangGraphQa = origEnableLangGraph;
    await new Promise((r) => server.close(r));
  }
});
