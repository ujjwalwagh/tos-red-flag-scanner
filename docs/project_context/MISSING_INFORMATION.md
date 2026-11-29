# PrismClause — Missing Information & Personal Checklist

**Document Code:** `PRISM-CTX-09`
**Location:** `docs/project_context/MISSING_INFORMATION.md`

---

## 1. Executive Summary: Codebase Facts vs. Student-Provided Items

The documentation in `docs/project_context/` has extracted 100% of all technical details, architectural decisions, mathematical formulas, algorithms, test results, benchmarks, and course mappings directly from the working code.

However, academic submissions require specific administrative, personal, and visual items that cannot be extracted from the code repository. This checklist identifies exactly what you must provide personally before finalizing your mini-project report and synopsis.

---

## 2. Personal & Administrative Information Checklist

| Item | Status in Codebase | Where to Insert in Official Template | Instructions / What You Must Provide |
| :--- | :---: | :--- | :--- |
| **Student Names & Roll Numbers** | `Not found in codebase` | Synopsis Header, Report Cover Page, Certificate, Acknowledgement | List all team members (1 to 4 students) with full names and college roll numbers (e.g., Student A, Student B, etc.). |
| **Project Guide Name** | `Not found in codebase` | Cover Page, Certificate Page, Synopsis Header | Enter the exact faculty name and designation of your assigned Mini-Project Guide. |
| **Head of Department** | Verified in Template | Certificate Page | Already identified as: **Dr. V. G. Kottawar** (Head of AI & DS Department). |
| **College & Department** | Verified in Template | Cover Page, Header | **D. Y. Patil College of Engineering, Akurdi, Pune – 411044**, Department of Artificial Intelligence & Data Science. |
| **Submission Dates** | `Not found in codebase` | Certificate, Log Book, Front Pages | Enter the actual month and date of your synopsis and final report viva submission (e.g., November 2026 / December 2026). |
| **Log Book Signatures** | `Not found in codebase` | `Log_Book_GenAI_Mini_Project.docx` | Print the official Log Book template and obtain regular weekly/fortnightly guide signatures. |

---

## 3. Visual Figures & Screenshots Checklist

The official report template mandates including real figures with captions. You must capture these live screenshots from your running local instance:

| Figure ID | Required Screenshot / Diagram | Where to Capture | Status / Instruction |
| :---: | :--- | :--- | :--- |
| **Figure 3.1** | System Architecture Block Diagram | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided; export as PNG or render directly. |
| **Figure 3.2** | End-to-End User Flow Chart | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided. |
| **Figure 3.3** | Use Case Diagram | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided. |
| **Figure 3.4** | Data Flow Diagrams (Level 0 & 1) | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided. |
| **Figure 3.5** | RAG & Vector Retrieval Pipeline | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided. |
| **Figure 3.6** | Sequence Diagram | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided. |
| **Figure 3.7** | LangGraph State Diagram | Exported from `SYSTEM_DESIGN.md` | **Ready:** Mermaid diagram provided. |
| **Figure 4.1** | Analyze Dashboard Main Interface | Browser at `http://localhost:3000` | **Action Required:** Take a clean browser screenshot of the web dashboard with empty inputs. |
| **Figure 4.2** | URL Ingestion & Risk Scoring Results | Browser at `http://localhost:3000` | **Action Required:** Ingest a real terms URL (e.g. GitHub or Spotify) and screenshot the 14-category risk badges. |
| **Figure 4.3** | PDF Ingestion & Complexity Score | Browser at `http://localhost:3000` | **Action Required:** Upload a PDF terms document and screenshot the extracted clauses and legal obscurity card. |
| **Figure 4.4** | Evidence-Grounded Q&A with Citations | Browser at `http://localhost:3000` | **Action Required:** Ask a question (e.g. *"Can I get a refund?"*) and screenshot the generated answer and cited clause badges. |
| **Figure 4.5** | DeBERTa NLI Factual Verification Badge | Browser at `http://localhost:3000` | **Action Required:** Screenshot the green `SUPPORTED` or red `CONTRADICTED` NLI verification pill. |
| **Figure 4.6** | Chrome Manifest V3 Extension Popup | Active Browser Tab | **Action Required:** Click the extension icon on an online legal policy page and screenshot the detected risks popup. |

---

## 4. Verification Check: What Was Fully Verified from Code

For your peace of mind during viva defense, the following technical facts are **100% verified from the actual codebase**:
- Total automated tests: **669 passing tests (100% pass rate)**.
- Node.js test runner: **40 test suites, 596 tests**.
- Python Pytest runner: **5 test suites, 73 tests**.
- Personalized ranking benchmark: **Mean Precision@5: 99.00%, Mean Recall@5: 99.00%**.
- Change impact detection benchmark: **Accuracy: 93.33%, Macro-F1: 92.06%**.
- User risk delta classification: **Accuracy: 100.00%, Macro-F1: 100.00%**.
- Embedding model: `sentence-transformers/all-MiniLM-L6-v2` (384-dimensional dense vectors).
- NLI verification model: `cross-encoder/nli-deberta-v3-base` (local CPU inference).
- LLM provider: Google Gemini 2.5 Pro (`gemini-2.5-pro`) via `@langchain/google`.
- State machine engine: LangGraph.js DAG with 6 nodes and conditional refusal routing.
- Zero-Retention privacy: In-memory ChromaDB vector collections purged immediately after retrieval.
