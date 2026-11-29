# PrismClause (Terms of Service Red Flag Scanner) — Codebase Analysis

**Document Code:** `PRISM-CTX-02`
**Location:** `docs/project_context/CODEBASE_ANALYSIS.md`

---

## 1. Directory Tree & Structural Layout

The repository is structured as a modular multi-tier application with clear boundaries between the frontend web client, the Express gateway backend, the Python FastAPI microservice, the Manifest V3 browser extension, consolidated documentation, and evaluation test suites.

```text
D:\TOS red flag scanner/
├── package.json                         # Root package manifest & npm scripts
├── package-lock.json                    # Deterministic dependency lockfile
├── .env.example                         # Master environment variable configuration template
├── .gitignore                           # Git repository exclusion rules
├── .dockerignore                        # Docker build context exclusions
├── Dockerfile                           # Production container specification for Node backend
├── README.md                            # Primary project documentation & quickstart
│
├── scripts/                             # Orchestration, testing & evaluation CLI tools
│   ├── start.js                         # Unified concurrent process runner (backend + AI service)
│   ├── test-all.js                      # Master test runner executing all 40 Node.js test suites
│   ├── evaluate.js                      # Quantitative academic evaluation benchmark runner
│   ├── generate-token.mjs               # Cryptographic token generator for X-Internal-Token
│   └── live-test-results.json           # Cached evaluation execution output
│
├── frontend/                            # Focused Analyze-Only Web Client
│   └── public/
│       ├── index.html                   # Single-page Analyze dashboard UI
│       ├── app.js                       # Frontend state management, tab routing & event handlers
│       ├── api-client.js                # Centralized REST client with Bearer auth & URL validation
│       ├── styles.css                   # Cyber dark glassmorphism design system
│       ├── background.mp4               # Subtle ambient background video loop
│       ├── logo.svg                     # Vector brand logo
│       └── share-card.svg               # Social preview and vector share card
│
├── backend/                             # Node.js Express 5 API Gateway (Port 3000)
│   ├── server.js                        # Express app initialization, middleware mounting & server start
│   ├── package.json                     # Backend dependencies & scripts
│   ├── .env.example                     # Backend-specific environment template
│   ├── src/
│   │   ├── ai/                          # LLM integration & AI service communication
│   │   │   ├── ai-client.js             # High-level AI client delegating to providers & Python bridge
│   │   │   ├── ai-service.js            # Internal REST client connecting to FastAPI (Port 8000)
│   │   │   ├── provider-factory.js      # Factory instantiating Gemini or NullProvider
│   │   │   ├── response-schema.js       # JSON schemas for structured LLM parsing
│   │   │   └── providers/
│   │   │       ├── gemini-provider.js   # Direct Google Gemini SDK provider
│   │   │       ├── null-provider.js     # Zero-key fallback mock provider for offline testing
│   │   │       └── nvidia-provider.js   # Secondary alternative provider interface
│   │   ├── analysis/                    # Heuristic risk engines & readability scoring
│   │   │   ├── impact-evaluator.js      # User impact and severity calculator
│   │   │   ├── personalized-ranker.js   # Persona-based clause weighting engine
│   │   │   ├── risk-categories.js       # Canonical legal risk taxonomy
│   │   │   ├── user-preferences.js      # User persona preference mappings
│   │   │   ├── rule-engine/
│   │   │   │   ├── clause-analyzer.js   # Clause evaluation engine matching regexes & keywords
│   │   │   │   └── rule-definitions.js  # 14 legal category rule definitions & anti-patterns
│   │   │   └── semantic/
│   │   │       ├── clause-comparator.js # Semantic clause comparison logic
│   │   │       ├── readability.js       # Flesch-Kincaid & domain legal complexity calculator
│   │   │       └── scan-policy.js       # Policy-level scanning and aggregation logic
│   │   ├── api/                         # REST API controllers & route definitions
│   │   │   ├── controllers/
│   │   │   │   ├── analyze.controller.js# Master Analyze & Q&A controller (Dual-Engine RAG)
│   │   │   │   ├── compliance.controller.js # Supporting statutory compliance auditor
│   │   │   │   ├── ingest.controller.js # Document ingestion controller (URL, PDF, Text)
│   │   │   │   ├── negotiation.controller.js # Supporting contract amendment & redline differ
│   │   │   │   ├── remediation.controller.js # Action checklist & opt-out letter generator
│   │   │   │   └── scan.controller.js   # Backward-compatible scan endpoints
│   │   │   └── routes/
│   │   │       ├── index.js             # Central router aggregating all API sub-routes
│   │   │       ├── analyze.routes.js    # Routes for /api/analyze, /api/analyze/qa, /api/analyze/url
│   │   │       ├── compliance.routes.js # Routes for /api/compliance/audit
│   │   │       ├── documents.routes.js  # Routes for document inspection & retrieval
│   │   │       ├── negotiation.routes.js# Routes for /api/negotiation/amendments & redline
│   │   │       ├── remediation.routes.js# Routes for /api/remediation/checklist & optout
│   │   │       ├── scan.routes.js       # Legacy routes for /api/scan
│   │   │       └── upload.middleware.js # Multer configuration for in-memory PDF uploads
│   │   ├── architecture/                # Abstract pipeline interfaces
│   │   │   ├── interfaces/document.interface.js # Standard document entity contract
│   │   │   └── pipeline/analysis-pipeline.js    # Multi-stage document analysis pipeline
│   │   ├── benchmarks/                  # Benchmark comparison engines
│   │   │   ├── benchmark-data.js        # Baseline industry terms data
│   │   │   └── benchmark-engine.js      # Engine comparing policies against industry norms
│   │   ├── compliance/                  # Statutory compliance auditing
│   │   │   ├── statutory-auditor.js     # Regulatory auditor (GDPR, CCPA, CPRA, DPDPA)
│   │   │   └── statutory-rules.js       # Jurisdiction-specific compliance rules
│   │   ├── config/
│   │   │   └── env.js                   # Centralized environment variable validation & defaults
│   │   ├── evaluation/                  # Academic evaluation benchmark datasets & evaluators
│   │   │   ├── metrics.js               # Precision, Recall, F1, Macro-F1, NDCG calculations
│   │   │   ├── ranking-evaluator.js     # Personalized ranking benchmark runner
│   │   │   ├── change-evaluator.js      # ToS change impact benchmark runner
│   │   │   └── data/
│   │   │       ├── ranking-dataset.json # Ground-truth ranking evaluation scenarios
│   │   │       └── change-impact-dataset.json # Ground-truth change impact clause pairs
│   │   ├── ingestion/                   # Document extraction & validation
│   │   │   ├── pdf/
│   │   │   │   ├── pdf-extractor.js     # In-memory buffer extractor with magic byte check
│   │   │   │   └── document-processor.js# Chunking and boundary extraction for PDFs
│   │   │   ├── text/
│   │   │   │   └── text-ingest.js       # Raw text sanitizer and clause segmenter
│   │   │   └── url/
│   │   │       └── fetch-policy-text.js # SSRF-safe URL fetcher with Cheerio DOM extractor
│   │   ├── negotiation/                 # Supporting contract amendment tools
│   │   │   ├── amendment-generator.js   # Generates balanced counter-proposals for risky clauses
│   │   │   └── redline-differ.js        # LCS-based word-level redline differ
│   │   ├── processing/
│   │   │   ├── normalization/text-normalizer.js # Unicode & whitespace normalizer
│   │   │   └── segmentation/clause-segmenter.js # Rule-based legal clause segmenter
│   │   ├── rag/                         # Compound RAG & Agentic Orchestration
│   │   │   ├── index.js                 # Unified RAG entry point
│   │   │   ├── langchain/               # LangChain.js components
│   │   │   │   ├── index.js             # Re-exports LangChain prompts, schemas & adapter
│   │   │   │   ├── model-adapter.js     # ChatGoogle adapter wrapping @langchain/google
│   │   │   │   ├── output-schemas.js    # Zod schemas (qaAnswerSchema) for structured output
│   │   │   │   └── prompt-templates.js  # ChatPromptTemplate definitions with evidence injection
│   │   │   └── langgraph/               # LangGraph.js State Machine DAG
│   │   │       ├── index.js             # Re-exports graph builder and runner
│   │   │       ├── state.js             # Strictly typed QaGraphAnnotation state definition
│   │   │       ├── graph-builder.js     # StateGraph compiler with 6 nodes and conditional edges
│   │   │       ├── graph-runner.js      # Stateless invocation wrapper with telemetry
│   │   │       ├── routing.js           # Conditional edge routing functions
│   │   │       └── nodes/
│   │   │           ├── validate-input.js   # Validates input question & document context
│   │   │           ├── prepare-context.js  # Performs dense vector search & context expansion
│   │   │           ├── generate-answer.js  # Invokes ChatGoogle with structured output schema
│   │   │           ├── validate-grounding.js# Sanity checks groundedness and clause citations
│   │   │           ├── verify-nli.js       # Invokes DeBERTa cross-encoder verification
│   │   │           └── format-response.js  # Assembles final standardized REST payload
│   │   ├── remediation/                 # Consumer action tools
│   │   │   ├── checklist-generator.js   # Generates personalized consumer action checklist
│   │   │   └── optout-generator.js      # Generates formal arbitration/tracking opt-out notices
│   │   ├── reporting/
│   │   │   └── report-exporter.js       # JSON and markdown report serialization
│   │   ├── security/                    # Defense-in-depth security layers
│   │   │   ├── auth.js                  # Bearer token validator for client requests
│   │   │   ├── cors.js                  # Strict CORS origin whitelist configuration
│   │   │   ├── rate-limits.js           # Tiered express-rate-limit configurations
│   │   │   └── security.js              # Helmet security headers & parameter sanitizers
│   │   └── utils/
│   │       └── logger.js                # Structured JSON logger with privacy redaction
│   └── tests/                           # 40 Node.js native test suites (596 tests)
│
├── ai-service/                          # Python 3.13+ FastAPI Microservice (Port 8000)
│   ├── Dockerfile                       # Container specification for Python AI service
│   ├── requirements.txt                 # Python dependencies (FastAPI, PyTorch, ChromaDB, etc.)
│   ├── .env.example                     # Environment template for AI service
│   ├── app/
│   │   ├── __init__.py                  # Package marker
│   │   ├── main.py                      # FastAPI app entry point, lifespan, & router mounting
│   │   ├── config.py                    # Pydantic BaseSettings loading environment variables
│   │   ├── security/
│   │   │   ├── __init__.py              # Security package marker
│   │   │   └── auth.py                  # InternalTokenAuthMiddleware validating X-Internal-Token
│   │   ├── services/
│   │   │   ├── __init__.py              # Services package marker
│   │   │   ├── embedding_service.py     # Sentence Transformers singleton (all-MiniLM-L6-v2)
│   │   │   ├── vector_store.py          # Ephemeral ChromaDB vector store manager
│   │   │   └── nli_service.py           # Cross-encoder DeBERTa-v3-base NLI verification engine
│   │   └── routers/
│   │       ├── __init__.py              # Routers package marker
│   │       ├── vectors.py               # Vector endpoints: /ai/vectors/index, search, delete
│   │       └── nli.py                   # NLI verification endpoints: /ai/nli/verify, verify-batch
│   └── tests/                           # 5 Pytest suites (73 tests)
│       ├── conftest.py                  # Test fixtures & mock tokens
│       ├── test_auth.py                 # Tests for X-Internal-Token authentication
│       ├── test_embed.py                # Tests for dense vector generation
│       ├── test_health.py               # Tests for /health and /metrics endpoints
│       ├── test_nli.py                  # Tests for DeBERTa cross-encoder entailment/contradiction
│       └── test_vector_store.py         # Tests for ChromaDB indexing, batching, and deletion
│
├── extension/                           # Manifest V3 Chrome & Edge Browser Extension
│   ├── manifest.json                    # Extension manifest with permissions & action definitions
│   ├── background/
│   │   └── service-worker.js            # Background worker, message broker & SEC-EXT-1 validation
│   ├── content/
│   │   ├── content-script.js            # In-situ legal link detection & page messaging
│   │   └── dom-extractor.js             # On-demand DOM article extraction & cleaning
│   ├── popup/
│   │   ├── popup.html                   # Extension popup interface
│   │   ├── popup.js                     # Candidate registry & UI state management
│   │   └── popup.css                    # Compact dark-themed extension styles
│   ├── options/
│   │   ├── options.html                 # Extension options page
│   │   ├── options.js                   # Backend URL & API key configuration logic
│   │   └── options.css                  # Options page styling
│   ├── assets/icons/                    # Extension brand icons (16px, 32px, 48px, 128px)
│   └── utils/
│       ├── backend-config.js            # Endpoint configuration & auth header assembly
│       ├── detector-rules.js            # Client-side legal keyword matching heuristics
│       └── extractor-core.js            # Core DOM text parsing utilities
│
└── docs/                                # Technical & Consolidated Documentation
    ├── ARCHITECTURE.md                  # Comprehensive architectural specification
    ├── API_REFERENCE.md                 # Complete REST API route documentation
    ├── SECURITY.md                      # Security, privacy & SSRF mitigation specification
    ├── DEVELOPMENT.md                   # Setup, testing, and environment guide
    ├── ACADEMIC_ALIGNMENT.md            # Academic theory, viva defense questions, & RAG analysis
    ├── RELEASE_CHECKLIST.md             # Production verification checklist
    ├── ui-ux.md                         # UI/UX design tokens and Analyze interface specification
    ├── archive/                         # Historical phase specifications (Phases 1 through 9.5)
    └── project_context/                 # Academic Project Knowledge Base (Current Directory)
```

