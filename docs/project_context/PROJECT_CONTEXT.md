# PrismClause (Terms of Service Red Flag Scanner) — Master Project Context

**Document Code:** `PRISM-CTX-MASTER`
**Location:** `docs/project_context/PROJECT_CONTEXT.md`
**Purpose:** Single Authoritative Source of Truth for College Mini-Project Report, Synopsis, Presentation, and Viva Defense
**Academic Course:** Generative and Agentic Artificial Intelligence Lab (`AD124PE508.2`)
**Department:** Department of Artificial Intelligence and Data Science
**Institution:** D. Y. Patil College of Engineering, Akurdi, Pune – 411044
**Academic Year:** 2026–2027 (TY B.Tech AI & DS, Semester V)

---

## Executive Summary

**PrismClause** is an AI-powered legal intelligence and consumer protection platform designed to analyze Terms of Service (ToS), Privacy Policies, and End User License Agreements (EULAs). It addresses consumer information asymmetry and Large Language Model (LLM) hallucination risks by deploying a **Compound AI System**:

1. **Instant Deterministic Risk Heuristics:** Zero-network heuristic engine scanning 14 high-impact legal risk categories (arbitration waivers, unilateral changes, data sharing, recurring auto-renewals).
2. **Domain-Specific Readability Index:** Measures legal obscurity, sentence density, and legalese jargon concentration (0–100 scale).
3. **Ephemeral Dense Vector Retrieval (RAG):** In-memory semantic clause retrieval powered by `sentence-transformers/all-MiniLM-L6-v2` (384-dimensional dense vectors) and ChromaDB collections (`chromadb.EphemeralClient`).
4. **Structured Generative Synthesis:** Evidence-grounded plain-English explanations via Google Gemini 2.5 Pro governed by Zod schemas (`qaAnswerSchema`).
5. **Adversarial Factual Verification:** Independent local Natural Language Inference (NLI) cross-encoder (`cross-encoder/nli-deberta-v3-base`) calculating mathematical entailment probabilities on CPU.
6. **Agentic Orchestration:** Managed via a formal **LangGraph.js State Machine DAG** (`StateGraph`) with strongly-typed state annotations and conditional refusal routing.
7. **Zero-Retention Privacy Runtime:** No permanent storage of raw agreements, user questions, or embeddings on disk or persistent databases.

---

## 1. Project Specifications & Taxonomy

- **Repository Root:** `D:\TOS red flag scanner`
- **Application Modalities:**
  - **Analyze-Only Web Dashboard:** Vanilla HTML5, CSS3 Glassmorphism, Centralized `api-client.js` (`http://localhost:3000`).
  - **Chrome & Edge Manifest V3 Extension:** In-situ DOM extraction, message sender validation (SEC-EXT-1), tab isolation.
  - **Backend API Gateway:** Node.js Express 5 (`127.0.0.1:3000`).
  - **AI Microservice:** Python 3.13 FastAPI (`127.0.0.1:8000`).
- **Internal Microservice Bridge:** Authenticated via cryptographic `X-Internal-Token` header.
- **Client Security:** Optional Bearer token authorization, strict CORS origin whitelisting, Helmet security headers, Express-Rate-Limit tiered protection, SSRF private IP blocking.

---

## 2. 14 Legal Risk Categories Heuristic Taxonomy

