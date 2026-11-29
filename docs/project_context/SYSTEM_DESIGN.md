# PrismClause (Terms of Service Red Flag Scanner) — System Design

**Document Code:** `PRISM-CTX-06`
**Location:** `docs/project_context/SYSTEM_DESIGN.md`

---

## 1. High-Level System Architecture

PrismClause employs a decoupled, multi-tier architecture dividing responsibilities between user interaction, ingestion sanitization, deterministic heuristic evaluation, agentic state graph orchestration, and local machine learning inference.

```mermaid
graph TD
    subgraph Client Tier
        UI["Web Dashboard (Vanilla JS / CSS)"]
        EXT["Chrome Manifest V3 Extension"]
    end

    subgraph API Gateway Tier (Node.js Express - Port 3000)
        GW["API Gateway (server.js)"]
        ING["Ingestion Controller (URL/PDF/Text)"]
        HEUR["14-Category Heuristic Engine"]
        READ["Readability & Obscurity Engine"]
        ORCH["Dual-Engine Q&A Orchestrator"]
        LG["LangGraph State Machine DAG"]
    end

    subgraph AI Microservice Tier (Python FastAPI - Port 8000)
        API["FastAPI App (main.py)"]
        EMB["Sentence Transformers (all-MiniLM-L6-v2)"]
        CHROMA["ChromaDB Ephemeral Client (Memory-Only)"]
        NLI["DeBERTa-v3 Cross-Encoder (CPU)"]
    end

    subgraph External Cloud Generative Tier
        GEMINI["Google Gemini 2.5 Pro API"]
    end

    UI -->|HTTP POST /api/analyze| GW
    EXT -->|HTTP POST /api/analyze| GW
    GW --> ING
    ING --> HEUR
    ING --> READ
    GW -->|HTTP POST /api/analyze/qa| ORCH
    ORCH --> LG

    ORCH -->|Internal HTTP + X-Internal-Token| API
    LG -->|Internal HTTP + X-Internal-Token| API
    API --> EMB
    API --> CHROMA
    API --> NLI

    ORCH -->|HTTPS REST / Structured JSON| GEMINI
    LG -->|HTTPS REST / Structured JSON| GEMINI
```

---

## 2. Module-Wise Functional Decomposition

### 2.1 Ingestion & Parsing Subsystem
- **URL Fetcher (`backend/src/ingestion/url/fetch-policy-text.js`):** Validates URLs, enforces SSRF protections against internal/private IP blocks, fetches HTML with custom user-agents, and utilizes Cheerio to extract legal text while stripping navigation, footers, scripts, and styling.
- **PDF Extractor (`backend/src/ingestion/pdf/pdf-extractor.js`):** In-memory buffer reader verifying `%PDF-` magic bytes, enforcing a 10MB limit, and parsing text via `pdf-parse`.
- **Text Normalizer (`backend/src/processing/normalization/text-normalizer.js`):** Cleans Unicode characters, smart quotes, zero-width spaces, and uniform paragraph spacing.
- **Clause Segmenter (`backend/src/processing/segmentation/clause-segmenter.js`):** Splits sanitized text into numbered clauses using legal boundary detection rules.

### 2.2 Deterministic Risk & Readability Subsystem
- **Rule Definitions (`backend/src/analysis/rule-engine/rule-definitions.js`):** 14 categories with regexes, confidence factors, and anti-patterns.
- **Clause Analyzer (`backend/src/analysis/rule-engine/clause-analyzer.js`):** Iterates through clauses, evaluates positive regex patterns, filters false positives using negative patterns, and computes risk severity levels (`HIGH`, `MEDIUM`, `LOW`, `INFO`).
- **Readability Calculator (`backend/src/analysis/semantic/readability.js`):** Computes average sentence length, long-word density, and legal jargon density, yielding a 0–100 legal obscurity index.

### 2.3 Vector Search & NLI Verification Microservice
- **FastAPI Core (`ai-service/app/main.py`):** Mounts internal token authentication, vectors router, and NLI router.
- **Vector Store Manager (`ai-service/app/services/vector_store.py`):** Creates ephemeral ChromaDB collections in process RAM, batches embeddings in groups of 100 clauses, performs cosine similarity searches, and exposes an atomic deletion route.
- **NLI Verifier (`ai-service/app/services/nli_service.py`):** Loads `cross-encoder/nli-deberta-v3-base` onto CPU, concatenates source clause premise with generated answer hypothesis, and returns Softmax entailment/contradiction probabilities.

---

## 3. System Design Diagrams

### 3.1 Flow Chart: End-to-End User Analysis & Q&A Workflow

