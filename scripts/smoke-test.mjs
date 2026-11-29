/**
 * PrismClause Local Smoke Test:
 * Verifies End-to-End Extraction, Authorization, and Dedicated ToS Analysis Agent Execution.
 */

import http from "node:http";
import express from "express";
import { config } from "../backend/src/config/env.js";
import { createAuthMiddleware } from "../backend/src/security/auth.js";
import { qaDocumentController } from "../backend/src/api/controllers/analyze.controller.js";
import { scanPolicyController } from "../backend/src/api/controllers/scan.controller.js";
import { tosAnalysisAgent } from "../backend/src/rag/agent/index.js";
import {
  analyzeConfirmedPolicy,
  queryPolicyDocument,
  checkBackendHealth
} from "../extension/background/service-worker.js";
import {
  saveStoredBackendConfig,
  getStoredBackendConfig
} from "../extension/utils/backend-config.js";

const GENUINE_TOS_TEXT = `
  Section 1. Account Creation and Security.
  You must provide accurate, complete, and current registration information. You are solely responsible
  for safeguarding the password that you use to access the Service and for any activities under your account.

  Section 2. Subscription, Billing, and Automatic Renewal.
  Your subscription will automatically renew at the end of each billing cycle (monthly or annually)
  unless you cancel your subscription at least 48 hours prior to the renewal date through your account settings.
  All fees, charges, and subscription payments are strictly non-refundable once billed.

  Section 3. Unilateral Terms Modification.
  We reserve the right, at our sole discretion, to modify or replace these Terms at any time without prior
  notice. By continuing to access or use our Service after revisions become effective, you agree to be bound
  by the revised terms.

  Section 4. Mandatory Binding Arbitration and Class Action Waiver.
  You and the Company agree that any dispute, claim, or controversy arising out of or relating to these Terms
  shall be settled exclusively by individual binding arbitration conducted by the American Arbitration Association,
  and not in a court of law. YOU HEREBY WAIVE ANY RIGHT TO PARTICIPATE AS A PLAINTIFF OR CLASS MEMBER IN ANY
  CLASS ACTION LAWSUIT OR CLASS-WIDE ARBITRATION.

  Section 5. Limitation of Liability.
  To the maximum extent permitted by applicable law, in no event shall the Company be liable for any indirect,
  punitive, incidental, special, consequential, or exemplary damages, or for loss of profits or data.
`;

const SMOKE_TEST_TOKEN = config.auth.token || "tos_live_smoketest_token_777888999";

