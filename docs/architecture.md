# PrismClause (ToS Red Flag Scanner) — System Architecture Specification

**Project:** PrismClause / ToS Red Flag Scanner
**Document Version:** 3.0 (Consolidated Master Architecture)
**Status:** Canonical Technical Architecture
**Audience:** System Architects, Core Developers, and Technical Evaluators

---

## 1. System Overview & Hybrid Topology

PrismClause is an AI-powered legal document intelligence platform engineered to analyze consumer Terms of Service, Privacy Policies, and Software License Agreements. The system implements a **local-first, privacy-preserving hybrid architecture** combining high-speed deterministic pattern matching with dense semantic vector search, large language model generation, and independent Natural Language Inference (NLI) cross-encoder verification.

The user interface is intentionally streamlined into a focused **Analyze** workflow supporting direct text paste, document URL scraping, and PDF file uploads, complemented by an in-situ Manifest V3 Chrome Extension.

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                SYSTEM TOPOLOGY                                  │
└─────────────────────────────────────────────────────────────────────────────────┘

 [ Web Browser Client ]                 [ Chrome MV3 Extension ]
   ├─ Analyze Interface (HTML5/CSS3)      ├─ Active Tab DOM Inspector
   ├─ Ephemeral Session State             ├─ Document Detection & Hub Discovery
   └─ api-client.js (Bearer Auth)         └─ In-Situ Text Extractor (dom-extractor.js)
            │                                      │
            │ HTTP / REST (JSON)                   │ HTTP / REST (JSON)
            ▼                                      ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                    NODE.JS EXPRESS API GATEWAY (127.0.0.1:3000)                 │
│                                                                                 │
│  ├─ Middleware Pipeline: Helmet CSP, CORS Whitelist, Tiered Rate Limiting       │
│  ├─ Authentication: Constant-Time Bearer Token Validator (crypto.timingSafeEqual)│
│  ├─ Document Ingestion: SSRF-Safe Cheerio Scraper, PDF Parser, Text Normalizer   │
│  ├─ Deterministic Rule Engine: 14 Canonical Risk Categories & Regex Heuristics   │
│  ├─ Readability Analyzer: Flesch Reading Ease & Flesch-Kincaid Grade Level      │
│  ├─ Dual-Engine Q&A Orchestrator:                                               │
│  │    ├─ Engine 1: Procedural 9-Stage RAG Pipeline (Production Default)         │
│  │    └─ Engine 2: LangGraph State Machine DAG (ENABLE_LANGGRAPH_QA Feature Flag)│
│  └─ Supporting Domain Engines (Headless REST APIs):                              │
│       ├─ Statutory Compliance Auditor (US, CA, EU, UK, IN Frameworks)          │
│       ├─ Contract Negotiation & Word-Level LCS Redline Differ                   │
│       ├─ Comparative Sector Benchmarking (Empirical Percentiles)                │
│       └─ Multi-Vendor Stack & Policy Drift Analyzers                            │
└───────────────────────────────────────┬─────────────────────────────────────────┘
                                        │
             ┌──────────────────────────┴──────────────────────────┐
             │ Internal HTTP Bridge (127.0.0.1:8000)                │ External HTTPS (TLS 1.3)
             │ Header: X-Internal-Token                            │ Header: x-goog-api-key
             ▼                                                     ▼