```mermaid
flowchart TD
    Start([User Initiates Request]) --> IngestChoice{Input Type?}
    IngestChoice -->|URL| FetchURL[Fetch URL with SSRF Guard]
    IngestChoice -->|PDF| ParsePDF[Parse PDF Buffer with Magic Bytes]
    IngestChoice -->|Raw Text| SanitizeText[Sanitize & Normalize Text]

    FetchURL --> Segment[Segment Text into Discrete Clauses]
    ParsePDF --> Segment
    SanitizeText --> Segment

    Segment --> ScoreRisk[Run 14-Category Deterministic Risk Heuristics]
    Segment --> CalcRead[Calculate Legal Obscurity & Readability]

    ScoreRisk --> DisplayUI[Render Dashboard with Risk Findings]
    CalcRead --> DisplayUI

    DisplayUI --> AskQ{User Asks Question?}
    AskQ -->|No| Done([Session Finished])
    AskQ -->|Yes| VectorIndex[Index Clauses into Ephemeral ChromaDB]

    VectorIndex --> Retrieve[Dense Vector Retrieval: Top-5 Clauses]
    Retrieve --> Expand[Evidence Expansion: Boundary Clauses]
    Expand --> GenAnswer[Invoke Google Gemini 2.5 Pro with Zod Schema]
    GenAnswer --> CheckGrounded{Is Answer Grounded?}

    CheckGrounded -->|No| SkipNLI[Skip NLI: Preserve Refusal State]
    CheckGrounded -->|Yes| RunNLI[Run DeBERTa-v3 Cross-Encoder Verification]

    RunNLI --> EvalNLI{NLI Classification}
    EvalNLI -->|P entail >= 0.60| Supported[Mark SUPPORTED]
    EvalNLI -->|P contradict > 0.40| Contradicted[Mark CONTRADICTED]
    EvalNLI -->|Otherwise| Uncertain[Mark UNCERTAIN]

    Supported --> RenderAnswer[Render Answer with Citations & Verification]
    Contradicted --> RenderAnswer
    Uncertain --> RenderAnswer
    SkipNLI --> RenderAnswer

    RenderAnswer --> PurgeVectors[Purge Ephemeral ChromaDB Collection]
    PurgeVectors --> Done
```

---

### 3.2 Use Case Diagram

```mermaid
flowchart LR
    User((End User / Consumer))
    BrowserExt((Chrome Extension))
    Examiner((Academic Evaluator))

    subgraph PrismClause System
        UC1[Ingest Policy via URL, PDF, or Text]
        UC2[View 14-Category Legal Risk Badges]
        UC3[Inspect Readability & Complexity Score]
        UC4[Ask Semantic Questions over Agreement]
        UC5[Inspect NLI Factual Entailment Evidence]
        UC6[Run Automated Verification Tests]
        UC7[Execute Quantitative Academic Benchmarks]
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5

    BrowserExt --> UC1
    BrowserExt --> UC2

    Examiner --> UC6
    Examiner --> UC7
```

---

### 3.3 Data Flow Diagrams (Level 0 & Level 1)

#### Level 0: Context Data Flow Diagram
```mermaid
flowchart LR
    User[End User] -->|Contract Text / URL / PDF| System[PrismClause Platform]
    System -->|Risk Report & Legal Obscurity| User
    User -->|Natural Language Question| System
    System -->|Evidence-Grounded Answer + NLI Status| User

    System <--->|HTTP Bridge| ExtAPI[Google Gemini 2.5 Pro API]
```

#### Level 1: Subsystem Data Flow Diagram
```mermaid
flowchart TD
    DocInput[Document Input] --> D1[Ingestion & Normalization]
    D1 -->|Sanitized Clauses| D2[Clause Segmenter]
    D2 -->|Indexed Clauses| DS1[(Ephemeral RAM Vector Store)]
    D2 -->|Indexed Clauses| D3[Deterministic Risk Engine]
    D2 -->|Indexed Clauses| D4[Readability Calculator]

    D3 -->|Risk Badges & Severity| OutputReport[Client UI Dashboard]
    D4 -->|Obscurity Score 0-100| OutputReport

    UserQ[User Question] --> D5[Dense Semantic Search]
    DS1 -->|Top-K Clauses| D5
    D5 -->|Evidence Context| D6[LangGraph State Machine DAG]
    D6 <--->|Prompts & Zod Schema| Gemini[Google Gemini API]
    D6 -->|Premise & Hypothesis| D7[DeBERTa NLI Verification Engine]
    D7 -->|Entailment Probability| D6
    D6 -->|Verified Answer & Citations| OutputReport
```

---

### 3.4 LangGraph State Machine DAG Diagram