Implemented in [`backend/src/analysis/rule-engine/rule-definitions.js`](file:///d:/TOS%20red%20flag%20scanner/backend/src/analysis/rule-engine/rule-definitions.js):

| Category Code | Canonical Name | Severity | Base Confidence | Key Risks Flagged |
| :---: | :--- | :---: | :---: | :--- |
| `ARBITRATION` | Mandatory Arbitration | `HIGH` | 0.95 | Surrender of constitutional right to court trials and discovery. |
| `CLASS_ACTION_WAIVER` | Class Action Waiver | `HIGH` | 0.94 | Prohibition against joining collective or class-action lawsuits. |
| `USER_CONTENT_RIGHTS` | Broad Content License | `HIGH` | 0.91 | Sweeping, perpetual, royalty-free licenses granted over user data. |
| `AUTO_RENEWAL` | Automatic Renewal | `MEDIUM` | 0.93 | Recurring payments billed automatically without re-authorization. |
| `DATA_RETENTION` | Post-Termination Retention | `MEDIUM` | 0.88 | Company retains user records and telemetry post account closure. |
| `ACCOUNT_CONTROL` | Suspension Without Notice | `HIGH` | 0.92 | Unilateral freezing or termination of user accounts without cause. |
| `TERMINATION_RIGHTS` | Unilateral Termination | `MEDIUM` | 0.89 | Provider discontinues services at will without compensation. |
| `LIABILITY_LIMITATIONS`| Damages Disclaimer | `HIGH` | 0.94 | Disclaims indirect/consequential damages and caps total liability. |
| `INDEMNIFICATION` | User Indemnification | `HIGH` | 0.95 | User must pay company legal defense costs and third-party damages. |
| `PRIVACY_DATA_SHARING`| Third-Party Data Sharing | `MEDIUM` | 0.89 | Sharing or commercial sale of telemetry with advertising partners. |
| `GOVERNING_LAW` | Choice of Law & Venue | `LOW` | 0.90 | Designates remote jurisdiction and state laws governing disputes. |
| `UNILATERAL_CHANGES` | Modifying Terms at Will | `HIGH` | 0.93 | Changes effective immediately upon posting; continued use deemed consent. |
| `DISPUTE_RESOLUTION` | Pre-Dispute Restrictions | `MEDIUM` | 0.88 | Shortened statutes of limitations or mandatory informal negotiation. |
| `REFUND_RESTRICTIONS`| Strict No-Refund Terms | `HIGH` | 0.94 | Non-refundable purchases with zero prorated credits upon cancellation. |

---

## 3. Generative AI, RAG & Verification Architecture

### 3.1 Retrieval-Augmented Generation (RAG)
- **Embedding Model:** `sentence-transformers/all-MiniLM-L6-v2` generating 384-dimensional unit-normalized embeddings.
- **Vector Database:** `chromadb.EphemeralClient` (in-memory, volatile, purged on query completion).
- **Search Metric:** Cosine similarity via inner dot product ($O(1)$ lookup).
- **Context Expansion:** When clause $c_i$ is retrieved, boundary clauses $c_{i-1}$ and $c_{i+1}$ are concatenated to provide complete multi-sentence context.

### 3.2 Generative Synthesis
- **Model:** Google Gemini 2.5 Pro (`gemini-2.5-pro`) via `@langchain/google` (`ChatGoogle`).
- **Temperature:** `0.1`–`0.2` (deterministic synthesis).
- **Structured Output:** Strictly parsed using Zod `qaAnswerSchema` into `{ answer, grounded, confidence, relevantClauseIds }`.

### 3.3 DeBERTa-v3 Cross-Encoder NLI Verification
- **Model:** `cross-encoder/nli-deberta-v3-base` (local CPU inference).
- **Format:** Evaluates concatenated `[CLS] Premise [SEP] Hypothesis [EOS]` through all self-attention layers.
- **Classification Invariant:**
  - $P(\text{entailment}) \ge 0.60 \rightarrow \text{SUPPORTED}$
  - $P(\text{contradiction}) > 0.40 \rightarrow \text{CONTRADICTED}$
  - Otherwise $\rightarrow \text{UNCERTAIN}$
- **Refusal Invariant Guard:** When `grounded === false`, the pipeline skips NLI verification, preserving honest refusal answers and preventing false-alarm contradiction penalties.

---

## 4. LangGraph.js State Machine DAG

Orchestrated in [`backend/src/rag/langgraph/graph-builder.js`](file:///d:/TOS%20red%20flag%20scanner/backend/src/rag/langgraph/graph-builder.js):

- **State Annotation (`QaGraphAnnotation`):** Strongly typed state schema containing `documentId`, `clauses`, `question`, `retrievedClauses`, `geminiResponse`, `nliResult`, and telemetry flags.
- **State Nodes:**
  1. `validate_input`: Validates question text and document clauses.
  2. `prepare_context`: Performs ChromaDB dense retrieval and boundary expansion.
  3. `generate_answer`: Executes Gemini 2.5 Pro with structured Zod parsing.
  4. `validate_grounding`: Inspects LLM confidence and clause citations.
  5. `verify_nli`: Submits evidence premise and generated answer hypothesis to DeBERTa.
  6. `format_response`: Assembles final standardized REST JSON.
- **Dynamic Conditional Edges:**
  - `routeAfterValidation`: Invalid input $\rightarrow$ `format_response`.
  - `routeAfterContext`: Empty context $\rightarrow$ `format_response`.
  - `routeAfterGrounding`: `grounded === false` $\rightarrow$ `format_response` (bypassing NLI).

---

## 5. Verified Quantitative Benchmarks & Test Results

### 5.1 Automated Test Execution Summary
- **Node.js Gateway Backend (`npm test`):** **596 / 596 tests passed (100%)** across 40 suites.
- **Python AI Microservice (`pytest ai-service/tests`):** **73 / 73 tests passed (100%)** across 5 suites.
- **Combined Automated Tests:** **669 / 669 tests passed (100% pass rate)**.

### 5.2 Academic Evaluation Benchmarks (`scripts/evaluate.js`)
- **Personalized Clause Ranking (20 Scenarios):**
  - Mean Precision@5: **99.00%** (Academic Target: $\ge 85.00\%$) $\rightarrow$ **MET [PASS]**
  - Mean Recall@5: **99.00%** (Academic Target: $\ge 85.00\%$) $\rightarrow$ **MET [PASS]**
- **ToS Change Impact Detection (30 Clause Pairs):**
  - Change Magnitude Classification Accuracy: **93.33%**
  - Change Magnitude Macro-F1: **92.06%** (Academic Target: $\ge 85.00\%$) $\rightarrow$ **MET [PASS]**
  - User Risk Delta Classification Accuracy: **100.00%**
  - User Risk Delta Macro-F1: **100.00%** (Academic Target: $\ge 85.00\%$) $\rightarrow$ **MET [PASS]**

---

## 6. Official College Course Outcomes (CO) Alignment

- **Course:** Generative and Agentic Artificial Intelligence Lab (`AD124PE508.2`)
- **Institution:** D. Y. Patil College of Engineering, Akurdi, Pune
- **CO1 (BTL2 - Generative & Prompt Engineering):** Structured prompt engineering, few-shot framing, and Zod output schemas.
- **CO2 (BTL3 - Python & API Integration):** High-throughput FastAPI microservice integrating Sentence Transformers, ChromaDB, and DeBERTa.
- **CO3 (BTL4 - Reasoning & Frameworks):** LangChain.js model adapter and LangGraph state machine with typed annotations.
- **CO4 (BTL5 - RAG Systems):** In-memory dense vector RAG with `all-MiniLM-L6-v2`, ChromaDB, and boundary expansion.
- **CO5 (BTL6 - Collaborative Multi-Agent Systems):** Adversarial verification architecture pairing a generative agent (Gemini) with an objective auditor agent (DeBERTa NLI).

---

## 7. Viva Defense: Top 5 High-Impact Questions & Answers

1. **Why RAG instead of feeding the whole contract into an LLM?**
   *Answer:* Legal contracts exceed 10,000 words. Direct prompting suffers from "lost in the middle" attention degradation, token budget inflation, and lack of auditable citations. RAG constrains context to the top-5 relevant clauses, preventing hallucinations and reducing latency.
2. **Why use both a Bi-Encoder and a Cross-Encoder?**
   *Answer:* A Bi-Encoder (`all-MiniLM-L6-v2`) computes independent vectors in $O(N)$ time for instant dot-product candidate retrieval. A Cross-Encoder (`nli-deberta-v3-base`) runs full token-to-token cross-attention ($O(L^2)$) between the retrieved evidence and the generated answer, providing unmatched factual verification on standard CPUs.
3. **Why skip NLI verification when `grounded: false`?**
   *Answer:* A valid refusal states that the contract does not mention the subject. Because the retrieved clauses discuss other topics, testing this refusal hypothesis against the clauses would cause DeBERTa to flag a false contradiction. Skipping NLI on refusals preserves honesty and prevents false-alarm contradiction penalties.
4. **How do you guarantee zero-retention privacy?**
   *Answer:* ChromaDB runs via `chromadb.EphemeralClient` in RAM; collections are purged in `finally` blocks. LangGraph compiles without persistent checkpointers. No contract text or embeddings are written to disk.
5. **How does the system prevent duplicate Gemini calls on errors?**
   *Answer:* `executeLangGraphQa` maintains an at-most-once call boundary closure variable. If a downstream node fails after Gemini has answered, the catch block recovers the existing answer with NLI marked `SKIPPED` rather than repeating the LLM call.