---

## 2. Main Entry Points

1. **Unified Process Manager (`scripts/start.js`):**
   - Executed via `npm start`.
   - Spawns both the Node.js backend (`backend/server.js`) on port 3000 and the Python FastAPI AI microservice (`ai-service/app/main.py`) on port 8000 concurrently.
   - Monitors child process health and performs unified graceful shutdowns on SIGINT / SIGTERM.
2. **Backend API Gateway (`backend/server.js`):**
   - Initializes Express 5, mounts security middleware (`helmet`, strict CORS, rate limiters, body parsers), and mounts API routers under `/api`.
   - Serves static frontend files from `frontend/public/`.
   - Binds to `127.0.0.1:3000`.
3. **Python AI Microservice (`ai-service/app/main.py`):**
   - Initializes FastAPI application with an asynchronous `lifespan` handler that loads the Sentence Transformer and DeBERTa cross-encoder models into memory on startup.
   - Mounts `InternalTokenAuthMiddleware` protecting all `/ai/*` routes.
   - Binds to `127.0.0.1:8000`.
4. **Web Application Client (`frontend/public/index.html` + `app.js`):**
   - Clean single-page application focused on document ingestion and clause risk visualization.
   - Communicates with the backend exclusively via `api-client.js`.
5. **Browser Extension (`extension/manifest.json`):**
   - Service worker (`extension/background/service-worker.js`) listens for tab updates and extension icon clicks.
   - Content script (`extension/content/content-script.js`) identifies legal policy links on webpage DOMs.

