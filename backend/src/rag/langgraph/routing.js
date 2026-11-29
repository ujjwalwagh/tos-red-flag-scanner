/**
 * LangGraph Conditional Routing Functions for PrismClause ToS Analysis Agent.
 *
 * Implements deterministic routing decisions based on:
 * - Input validation & error states
 * - Intent classification
 * - Tool selection & iteration bounds
 * - Evidence sufficiency
 * - Grounding flags (Refusal Invariant)
 */

/**
 * Determines the next node after input validation.
 *
 * Directs to intent classification for agent workflows, or directly
 * to context preparation if directQa mode is requested or in legacy unit calls.
 *
 * @param {Object} state - Current agent graph state
 * @returns {string} Target node name
 */
export function routeAfterValidation(state) {
  if (state.error) {
    return "format_response";
  }
  if (state.directQa === true || (!state.question && !state.agentMode)) {
    return "prepare_context";
  }
  return "classify_intent";
}

/**
 * Determines the next node after intent classification.
 *
 * @param {Object} state - Current agent graph state
 * @returns {string} Target node name
 */
export function routeAfterIntent(state) {
  if (state.error) {
    return "format_response";
  }
  return "reason_and_select_tools";
}

/**
 * Determines whether to execute tools or proceed directly to context preparation.
 *
 * @param {Object} state - Current agent graph state
 * @returns {string} Target node name
 */
export function routeAfterReasoning(state) {
  if (state.error) {
    return "format_response";
  }
  const currentCalls = state.toolExecutionCount || 0;
  const maxCalls = state.maxToolCalls || 5;

  if (Array.isArray(state.toolPlan) && state.toolPlan.length > 0 && currentCalls < maxCalls) {
    return "execute_tools";
  }
  return "prepare_context";
}

/**
 * Determines the next node after tool execution.
 *
 * @param {Object} state - Current agent graph state
 * @returns {string} Target node name
 */
export function routeAfterTools(state) {
  if (state.error) {
    return "format_response";
  }
  return "prepare_context";
}

/**
 * Determines whether to proceed to answer generation or jump to final formatting.
 *
 * @param {Object} state - Current agent graph state
 * @returns {string} Target node name
 */
export function routeAfterContext(state) {
  if (state.error) {
    return "format_response";
  }
  return "generate_answer";
}

/**
 * Determines whether to run NLI verification or skip directly to final response.
 * Skips NLI whenever the answer is ungrounded or in an error state (Refusal Invariant).
 *
 * @param {Object} state - Current agent graph state
 * @returns {string} Target node name
 */
export function routeAfterGrounding(state) {
  if (state.error || !state.grounded) {
    return "format_response";
  }
  return "verify_nli";
}