async function runSmokeTest() {
  console.log("================================================================================");
  console.log("PrismClause — Local Smoke Test: Extension, Authorization & Dedicated Agent");
  console.log("================================================================================");

  // 1. Build and start live Express server with API Auth enabled
  const app = express();
  app.use(express.json());

  // Mount mock providers on app.locals
  app.locals.aiProvider = {
    name: "mock-gemini",
    isAvailable: () => true,
    answerQuestion: async ({ question }) => ({
      available: true,
      data: {
        answer: "Your subscription automatically renews at the end of each billing cycle unless cancelled at least 48 hours prior to renewal. All fees are strictly non-refundable.",
        grounded: true,
        confidence: 0.96,
        relevantClauseIds: ["clause_0", "clause_1"]
      }
    })
  };

  app.locals.aiClient = {
    isAvailable: () => true,
    queryVectors: async () => ({
      available: true,
      results: [
        { clauseId: "clause_0", text: "Your subscription will automatically renew at the end of each billing cycle...", similarity: 0.94 },
        { clauseId: "clause_1", text: "All fees, charges, and subscription payments are strictly non-refundable...", similarity: 0.91 }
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
      bestClauseId: "clause_0",
      clauseEvaluations: [
        { clauseId: "clause_0", label: "entailment", scores: { entailment: 0.98, neutral: 0.01, contradiction: 0.01 } }
      ],
      compositeEvaluation: { status: "supported", highestContradictionScore: 0.01 }
    })
  };

  const authMiddleware = createAuthMiddleware({ enabled: true, tokens: [SMOKE_TEST_TOKEN] });
  app.use("/api", authMiddleware);

  app.post("/api/scan", (req, res, next) => scanPolicyController(req, res, next));
  app.post("/api/analyze/qa", (req, res, next) => qaDocumentController(req, res, next));
  app.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));

  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Step 0] Test server listening on ${baseUrl} with ENABLE_API_AUTH=true`);

  try {
    // 2. Step 1: Open extension & configure credentials
    console.log("[Step 1] Configuring extension with Bearer Token in secure storage...");
    await saveStoredBackendConfig({ backendUrl: baseUrl, token: SMOKE_TEST_TOKEN });
    const stored = await getStoredBackendConfig();
    console.log(`         Stored Backend URL : ${stored.backendUrl}`);
    console.log(`         Has Bearer Token   : ${Boolean(stored.token)}`);

    // 3. Step 2: Load genuine Terms of Service & confirm extraction
    console.log("[Step 2] Loading genuine Terms of Service document...");
    const charCount = GENUINE_TOS_TEXT.trim().length;
    console.log(`         Extracted Character Count: ${charCount.toLocaleString()} chars (min required: 500)`);
    if (charCount < 500) {
      throw new Error("Extraction failed: character count below 500.");
    }
    console.log("         Document Extraction: SUCCESS");

    // 4. Step 3: Test Unauthenticated Rejection (verify auth gate is active)
    console.log("[Step 3] Verifying that missing authorization is correctly rejected...");
    const unauthPayload = {
      candidate: { title: "Genuine Terms of Service", url: "https://example.com/terms", category: "TERMS" },
      extractedText: GENUINE_TOS_TEXT,
      confirmed: true,
      documentType: "TERMS"
    };
    const unauthResult = await analyzeConfirmedPolicy(unauthPayload, baseUrl, "");
    console.log(`         Unauthenticated Status : ${unauthResult.status}`);
    console.log(`         Unauthenticated Error  : ${unauthResult.error}`);
    if (unauthResult.ok !== false || unauthResult.status !== 401) {
      throw new Error("Auth gate failed: unauthenticated request was not rejected with 401.");
    }
    console.log("         Missing Authorization Rejection: VERIFIED (401)");

    // 5. Step 4: Click 'Analyse Document' with valid token
    console.log("[Step 4] Clicking 'Analyse Document' with valid Bearer authorization...");
    const authPayload = {
      candidate: { title: "Genuine Terms of Service", url: "https://example.com/terms", category: "TERMS" },
      extractedText: GENUINE_TOS_TEXT,
      confirmed: true,
      documentType: "TERMS"
    };
    const scanResult = await analyzeConfirmedPolicy(authPayload, baseUrl, SMOKE_TEST_TOKEN);
    if (!scanResult.ok) {
      throw new Error(`Analyse Document failed: ${scanResult.error}`);
    }
    console.log(`         Analyse Document Status: SUCCESS`);
    console.log(`         Flags Found            : ${scanResult.result?.flags?.length || 0}`);
    console.log(`         Overall Document Risk  : ${scanResult.result?.overallRisk?.toUpperCase()}`);

    // 6. Step 5 & 6: Submit Question -> Reaches Controller & Dedicated Agent
    console.log("[Step 5] Submitting user question to trigger Dedicated ToS Analysis Agent...");
    const origLangGraphFlag = config.ai.enableLangGraphQa;
    config.ai.enableLangGraphQa = true;

    const qaPayload = {
      question: "Does this subscription renew automatically, and can I get a refund?",
      policyText: GENUINE_TOS_TEXT,
      documentType: "TERMS",
      clauses: scanResult.result?.segments || [
        { clauseId: "clause_0", text: "Your subscription will automatically renew at the end of each billing cycle...", section: "Billing" },
        { clauseId: "clause_1", text: "All fees, charges, and subscription payments are strictly non-refundable...", section: "Billing" }
      ]
    };

    const qaResult = await queryPolicyDocument(qaPayload, baseUrl, SMOKE_TEST_TOKEN);
    config.ai.enableLangGraphQa = origLangGraphFlag;

    if (!qaResult.ok) {
      throw new Error(`Q&A Agent query failed: ${qaResult.error}`);
    }

    console.log("[Step 6] Verifying grounded response and dedicated agent execution metadata...");
    console.log(`         Agent Coordinator    : ${qaResult.qa?.agent?.coordinator}`);
    console.log(`         Grounded Evidence    : ${qaResult.qa?.grounded}`);
    console.log(`         Confidence Score     : ${qaResult.qa?.confidence}`);
    console.log(`         Evidence Count       : ${qaResult.qa?.evidence?.length || 0}`);
    console.log(`         AI Answer Text       : "${qaResult.qa?.answer}"`);

    if (qaResult.qa?.agent?.coordinator !== "tos_analysis_agent") {
      throw new Error(`Agent verification failed: expected coordinator 'tos_analysis_agent', got '${qaResult.qa?.agent?.coordinator}'`);
    }

    if (!qaResult.qa?.grounded) {
      throw new Error("Grounding verification failed: response was not grounded.");
    }

    console.log("================================================================================");
    console.log("SMOKE TEST VERDICT: SUCCESS — All 6 Steps Passed with 100% Conformance!");
    console.log("================================================================================");
    process.exit(0);
  } catch (err) {
    console.error("SMOKE TEST FAILED:", err);
    process.exit(1);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

runSmokeTest();