┌─────────────────────────────────────────┐             ┌─────────────────────────┐
│   PYTHON FASTAPI AI MICROSERVICE        │             │    GOOGLE GEMINI API    │
│            (127.0.0.1:8000)             │             │                         │
│                                         │             │  ├─ gemini-2.5-pro      │
│  ├─ Internal Auth: compare_digest       │             │     (Primary Explainer) │
│  ├─ Embeddings: all-MiniLM-L6-v2 (384d) │             │  ├─ gemini-3.5-flash-   │
│  ├─ Vector DB: ChromaDB EphemeralClient │             │     lite (Fallback)     │
│  │    (Document-Scoped Collections)     │             │  └─ Structured JSON Mode│
│  └─ NLI Verification Engine:            │             └─────────────────────────┘
│       cross-encoder/nli-deberta-v3-base │
│       (PyTorch CPU Classification)      │
└─────────────────────────────────────────┘
```

---

## 2. Document Ingestion Subsystem

The ingestion layer normalizes arbitrary legal agreements into standardized, segmented clauses while enforcing rigorous security boundaries.

### 2.1 Ingestion Channels
1. **Raw Text Ingestion (`backend/src/ingestion/text/text-ingest.js`):**
   - Canonical `ingestRawText(text, metadata)` entry point used across controllers and scanners.
   - Cleans invisible formatting, normalizes line endings (`\r\n` $\rightarrow$ `\n`), enforces character boundaries, and partitions text into numbered clause segments (`seg_1`, `seg_2`, ...).
2. **PDF Ingestion (`backend/src/ingestion/pdf/document-processor.js`):**
   - Receives multipart file uploads via Multer backed by `MemoryStorage` (maximum 10MB).
   - Validates magic bytes (`%PDF-`) to reject disguised malicious files before parsing.
   - Extracts page text using `pdf-parse` in memory; zero bytes are written to disk.
3. **URL Ingestion (`backend/src/ingestion/url/url-fetcher.js`):**
   - Fetches remote policies via Axios with custom User-Agent headers.
   - Enforces strict Server-Side Request Forgery (SSRF) controls blocking IPv4 loopback, private RFC-1918 subnets, link-local addresses (`169.254.169.254`), and cloud instance metadata endpoints.
   - Extracts semantic legal text using Cheerio, stripping non-content elements (`<script>`, `<style>`, `<nav>`, `<footer>`, `<header>`).
4. **Browser Extension In-Situ Extraction (`extension/content/dom-extractor.js`):**
   - Evaluates on-page DOM elements, scoring nodes based on text density and paragraph counts to isolate pure contract provisions without advertising or navigation noise.

### 2.2 Segment Normalization & Contract Format
All ingestion paths emit a uniform internal representation:
```json
{
  "id": "doc_e4b1a8f9c0",
  "text": "Full normalized contract text...",
  "segments": [
    {
      "id": "seg_1",
      "text": "1. Binding Arbitration. Any dispute arising from these terms...",
      "index": 0,
      "wordCount": 18,
      "charCount": 104
    }
  ],
  "metadata": {
    "sourceType": "text",
    "charCount": 104,
    "wordCount": 18,
    "segmentCount": 1,
    "ingestedAt": "2026-11-26T00:00:00.000Z"
  }
}
```

---

## 3. Deterministic Risk Analysis & Readability Engine

Before engaging expensive AI models, the contract is evaluated by a fast, deterministic rule engine executing in $< 50\text{ ms}$.

### 3.1 14 Canonical Risk Categories
The deterministic engine evaluates clauses across 14 high-impact consumer risk domains defined in `backend/src/analysis/risk-categories.js`:

| Category ID | Display Name | Baseline Severity | Primary Legal Risk |
| :--- | :--- | :---: | :--- |
| `ARBITRATION` | Mandatory Binding Arbitration | **HIGH** | Deprives consumer of constitutional right to jury trial. |
| `CLASS_ACTION_WAIVER` | Class Action Waiver | **HIGH** | Eliminates aggregate claims, rendering low-dollar individual disputes uneconomical. |
| `UNILATERAL_CHANGE` | Unilateral Terms Modification | **HIGH** | Permits vendor to alter terms without notice or affirmative consent. |
| `CONTENT_LICENSE` | Broad IP & Content Licensing | **HIGH** | Grants vendor perpetual, irrevocable, royalty-free sublicensing rights to user content. |
| `DATA_SHARING` | Third-Party Data Sharing & Sale | **HIGH** | Monetizes personal data and behavioral telemetries with external brokers. |
| `AUTO_RENEWAL` | Automatic Subscription Renewal | **MEDIUM** | Traps users in recurring billing cycles without affirmative renewal confirmations. |
| `LIABILITY_LIMIT` | Complete Liability Limitation | **MEDIUM** | Caps damages to nominal amounts (\$50 to \$100 or fees paid in past 12 months). |
| `TRACKING_PROFILING` | Cross-Device Tracking & Profiling | **MEDIUM** | Constructs persistent behavioral advertising profiles. |
| `JURISDICTION_VENUE` | Restrictive Foreign Venue | **MEDIUM** | Forces consumers to litigate in distant jurisdictions favoring the vendor. |
| `ACCOUNT_TERMINATION` | Unilateral Account Termination | **MEDIUM** | Allows immediate account suspension and data forfeiture without cause. |
| `INDEMNIFICATION` | Broad Consumer Indemnification | **MEDIUM** | Shifts vendor third-party legal costs and liabilities onto the user. |
| `WAIVER_OF_RIGHTS` | Statutory Rights Disclaimer | **LOW** | Disclaims implied warranties of merchantability and fitness. |
| `CONFIDENTIALITY` | Nondisclosure of Disputes | **LOW** | Gag clauses barring users from publicizing complaints or arbitration results. |
| `GOVERNING_LAW` | Restrictive Governing Law | **LOW** | Subjects agreements to vendor-favorable corporate statutory jurisdictions. |

### 3.2 Readability Scoring
`backend/src/analysis/readability/readability-scorer.js` analyzes sentence complexity and syllable counts:
- **Flesch Reading Ease Score:** Calibrated from 0 to 100 ($90\text{--}100$ very easy; $0\text{--}30$ extremely confusing legal jargon).
- **Flesch-Kincaid Grade Level:** Computes equivalent US academic schooling grade required for comprehension:
  $$\text{Grade} = 0.39 \left(\frac{\text{total words}}{\text{total sentences}}\right) + 11.8 \left(\frac{\text{total syllables}}{\text{total words}}\right) - 15.59$$

---

## 4. Dual-Engine RAG & Evidence Grounding

To guarantee factual precision and eliminate hallucinations, PrismClause orchestrates a **Dual-Engine Retrieval-Augmented Generation (RAG)** pipeline.

### 4.1 Engine 1: Procedural RAG Pipeline (Production Default)
The production pipeline executes a strictly sequential, fail-safe 9-stage lifecycle:
1. **Input Validation:** Enforces character bounds (3 to 500 characters) and caps maximum clauses at 1,000.
2. **Ephemeral Indexing:** Embeds clauses via Python `all-MiniLM-L6-v2` and indexes dense 384-d vectors into a document-scoped ChromaDB collection (`doc_<id>`).
3. **Semantic Vector Query:** Executes Top-$K$ ($K=8$) cosine similarity search against the user question.
4. **Lexical Fallback:** If vector similarity returns zero results or the AI service is unavailable, tokenizes keywords to retrieve fallback candidate clauses.
5. **Exception Clause Expansion:** Scans adjacent segments for statutory exceptions (e.g., California consumer rights or arbitration opt-out windows).
6. **LLM Generative Grounding:** Constructs a prompt bounding Google Gemini (`gemini-2.5-pro` with `gemini-3.5-flash-lite` fallback). Gemini is strictly instructed to return structured JSON grounded solely in provided clauses.
7. **Refusal Guard:** If Gemini indicates `grounded: false` or returns an unanswerable refusal, the system flags the response as ungrounded and immediately bypasses NLI to avoid false contradiction flags.
8. **Independent DeBERTa NLI Verification:** For grounded responses, sends (Premise = Clause, Hypothesis = Generated Answer) to the Python cross-encoder.
9. **Unconditional Ephemeral Teardown:** Guarantees deletion of the ChromaDB vector collection inside a `finally` block regardless of query success or error.

### 4.2 Engine 2: PrismClause ToS Analysis Agent Coordinator (`ENABLE_LANGGRAPH_QA=true`)

When `ENABLE_LANGGRAPH_QA=true`, the Express API controller delegates analysis to the **PrismClause ToS Analysis Agent** (`backend/src/rag/agent/tos-analysis-agent.js`).

The Agent functions as a dedicated, standalone coordinator that bridges user-facing HTTP controllers with LangChain capabilities and LangGraph workflow orchestration:

```mermaid
flowchart TD
    subgraph Client Tier
        Controller["Express API Controller<br/>(POST /api/analyze/qa)"]
    end

    subgraph Agent Coordinator
        Agent["PrismClause ToS Analysis Agent<br/>(backend/src/rag/agent/tos-analysis-agent.js)"]
    end

    subgraph LangChain Tier
        Tools["LangChain Tools (6)<br/>search_clauses, analyze_risk, explain_clause,<br/>get_document_summary, compare_versions, verify_answer"]
        Schemas["Zod Output Schemas & Prompts<br/>(output-schemas.js, prompt-templates.js)"]
    end

    subgraph LangGraph State Machine
        Graph["LangGraph 9-Stage Directed Workflow<br/>State Annotation: QaGraphAnnotation"]
        V["1. validate_input"]
        CI["2. classify_intent"]
        RS["3. reason_and_select_tools"]
        ET["4. execute_tools"]
        PC["5. prepare_context"]
        GA["6. generate_answer (Gemini)"]
        VG{"7. validate_grounding"}
        VN["8. verify_nli (DeBERTa)"]
        FR["9. format_response"]
    end

    subgraph Python AI Microservice
        FastAPI["FastAPI NLP Services<br/>ChromaDB, FastEmbed, DeBERTa-v3 NLI"]
    end

    Controller -->|Invokes Agent| Agent
    Agent -->|Coordinates| Tools
    Agent -->|Executes Workflow| Graph
    Graph --> V --> CI --> RS
    RS --> ET
    ET -.->|Calls| Tools
    RS --> PC
    ET --> PC --> GA --> VG
    VG -- "grounded: true" --> VN
    VG -- "grounded: false" --> FR
    VN --> FR
    VN <-->|HTTP REST| FastAPI
    Tools <-->|Vector Retrieval & NLI| FastAPI
    Agent -->|Returns Envelope| Controller
