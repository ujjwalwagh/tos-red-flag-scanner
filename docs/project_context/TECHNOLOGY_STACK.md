# PrismClause (Terms of Service Red Flag Scanner) — Technology Stack

**Document Code:** `PRISM-CTX-04`
**Location:** `docs/project_context/TECHNOLOGY_STACK.md`

---

## 1. Core Languages, Runtimes & Environments

| Technology | Verified Version | Component / Layer | Architectural Rationale | Supporting File |
| :--- | :--- | :--- | :--- | :--- |
| **Node.js** | `>= 20.0.0` (v22.23.2 LTS tested) | Backend API Gateway & CLI Orchestration | High-concurrency asynchronous I/O, native ESM module support, built-in native test runner (`node:test`), zero-dependency test execution. | `package.json`, `backend/package.json` |
| **Python** | `3.13.2` (3.10–3.13 supported) | AI Microservice & Vector Inference | Host environment for machine learning ecosystems (PyTorch, Hugging Face Transformers, Sentence Transformers, ChromaDB). | `ai-service/requirements.txt`, `Dockerfile` |
| **Vanilla HTML5 & CSS3** | Modern Standards | Frontend Web Client | Clutter-free glassmorphism design system without heavy frontend frameworks (React/Vue/Angular), ensuring instant initial load time (< 50ms) and zero build-step overhead. | `frontend/public/index.html`, `frontend/public/styles.css` |
| **ES6+ Modern JavaScript** | ECMAScript 2024 (ESM) | Frontend, Backend, & Extension | Native `import`/`export` syntax across all JavaScript layers without Babel or Webpack transpilation. | `backend/server.js`, `frontend/public/app.js` |

---

## 2. Backend Frameworks & Infrastructure Libraries

| Package | Version | Layer | Purpose & Rationale | Source File |
| :--- | :--- | :--- | :--- | :--- |
| **Express** | `^5.2.1` | Gateway API Server | Lightweight, robust web framework providing route modularity, error middleware handling, and HTTP lifecycle management. | `backend/package.json`, `backend/server.js` |
| **Helmet** | `^8.1.0` | HTTP Security Headers | Secures Express apps by setting Content Security Policy (CSP), X-Content-Type-Options, Strict-Transport-Security, and frame options. | `backend/src/security/security.js` |
| **express-rate-limit** | `^8.3.2` | Rate Limiting Guard | Prevents DoS and API exhaustion by enforcing tiered request limits across ingestion, general analysis, and Q&A endpoints. | `backend/src/security/rate-limits.js` |
| **dotenv** | `^17.4.2` | Environment Configuration | Loads validated environment variables from root `.env` into process runtime memory. | `backend/src/config/env.js` |
| **Axios** | `^1.15.1` | HTTP Client | Performs outbound HTTP requests for URL document fetching and internal service-to-service REST bridge communication. | `backend/src/ingestion/url/fetch-policy-text.js`, `backend/src/ai/ai-service.js` |
| **Cheerio** | `^1.2.0` | Server-Side DOM Parsing | Fast, lean implementation of core jQuery designed specifically for parsing and extracting clean text from fetched HTML pages without running a browser engine. | `backend/src/ingestion/url/fetch-policy-text.js` |
| **Multer** | `^2.1.1` | Multipart Form Parsing | Handles in-memory multipart PDF file uploads (`multer.memoryStorage()`) without saving temporary files to disk. | `backend/src/api/routes/upload.middleware.js` |
| **pdf-parse** | `^1.1.1` | PDF Text Extraction | Pure JavaScript library extracting textual content and metadata from raw PDF binary buffers. | `backend/src/ingestion/pdf/pdf-extractor.js` |
| **Zod** | `^4.6.7` | Type-Safe Schema Validation | Enforces strict compile-time and runtime validation on LLM structured JSON outputs (`qaAnswerSchema`). | `backend/src/rag/langchain/output-schemas.js` |

---

## 3. Generative AI, RAG & Agentic Orchestration

