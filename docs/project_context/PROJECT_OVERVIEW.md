# PrismClause (Terms of Service Red Flag Scanner) — Project Overview

**Document Code:** `PRISM-CTX-01`
**Location:** `docs/project_context/PROJECT_OVERVIEW.md`
**Academic Course:** Generative and Agentic Artificial Intelligence Lab (`AD124PE508.2`)
**Department:** Department of Artificial Intelligence and Data Science
**Institution:** D. Y. Patil College of Engineering, Akurdi, Pune – 411044
**Class / Term:** T.Y. B.Tech (AI & DS), Semester V | Academic Year 2026–2027

---

## 1. Actual Project Title & Identifiers

- **Official Project Title:** **PrismClause – Terms of Service (ToS) Red Flag Scanner**
- **Repository Name:** `tos-red-flag-scanner` / `PrismClause`
- **Application Type:** Hybrid Generative AI & Deterministic Legal Intelligence Platform
- **Deployment Modalities:**
  1. Focused, Analyze-Only Web Application (`frontend/public/index.html`)
  2. Companion Manifest V3 Browser Extension (`extension/manifest.json`)
  3. Local-First Microservice Backend (`backend/server.js` + `ai-service/app/main.py`)

---

## 2. Problem Statement

Consumer legal contracts—such as Terms of Service (ToS), End User License Agreements (EULAs), Paid Subscription Agreements, and Privacy Policies—are deliberately verbose, legally dense, and frequently revised without notice. The average consumer agrees to dozens of contracts each year, routinely waiving constitutional jury trial rights, granting broad content licensing, consenting to commercial data sharing, and enrolling in automatic recurring billing without reading or understanding the terms.

Standard Large Language Model (LLM) approaches suffer from severe technical and ethical limitations when applied naively to legal documents:
1. **Context Window Limitations & Cost:** Ingesting 5,000 to 15,000 words (40 to 100+ pages) into an LLM for every user query causes substantial latency, high token costs, and API throttling.
2. **Attention Degradation ("Lost in the Middle"):** Autoregressive models experience recall degradation when target contractual clauses are buried in lengthy mid-sections of agreements.
3. **Hallucination & Fabrication Risk:** Autoregressive models generate plausible-sounding terms, statutory protections, or refund rights that do not actually exist in the contract text.
4. **Absence of Independent Factual Verification:** LLM generation alone provides zero formal mathematical entailment guarantees.
5. **Data Privacy Leakage:** Sending unredacted consumer agreements and sensitive user queries to external cloud endpoints violates enterprise data residency and personal privacy norms.

---

## 3. Motivation

Consumers lack the legal expertise, time, and attention span to scrutinize 50-page agreements, creating an extreme information asymmetry between corporations and end-users. The motivation behind PrismClause is to restore balance by building an accessible, transparent, and privacy-preserving legal assistant.

Unlike black-box commercial chatbots, PrismClause enforces a **grounded multi-tier architecture**:
- Instant deterministic scoring of dangerous provisions with zero network dependency.
- Semantic retrieval over segmented clauses with genuine mathematical similarity scores.
- Evidence-bounded generative explanations in plain English.
- Independent Natural Language Inference (NLI) cross-encoder verification to audit LLM outputs before they reach the user.

---

## 4. Project Objectives

1. **Deterministic Legal Risk Heuristics:**
   Implement a zero-network heuristic engine capable of detecting, categorizing, and scoring 14 distinct legal risk categories across segmented clauses using regex patterns, secondary keywords, and anti-pattern filters (`backend/src/analysis/rule-engine/`).
2. **Readability & Legal Obscurity Quantification:**
   Calculate domain-specific legal complexity scores (0 to 100), average sentence length, and legal term density to provide users with an objective measure of document obscurity (`backend/src/analysis/semantic/readability.js`).
3. **Bounded Semantic Vector Retrieval (RAG):**
   Implement an ephemeral, in-memory vector retrieval pipeline utilizing `sentence-transformers/all-MiniLM-L6-v2` embeddings and ChromaDB collections, supporting documents up to 1,000+ clauses with adjacent evidence boundary expansion (`ai-service/app/services/vector_store.py`).
4. **Evidence-Grounded Generative Q&A:**
   Integrate Google Gemini 2.5 Pro via LangChain structured outputs (`qaAnswerSchema`) to answer user questions strictly and exclusively from retrieved evidence clauses, enforcing refusal states (`grounded: false`) when information is absent (`backend/src/rag/langchain/`).
