/**
 * LangGraph StateGraph Builder for PrismClause ToS Analysis Agent.
 *
 * Constructs and compiles the directed state machine for agentic Q&A orchestration.
 * Enforces zero-retention ephemeral execution (no persistent checkpoints, no disk storage).
 */

import { StateGraph, START, END } from "@langchain/langgraph";
import { QaGraphAnnotation } from "./state.js";
import { validateInputNode } from "./nodes/validate-input.js";
import { classifyIntentNode } from "./nodes/classify-intent.js";
import { createReasonAndSelectToolsNode } from "./nodes/reason-and-select-tools.js";
import { createExecuteToolsNode } from "./nodes/execute-tools.js";
import { createPrepareContextNode } from "./nodes/prepare-context.js";
import { createGenerateAnswerNode } from "./nodes/generate-answer.js";
import { validateGroundingNode } from "./nodes/validate-grounding.js";
import { createVerifyNliNode } from "./nodes/verify-nli.js";
import { formatResponseNode } from "./nodes/format-response.js";
import {
  routeAfterValidation,
  routeAfterIntent,
  routeAfterReasoning,
  routeAfterTools,
  routeAfterContext,
  routeAfterGrounding
} from "./routing.js";

/**
 * Builds and compiles the LangGraph ToS Agent state machine.
 *
 * @param {Object} [options={}]
 * @param {Function} [options.retriever] - Optional clause retrieval function
 * @param {Function|Object} [options.generator] - Optional answer generator / mock
 * @param {Function|Object} [options.nliClient] - Optional NLI client / mock
 * @param {Function} [options.toolSelector] - Optional custom tool reasoning planner
 * @param {Map<string, Object>} [options.toolMap] - Optional pre-built tool registry
 * @param {Object} [options.modelOptions] - Options passed to ChatGoogle model adapter
 * @returns {import("@langchain/langgraph").CompiledStateGraph} Compiled ephemeral graph
 */
export function buildQaGraph(options = {}) {
  const workflow = new StateGraph(QaGraphAnnotation)
    // Stage 1: Input Validation Node
    .addNode("validate_input", validateInputNode)

    // Stage 2: Intent Classification Node
    .addNode("classify_intent", classifyIntentNode)

    // Stage 3: Agent Reasoning & Tool Selection Node
    .addNode("reason_and_select_tools", createReasonAndSelectToolsNode(options))

    // Stage 4: Tool Execution Node
    .addNode("execute_tools", createExecuteToolsNode(options))

    // Stage 5: Context Preparation Node
    .addNode("prepare_context", createPrepareContextNode(options))

    // Stage 6: Grounded Answer Generation Node
    .addNode("generate_answer", createGenerateAnswerNode(options))

    // Stage 7: Grounding & Clause Mapping Validation Node
    .addNode("validate_grounding", validateGroundingNode)

    // Stage 8: Factual NLI Verification Node
    .addNode("verify_nli", createVerifyNliNode(options))

    // Stage 9: Final Response Formatter Node
    .addNode("format_response", formatResponseNode)

    // 1. START -> validate_input
    .addEdge(START, "validate_input")

    // 2. validate_input -> classify_intent OR format_response
    .addConditionalEdges("validate_input", routeAfterValidation)

    // 3. classify_intent -> reason_and_select_tools OR format_response
    .addConditionalEdges("classify_intent", routeAfterIntent)

    // 4. reason_and_select_tools -> execute_tools OR prepare_context OR format_response
    .addConditionalEdges("reason_and_select_tools", routeAfterReasoning)

    // 5. execute_tools -> prepare_context OR format_response
    .addConditionalEdges("execute_tools", routeAfterTools)

    // 6. prepare_context -> generate_answer OR format_response
    .addConditionalEdges("prepare_context", routeAfterContext)

    // 7. generate_answer -> validate_grounding
    .addEdge("generate_answer", "validate_grounding")

    // 8. validate_grounding -> verify_nli OR format_response (Refusal Invariant)
    .addConditionalEdges("validate_grounding", routeAfterGrounding)

    // 9. verify_nli -> format_response
    .addEdge("verify_nli", "format_response")

    // 10. format_response -> END
    .addEdge("format_response", END);

  // CRITICAL PRIVACY REQUIREMENT:
  // Compile strictly without a checkpointer (no MongoDBSaver, SqliteSaver, or MemorySaver).
  // Graph state exists exclusively in process RAM for the lifetime of invoke() and is garbage collected.
  return workflow.compile();
}

/**
 * Pre-compiled default ToS Agent graph instance ready for stateless invocation.
 */
export const defaultQaGraph = buildQaGraph();
export const defaultAgentGraph = defaultQaGraph;
