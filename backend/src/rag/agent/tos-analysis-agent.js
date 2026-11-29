/**
 * PrismClause ToS Analysis Agent Coordinator.
 *
 * Standalone AI Agent component coordinating LangChain tools, schemas, and prompt templates
 * with the LangGraph state machine workflow for evidence-grounded Terms of Service analysis.
 *
 * Architecture:
 * Express API Controller
 *         │
 *         ▼
 * PrismClause ToS Analysis Agent (Coordinator)
 *         ├── LangChain: Tools (search, risk, explain, summary, diff, verify), Schemas, Prompts
 *         └── LangGraph: State machine, tool execution, grounding validation, DeBERTa NLI
 *                 │
 *                 ▼
 *         Final Agent Response
 */

import { createAgentToolRegistry } from "../langchain/tools.js";
import { executeLangGraphQa } from "../langgraph/graph-runner.js";
import { buildQaGraph } from "../langgraph/graph-builder.js";
import { AppError } from "../../security/security.js";

export class TosAnalysisAgent {
  /**
   * Initializes the ToS Analysis Agent coordinator.
   *
   * @param {Object} [options={}]
   * @param {Object} [options.client] - Default Python AI client instance
   * @param {Object} [options.provider] - Default Gemini AI provider instance
   * @param {Function} [options.graphRunner] - Custom graph runner function for testing
   * @param {Function} [options.graphBuilder] - Custom graph builder function for testing
   */
  constructor(options = {}) {
    this.name = "PrismClause ToS Analysis Agent";
    this.version = "1.0.0";
    this.defaultClient = options.client || null;
    this.defaultProvider = options.provider || null;
    this.graphRunner = options.graphRunner || executeLangGraphQa;
    this.graphBuilder = options.graphBuilder || buildQaGraph;
  }

  /**
   * Retrieves the LangChain tool registry available to this agent for a given document context.
   *
   * @param {Object} [context={}] - Context containing document clauses and optional retriever
   * @returns {Map<string, import("@langchain/core/tools").StructuredTool>}
   */
  getTools(context = {}) {
    return createAgentToolRegistry(context);
  }

  /**
   * Inspects or builds the compiled LangGraph workflow graph used by this agent.
   *
   * @param {Object} [options={}] - Graph configuration options
   * @returns {import("@langchain/langgraph").CompiledStateGraph}
   */
  getWorkflow(options = {}) {
    return this.graphBuilder(options);
  }

  /**
   * Coordinates and executes an evidence-grounded ToS analysis request.
   *
   * 1. Accepts question and document context.
   * 2. Normalizes parameters and ensures required execution context.
   * 3. Coordinates LangChain tools and LangGraph state machine.
   * 4. Invokes the LangGraph workflow through its established runner interface.
   * 5. Returns final validated agent result.
   *
   * @param {Object} params
   * @param {string} params.question - User question
   * @param {Array<Object>} params.clauses - Document clauses
   * @param {string} [params.policyText] - Optional raw policy text
   * @param {string} [params.documentType="TERMS"] - Document category
   * @param {string} [params.documentLabel="Terms of Service"] - Human-readable label
   * @param {string} [params.documentId] - Document ID
   * @param {string} [params.userId] - User ID
   * @param {string} [params.sessionId] - Session ID
   * @param {boolean} [params.isPartial=false] - Partial analysis indicator
   * @param {Object} [params.client] - Python AI service client
   * @param {Object} [params.provider] - Gemini AI provider
   * @param {string} [params.qaSessionId] - Ephemeral ChromaDB session ID
   * @param {string} [params.requestId] - Unique request ID
   * @returns {Promise<Object>} Final agent response conforming to the Q&A API contract
   */
  async analyze(params = {}) {
    if (!params || typeof params !== "object") {
      throw new AppError(400, "Invalid agent invocation parameters: object expected.");
    }

    const {
      question,
      clauses,
      policyText,
      documentType = "TERMS",
      documentLabel = "Terms of Service",
      documentId,
      userId,
      sessionId,
      isPartial = false,
      client = this.defaultClient,
      provider = this.defaultProvider,
      qaSessionId,
      requestId
    } = params;

    // Normalization & parameter validation
    const cleanQuestion = typeof question === "string" ? question.trim() : "";
    if (!cleanQuestion) {
      throw new AppError(400, "Question must be a non-empty string.");
    }

    const cleanClauses = Array.isArray(clauses) ? clauses : [];
    if (cleanClauses.length === 0 && !policyText) {
      throw new AppError(400, "Either clauses array or policyText must be provided to the ToS Analysis Agent.");
    }

    // Invoke LangGraph workflow through established runner
    const result = await this.graphRunner({
      question: cleanQuestion,
      clauses: cleanClauses,
      policyText,
      documentType,
      documentLabel,
      documentId,
      userId,
      sessionId,
      isPartial: Boolean(isPartial),
      client,
      provider,
      qaSessionId,
      requestId
    });

    // Annotate coordinator identifier in agent metadata
    if (result && result.success && result.qa) {
      if (!result.qa.agent) {
        result.qa.agent = {
          name: this.name,
          version: this.version,
          intent: "QUESTION_ANSWERING",
          coordinator: "tos_analysis_agent",
          verificationStatus: result.qa.nliValidation?.status || "unavailable"
        };
      } else {
        result.qa.agent.coordinator = "tos_analysis_agent";
      }
    }

    return result;
  }
}

// Pre-instantiated singleton for application-wide use
export const tosAnalysisAgent = new TosAnalysisAgent();

/**
 * Convenience entry point function for executing ToS Analysis via the coordinator.
 *
 * @param {Object} params - Analysis parameters
 * @returns {Promise<Object>}
 */
export async function runTosAnalysisAgent(params) {
  return tosAnalysisAgent.analyze(params);
}