5. **Adversarial NLI Factual Verification:**
   Deploy a local cross-encoder (`cross-encoder/nli-deberta-v3-base`) executing on CPU to compute mathematical entailment probabilities ($P(\text{entailment}), P(\text{contradiction}), P(\text{neutral})$), verifying whether the generated answer is entailed by the retrieved source text (`ai-service/app/services/nli_service.py`).
6. **Dual-Engine Q&A Orchestration:**
   Provide both a linear procedural RAG pipeline and an advanced **LangGraph.js State Machine DAG** (`backend/src/rag/langgraph/`) with strongly typed state annotations (`QaGraphAnnotation`), isolated nodes, and dynamic conditional routing.
7. **Zero-Retention Ephemeral Privacy Runtime:**
   Ensure no contract text, user queries, embeddings, or intermediate states are permanently stored on disk or persistent databases. Vector collections and graph states exist in memory only for the duration of the request lifecycle.
8. **In-Situ Browser Extension:**
   Provide a Chrome/Edge Manifest V3 extension that discovers legal links on active tabs, extracts DOM text without scraping credentials, isolates document types, and triggers inline risk analysis.

---

## 5. Proposed Solution Overview

PrismClause operates as a three-tier local platform:

```
[ Ingestion Sources ] ──► URL / PDF / Raw Text / Chrome Extension DOM
                                   │
                                   ▼
[ Gateway Tier ]      ──► Node.js Express 5 Backend (Port 3000)
                           - 14-Category Deterministic Risk Scoring
                           - Domain Readability & Obscurity Metrics
                           - Dual-Engine Q&A Orchestrator (Procedural & LangGraph DAG)
                                   │
                                   ▼ (Internal REST Bridge: X-Internal-Token)
[ Microservice Tier ] ──► Python FastAPI AI Microservice (Port 8000)
                           - Sentence Transformers (all-MiniLM-L6-v2)
                           - Ephemeral In-Memory ChromaDB
                           - DeBERTa-v3 Cross-Encoder NLI
                                   │
                                   ▼
[ Generative Tier ]   ──► Google Gemini API (gemini-2.5-pro / Structured Output)
```

### Ingestion Modalities:
1. **URL Scanner:** Automated HTTP/HTTPS document fetcher protected by SSRF private IP validation, DNS rebinding guards, and Cheerio DOM cleanup (`backend/src/ingestion/url/fetch-policy-text.js`).
2. **PDF Ingestion:** In-memory PDF buffer parsing with magic-byte (`%PDF-`) validation and size caps (up to 10 MB) (`backend/src/ingestion/pdf/pdf-extractor.js`).
3. **Raw Text Area:** Direct text pasting for immediate clause segmentation and evaluation.
4. **Browser Extension:** On-demand DOM text extraction from active webpage tabs with trust-boundary validation.

---

## 6. Target Users & Stakeholders

1. **Everyday Digital Consumers:** Individuals signing up for cloud services, streaming platforms, mobile apps, and financial tools who need to know what rights they are relinquishing.
2. **Small Business Owners & Freelancers:** Professionals evaluating vendor agreements, SaaS contracts, and payment processor terms without hiring external legal counsel.
3. **Privacy & Compliance Advocates:** Researchers investigating aggressive data collection, forced arbitration clauses, and dark patterns in terms of service.
4. **Academic Examiners & Evaluators:** Reviewers evaluating compound AI architectures combining deterministic heuristics, bi-encoder retrieval, generative synthesis, and cross-encoder verification.

---

## 7. Scope & Boundary Conditions

### In-Scope (Implemented & Verified):
- Deterministic heuristic analysis across 14 legal risk categories with severity ratings.
- Readability scoring based on sentence length and legal jargon density.
- PDF, URL, and raw text document ingestion.
- Semantic vector retrieval with ephemeral memory collections.
- Evidence-grounded natural-language question answering via Google Gemini.
- Factual entailment verification via DeBERTa-v3 NLI.
- Complete Dual-Engine Q&A orchestration (Procedural & LangGraph state machine).
- Manifest V3 Chrome/Edge extension with tab isolation.
- Comprehensive automated test suite (669 tests across Node.js and Pytest, 100% pass rate).

### Out-of-Scope (Boundaries & Deliberate Limitations):
- **Definitive Legal Advice:** PrismClause provides informational risk assessments and educational breakdowns; it does not replace a licensed attorney.
- **Persistent Cloud Database:** By design, PrismClause implements a Zero-Retention architecture; no user agreements or vector embeddings are stored in permanent databases.
- **OCR of Scanned Image PDFs:** The system parses text-based PDFs via `pdf-parse`; scanned image PDFs without an OCR layer require pre-processing.
- **Automated Legal Counter-Execution:** The platform detects red flags and generates informational amendment suggestions, but does not autonomously execute legal counter-notices on third-party platforms.