```mermaid
stateDiagram-v2
    [*] --> validate_input

    validate_input --> prepare_context: Input Valid
    validate_input --> format_response: Input Invalid (Error)

    prepare_context --> generate_answer: Context Prepared (Top-5 Clauses)
    prepare_context --> format_response: Retrieval Failed / Empty

    generate_answer --> validate_grounding: Structured LLM Answer Generated

    validate_grounding --> verify_nli: Grounded is True
    validate_grounding --> format_response: Grounded is False (Refusal Invariant)

    verify_nli --> format_response: NLI Complete (SUPPORTED / CONTRADICTED)

    format_response --> [*]: Clean Response Dispatched & Memory Purged
```

---

### 3.5 Sequence Diagram: Q&A Processing with Verification

```mermaid
sequenceDiagram
    autonumber
    actor User as User (Web Client)
    participant GW as Node.js Gateway (Port 3000)
    participant LG as LangGraph DAG Runner
    participant PY as Python AI Service (Port 8000)
    participant LLM as Google Gemini 2.5 Pro

    User->>GW: POST /api/analyze/qa { documentId, question, clauses }
    GW->>LG: invoke({ question, clauses, documentId })

    Note over LG: Node: validate_input
    LG->>PY: POST /ai/vectors/index { documentId, clauses } [X-Internal-Token]
    PY-->>LG: 200 OK (Indexed in Ephemeral ChromaDB)

    Note over LG: Node: prepare_context
    LG->>PY: POST /ai/vectors/search { documentId, query: question, k: 5 }
    PY-->>LG: 200 OK (Top-5 Clauses + Cosine Similarities)

    Note over LG: Node: generate_answer
    LG->>LLM: ChatGoogle.invoke(PromptWithEvidence)
    LLM-->>LG: Structured JSON { grounded: true, answer: "...", citedClauses: [12] }

    Note over LG: Node: validate_grounding
    alt grounded === true
        Note over LG: Node: verify_nli
        LG->>PY: POST /ai/nli/verify { premise: clause_12, hypothesis: answer }
        PY-->>LG: 200 OK { status: "SUPPORTED", probabilities: { entailment: 0.94 } }
    else grounded === false
        Note over LG: Refusal Invariant Guard: Bypasses NLI Verification
    end

    Note over LG: Node: format_response
    LG-->>GW: Final Answer Payload
    GW->>PY: DELETE /ai/vectors/{documentId} (Purge Ephemeral Memory)
    PY-->>GW: 200 OK (Vector Store Deleted)
    GW-->>User: 200 OK JSON { answer, grounded, citedClauses, nliVerification }
```

---

## 4. Complete REST API Endpoints Specification

| Method | Endpoint | Access / Auth | Request Payload | Response Payload | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/analyze` | Client Bearer (Optional) | `{ text, url, documentType }` or Multipart PDF | `{ documentId, clauses, riskSummary, readability, detectedRisks }` | Primary analysis endpoint parsing and scoring terms. |
| `POST` | `/api/analyze/qa` | Client Bearer (Optional) | `{ documentId, question, clauses }` | `{ answer, grounded, confidence, citedClauses, nliVerification, engineUsed }` | Evidence-grounded Q&A with DeBERTa NLI verification. |
| `POST` | `/api/analyze/url` | Client Bearer (Optional) | `{ url }` | `{ text, title, documentType, wordCount }` | Dedicated SSRF-safe URL fetcher. |
| `GET` | `/health` | Public | None | `{ status: "ok", uptime, timestamp }` | Node.js backend health and liveness check. |
| `POST` | `/ai/vectors/index` | `X-Internal-Token` | `{ documentId, clauses }` | `{ indexedCount, collectionId }` | Ingests clauses into ephemeral ChromaDB. |
| `POST` | `/ai/vectors/search` | `X-Internal-Token` | `{ documentId, query, k }` | `{ results: [ { clauseId, text, similarity } ] }` | Dense vector similarity retrieval. |
| `DELETE` | `/ai/vectors/{id}` | `X-Internal-Token` | None | `{ deleted: true, collectionId }` | Unconditionally deletes ephemeral collection. |
| `POST` | `/ai/nli/verify` | `X-Internal-Token` | `{ premise, hypothesis }` | `{ status, probabilities: { entailment, contradiction, neutral } }` | DeBERTa-v3 cross-encoder entailment evaluation. |
| `POST` | `/api/compliance/audit` | Supporting API | `{ clauses, jurisdiction }` | `{ complianceScore, violations, statutoryGaps }` | Regulatory compliance audit (GDPR, CCPA, DPDPA). |
| `POST` | `/api/negotiation/amendments` | Supporting API | `{ clauses, flaggedRisks }` | `{ amendments: [ { originalClause, proposedLanguage } ] }` | Generates balanced pro-consumer counter-proposals. |
| `POST` | `/api/negotiation/redline` | Supporting API | `{ originalText, revisedText }` | `{ diffs, addedCount, removedCount, wordLevelChanges }` | Longest Common Subsequence word-level diffing. |