```

#### 4.2.1 Architectural Responsibilities & Separation of Concerns

```text
Express API Controller
        │
        ▼
PrismClause ToS Analysis Agent (Coordinator)
        ├── LangChain
        │       ├── Tool Definitions & Schemas (search, risk, explain, summary, diff, verify)
        │       └── Prompt Templates & Model Integration
        │
        └── LangGraph
                ├── State Machine & Graph Annotation (QaGraphAnnotation)
                ├── Workflow Orchestration & Conditional Routing
                ├── Resilient Tool Execution & Evidence Fusion
                ├── Grounding Validation (Refusal Invariant)
                └── DeBERTa NLI Factual Entailment Verification
                        │
                        ▼
                Final Agent Response Envelope
```

1. **PrismClause ToS Analysis Agent (`backend/src/rag/agent/tos-analysis-agent.js`):**
   - Central coordinator accepting the user's question, document clauses, and execution context.
   - Normalizes input parameters without duplicating retrieval or inference.
   - Provides clean entry point (`tosAnalysisAgent.analyze()`, `runTosAnalysisAgent()`).
   - Invokes the compiled LangGraph workflow through its established runner interface (`executeLangGraphQa`).
   - Annotates coordinator metadata (`qa.agent.coordinator = "tos_analysis_agent"`).
2. **LangChain Foundation (`backend/src/rag/langchain/`):**
   - Provides 6 standard structured tools wrapping internal project engines.
   - Exposes Zod output schemas and prompt template builders (`buildQaPromptVariables`).
3. **LangGraph State Machine (`backend/src/rag/langgraph/`):**
   - Manages state progression through 9 deterministic and generative stages.
   - Controls cyclic tool reasoning (`maxToolCalls` bound) and Refusal Invariant guarding.

#### 4.2.1 The 9-Stage Agent Lifecycle
1. **`validate_input`:** Enforces question length (3 to 500 chars), validates clause count ($\le 1{,}000$), sanitizes inputs, and assigns ephemeral request and session identifiers.
2. **`classify_intent`:** Analyzes semantic query patterns across 5 discrete intent categories:
   - `RISK_ASSESSMENT`: Focuses on legal red flags, high-risk liabilities, and waivers.
   - `CLAUSE_EXPLANATION`: Plain-English breakdown of specific clause provisions.
   - `DOCUMENT_SUMMARY`: High-level readability score, clause statistics, and dominant risk areas.
   - `VERSION_COMPARISON`: Word-level additions/deletions and directional risk delta between contract versions.
   - `QUESTION_ANSWERING`: Direct contractual inquiries regarding user rights, cancellation, or data handling.
3. **`reason_and_select_tools`:** Evaluates classified intent and current iteration count against `maxToolCalls` (default: 5) to select the optimal minimal tool plan.
4. **`execute_tools`:** Invokes selected LangChain tools in a protected harness with 8-second execution timeouts, schema validation, and error shielding.
5. **`prepare_context`:** Merges tool results and retrieved clauses into formatted `preparedContext` and verifies evidence sufficiency.
6. **`generate_answer`:** Prompts Google Gemini with evidence-grounded prompt templates to emit strictly structured JSON.
7. **`validate_grounding`:** Verifies returned clause IDs against actual document evidence and enforces the Refusal Invariant (if ungrounded, skips NLI to avoid false contradictions).
8. **`verify_nli`:** Dispatches factual premises and generated claims to the local DeBERTa-v3 cross-encoder microservice for entailment verification.
9. **`format_response`:** Constructs the final JSON envelope containing the Q&A answer, evidence citations, NLI validation status, and comprehensive `agent` execution metadata.

### 4.3 Reusable LangChain Tool Suite (`backend/src/rag/langchain/tools.js`)
PrismClause wraps internal project engines into 6 standard LangChain structured tools:
1. **`search_clauses`:** Semantic vector retrieval via ChromaDB with lexical fallback and statutory exception expansion.
2. **`analyze_risk`:** Deterministic 14-category legal rule engine evaluating severity levels (`HIGH`, `MEDIUM`, `LOW`, `INFO`).
3. **`explain_clause`:** Plain-English breakdown and practical consumer takeaway extraction for individual clauses.
4. **`get_document_summary`:** Comprehensive legal complexity profile with Flesch readability scores and dominant risk distributions.
5. **`compare_versions`:** Dynamic programming Longest Common Subsequence (LCS) word-level diffing and directional risk trajectory (`INCREASED_RISK`, `NEUTRAL`, `DECREASED_RISK`).
6. **`verify_answer`:** Factual entailment verification against source clauses using the local DeBERTa NLI cross-encoder.

- **State Annotation (`QaGraphAnnotation`):** Enforces static type definitions over all channels (`question`, `documentId`, `userId`, `sessionId`, `intent`, `selectedTools`, `toolPlan`, `toolResults`, `preparedContext`, `draftAnswer`, `grounded`, `nliValidation`, `finalResponse`).
- **Iteration Bound Safeguards:** `maxToolCalls` (default: 5) strictly bounds agent loops, preventing runaway recursion.
- **At-Most-Once LLM Guard:** Guarantees that Google Gemini is invoked at most once per user request.
- **Microsecond Overhead:** Empirical benchmarking demonstrates that LangGraph StateGraph compilation adds only $\approx 6.07\text{ ms}$ of overhead compared to the procedural pipeline.

---

## 5. Independent Natural Language Inference (NLI) Verification

Generative AI models are prone to subtle over-generalization. PrismClause incorporates an **independent cross-encoder** (`cross-encoder/nli-deberta-v3-base`) running locally on CPU in the Python microservice to verify that the generated answer is mathematically entailed by the retrieved contract text.

### 5.1 NLI Classification Formulation
Given a retrieved contract clause as Premise ($P$) and the generated plain-English answer as Hypothesis ($H$), the sequence classification model emits unnormalized logit scores:
$$\mathbf{z} = [z_{\text{contradiction}}, z_{\text{neutral}}, z_{\text{entailment}}]$$

The classification probabilities are computed via Softmax:
$$P(\text{class}_i) = \frac{e^{z_i}}{\sum_{j=1}^{3} e^{z_j}}$$

### 5.2 Verification Decision Matrix
- **`SUPPORTED` (Entailment):** $P(\text{entailment}) \ge 0.50$ and $P(\text{contradiction}) < 0.25$. The answer is factually proven by the clause.
- **`CONTRADICTED` (Contradiction):** $P(\text{contradiction}) \ge 0.50$. The answer asserts rights or obligations contrary to the contract text.
- **`UNCERTAIN` (Neutral / Ambiguous):** Neither condition is met, or the answer synthesizes knowledge beyond the verbatim text.

```
┌────────────────────────────────────────────────────────────┐
│                    NLI STATUS BADGES                       │
├────────────────────────────────────────────────────────────┤
│  [SUPPORTED]   Entailment >= 50%  ──► Factually Grounded   │
│  [CONTRADICT]  Contradiction >= 50% ──► Hallucination Alert│
│  [UNCERTAIN]   Neutral / Out-of-Scope ──► Unverified Claim │
└────────────────────────────────────────────────────────────┘
```

---

## 6. Supporting Headless Domain Engines (REST APIs)

While the user interface is focused strictly on the Analyze page, the backend preserves modular, production-ready headless engines available to API clients and automated workflows:

### 6.1 Statutory Regulatory Compliance Auditor (`backend/src/compliance/`)
Evaluates contract clauses against specific consumer protection statutory regimes:
- **US Federal:** FTC Act § 5 (Unfair/Deceptive Practices), Federal Arbitration Act (9 U.S.C. § 2), ROSCA Negative Option Rule.
- **California:** CCPA/CPRA, Consumer Legal Remedies Act (Cal. Civ. Code § 1750), Automatic Renewal Law (Bus. & Prof. Code § 17600).
- **European Union:** General Data Protection Regulation (GDPR Arts. 6, 7, 12, 17), Unfair Contract Terms Directive (93/13/EEC).
- **United Kingdom:** Consumer Rights Act 2015 (Schedule 2 Unfair Terms).
- **India:** Consumer Protection Act 2019 (Section 2(46) Unfair Contracts).
*Accessible via:* `POST /api/compliance/audit` and `GET /api/compliance/jurisdictions`.

### 6.2 Negotiation & Word-Level Redline Engine (`backend/src/negotiation/`)
- Computes character- and word-level token diffs using a pure dynamic programming Longest Common Subsequence (LCS) algorithm.
- Emits structured diff chunks (`insert`, `delete`, `equal`) and formatted HTML tags (`<ins>`, `<del>`).
- Assembles attorney-vetted fair counter-proposals across 3 negotiation postures (`BALANCED`, `AGGRESSIVE`, `CONSERVATIVE`) into execution-ready Contract Amendment Riders.
*Accessible via:* `POST /api/negotiation/amendment`, `POST /api/negotiation/diff`, and `POST /api/negotiation/rider`.

### 6.3 Empirical Sector Benchmarking Engine (`backend/src/benchmarks/`)
- Evaluates vendor restrictiveness against empirical datasets across 5 industry sectors (`SAAS_CLOUD`, `SOCIAL_MEDIA`, `ECOMMERCE`, `CONSUMER_APPS`, `GENERAL`).
- Emits restrictiveness percentiles ($5^{\text{th}}$ to $99^{\text{th}}$ percentile) and flags outlier provisions.
*Accessible via:* Embedded in analysis pipeline or standalone evaluation scripts.

### 6.4 Clause Comparison & Version Trajectory (`backend/src/analysis/semantic/clause-comparator.js`)
- Semantic and lexical clause diffing tracking added, modified, and removed terms across policy versions.
- Evaluates directional risk drift (INCREASED, DECREASED, NEUTRAL) and word-level changes.
*Accessible via:* `POST /api/analyze/compare` and the `compare_versions` LangChain tool.

---

## 7. Zero-Retention Privacy Architecture

PrismClause operates under a strict **zero permanent data retention** runtime guarantee:
1. **Volatile RAM Processing:** Raw contract text, user questions, and generated answers reside exclusively in volatile V8 and Python process heap memory.
2. **Ephemeral Vector Collections:** ChromaDB is instantiated via `chromadb.EphemeralClient()`. Collections are dynamically provisioned with unique request IDs (`doc_<uuid>`) and explicitly deleted upon query completion inside `finally` blocks.
3. **No Database Persistence:** The system operates without MongoDB, PostgreSQL, SQLite, or Redis databases. No session records or user documents are written to persistent disk storage.
4. **Audit Log Privacy Hygiene:** Operational loggers (`logger.js`) log only execution metadata (HTTP status codes, elapsed durations, character counts, NLI verdicts). Verbatim legal text, user queries, and authorization tokens are strictly redacted.