---

## 3. Component Communication & Data Contracts

### 3.1 Client to Node.js Gateway
- **Transport:** HTTP/1.1 REST over JSON.
- **Base URL:** `http://localhost:3000/api`
- **Authentication:** Optional client Bearer token (`Authorization: Bearer <token>`) configured via `.env` (`API_BEARER_TOKEN`). If configured, unauthenticated requests receive HTTP 401.
- **Key Payloads:**
  - `POST /api/analyze`: Ingests `{ text, url, documentType }` or multipart form-data (PDF) and returns `{ documentId, clauses, riskSummary, readability, detectedRisks }`.
  - `POST /api/analyze/qa`: Ingests `{ documentId, question, clauses }` and returns `{ answer, grounded, confidence, citedClauses, nliVerification, engineUsed }`.

### 3.2 Node.js Gateway to Python AI Service
- **Transport:** Private internal HTTP/1.1 REST over JSON.
- **Base URL:** `http://127.0.0.1:8000/ai`
- **Authentication:** Mandatory cryptographic internal token passed in the `X-Internal-Token` HTTP header, verified by `InternalTokenAuthMiddleware` (`ai-service/app/security/auth.py`).
- **Key Endpoints:**
  - `POST /ai/vectors/index`: Batched ingestion of clause embeddings into an ephemeral ChromaDB collection.
  - `POST /ai/vectors/search`: Dense semantic vector search returning top-$k$ clause indices with cosine similarity scores.
  - `DELETE /ai/vectors/{collection_id}`: Purges the ephemeral collection from process memory immediately after query completion.
  - `POST /ai/nli/verify`: Cross-encoder inference evaluating premise clauses against the LLM's generated hypothesis.

### 3.3 Node.js Gateway to Google Gemini API
- **Transport:** HTTPS REST / gRPC via `@langchain/google` (`ChatGoogle`).
- **Model:** `gemini-2.5-pro` (with fallback to `gemini-3.5-flash-lite`, and `NullProvider` for zero-key offline testing).
- **Format:** Structured output parsed into the Zod schema `qaAnswerSchema` (`backend/src/rag/langchain/output-schemas.js`).