| Framework / Model | Version / Spec | Role in Project | Architectural Rationale | Supporting File |
| :--- | :--- | :--- | :--- | :--- |
| **Google Gemini 2.5 Pro** | API (`gemini-2.5-pro`) | Generative LLM Synthesis | Generates evidence-grounded, plain-English legal answers from retrieved clauses with near-deterministic parameters (`temp=0.1`). | `backend/src/ai/providers/gemini-provider.js` |
| **Google Gemini 3.5 Flash Lite** | API (`gemini-3.5-flash-lite`) | Failover Model | Automatic low-latency fallback if Gemini 2.5 Pro encounters rate limits or quota exhaustion. | `backend/src/ai/provider-factory.js` |
| **NullProvider** | In-House Mock | Offline Testing Mock | Deterministic zero-key fallback provider enabling continuous integration and local unit testing without active API keys. | `backend/src/ai/providers/null-provider.js` |
| **@langchain/core** | `^1.4.1` | LLM Abstractions | Base primitives for structured prompt templating (`ChatPromptTemplate`), messages, and schema binding. | `backend/src/rag/langchain/prompt-templates.js` |
| **@langchain/google** | `^0.2.15` | Gemini Model Adapter | Official LangChain model wrapper for Google GenAI SDK (`ChatGoogle`). | `backend/src/rag/langchain/model-adapter.js` |
| **@langchain/langgraph** | `^1.7.4` | State Machine DAG | Orchestrates the multi-step Q&A pipeline as a directed state graph with strongly typed state, isolated nodes, and dynamic conditional edges. | `backend/src/rag/langgraph/graph-builder.js` |

---

## 4. Python Machine Learning & Vector Store Microservice

| Package / Model | Version / Spec | Role in Project | Architectural Rationale | Supporting File |
| :--- | :--- | :--- | :--- | :--- |
| **FastAPI** | `>=0.115.0` (`0.162.0` installed) | Web Microservice Framework | High-performance asynchronous REST API framework with automatic Pydantic request validation and OpenAPI documentation. | `ai-service/app/main.py` |
| **Uvicorn** | `>=0.30.0` (`0.54.0` installed) | ASGI Web Server | Lightning-fast ASGI server hosting the FastAPI application on `127.0.0.1:8000`. | `ai-service/app/main.py`, `scripts/start.js` |
| **all-MiniLM-L6-v2** | 384-dimensional dense vectors | Bi-Encoder Semantic Embeddings | Extremely fast, lightweight sentence transformer mapping contract clauses and user queries into dense vector space for $O(1)$ cosine similarity search. | `ai-service/app/services/embedding_service.py` |
| **ChromaDB** | `>=0.5.0` (`1.5.9` installed) | Ephemeral Vector Store | In-memory vector database (`chromadb.EphemeralClient`) providing cosine similarity search and immediate collection deletion on query completion. | `ai-service/app/services/vector_store.py` |
| **nli-deberta-v3-base** | Cross-Encoder Sequence Classifier | Factual Entailment Verification | Pretrained Natural Language Inference model (`cross-encoder/nli-deberta-v3-base`) computing token-to-token cross-attention between source evidence (premise) and generated answer (hypothesis). | `ai-service/app/services/nli_service.py` |
| **PyTorch** | `2.14.1` (CPU inference) | Tensor Computation Engine | Underlying tensor processing library executing model forward passes on standard consumer CPUs without requiring GPU acceleration. | `ai-service/app/services/nli_service.py` |
| **Sentence-Transformers** | `6.2.0` | Hugging Face Framework | High-level library managing model loading, batch encoding, and normalization for dense embedding models. | `ai-service/app/services/embedding_service.py` |

---

## 5. Browser Extension Technologies

| Technology | Specification | Role in Project | Supporting File |
| :--- | :--- | :--- | :--- |
| **Chrome Manifest V3** | Manifest Version 3 | Browser Extension Platform | Complies with modern browser security policies, utilizing ephemeral background service workers instead of persistent background pages. | `extension/manifest.json` |
| **chrome.scripting** | Chrome Extension API | In-Situ DOM Extraction | Injects content extraction scripts on-demand into active webpage tabs only when the user requests an analysis. | `extension/background/service-worker.js` |
| **chrome.storage.session** | Chrome Extension API | Document Isolation Cache | Stores policy text and analysis findings in browser memory for the active browser session only; purged upon tab closure. | `extension/popup/popup.js` |

---

## 6. Testing & Quality Assurance Frameworks

| Framework | Tool / Version | Scope & Usage | Key Benchmark Results | Supporting File |
| :--- | :--- | :--- | :--- | :--- |
| **Node.js Test Runner** | Built-in `node:test` (Node v22) | 40 test suites covering all backend units, integration, security, and RAG pipelines. | **596 / 596 tests passed (100%)** | `scripts/test-all.js`, `backend/tests/` |
| **Pytest** | `pytest 9.1.1` | 5 test suites covering FastAPI endpoints, ChromaDB, vector indexing, and DeBERTa NLI inference. | **73 / 73 tests passed (100%)** | `ai-service/tests/` |
| **Academic Benchmark Runner** | `scripts/evaluate.js` | Evaluates personalized clause ranking and ToS change impact detection. | **Mean P@5: 99.00%**, **Change Macro-F1: 92.06%**, **Risk Delta Macro-F1: 100.00%** | `scripts/evaluate.js` |
