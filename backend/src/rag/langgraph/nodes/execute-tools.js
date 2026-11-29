/**
 * Node 4: Tool Execution for PrismClause ToS Analysis Agent.
 *
 * Executes the selected LangChain tools in a controlled environment with:
 * - Strict schema validation
 * - Execution timeout guards
 * - Individual error shielding (a failing tool will not crash the pipeline)
 * - Maximum iteration bounds enforcement
 */

import { createAgentToolRegistry } from "../../langchain/tools.js";

/**
 * Wraps a promise with a timeout rejection.
 *
 * @param {Promise<any>} promise
 * @param {number} timeoutMs
 * @param {string} toolName
 * @returns {Promise<any>}
 */
function withTimeout(promise, timeoutMs = 8000, toolName = "tool") {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Tool "${toolName}" timed out after ${timeoutMs}ms`)), timeoutMs)
    )
  ]);
}

/**
 * Creates the executeToolsNode with optional tool overrides.
 *
 * @param {Object} [options={}]
 * @param {Map<string, Object>} [options.toolMap] - Pre-built tool registry
 * @returns {Function} LangGraph node function
 */
export function createExecuteToolsNode(options = {}) {
  return async function executeToolsNode(state) {
    if (state.error) {
      return { status: "tool_execution_skipped" };
    }

    const plan = Array.isArray(state.toolPlan) ? state.toolPlan : [];
    if (plan.length === 0) {
      return { status: "no_tools_to_execute" };
    }

    const currentCount = state.toolExecutionCount || 0;
    const maxCalls = state.maxToolCalls || 5;
    const allowedCalls = Math.max(0, maxCalls - currentCount);

    if (allowedCalls === 0) {
      return { status: "tool_limit_reached" };
    }

    // Build tool registry with current request state context
    const toolContext = {
      clauses: state.clauses || [],
      policyText: state.policyText || "",
      documentLabel: state.documentLabel || "Terms of Service",
      retriever: options.retriever || null,
      nliClient: options.nliClient || null,
      retrievedEvidence: state.retrievedEvidence || []
    };

    const registry = options.toolMap || createAgentToolRegistry(toolContext).toolMap;
    const executionResults = { ...(state.toolResults || {}) };
    let executedCount = 0;
    let newRetrievedClauses = state.retrievedEvidence || [];

    for (const item of plan.slice(0, allowedCalls)) {
      const toolName = item.toolName || item.tool;
      if (!toolName) {
        continue;
      }
      const toolInstance = registry.get(toolName);

      if (!toolInstance) {
        executionResults[toolName] = {
          success: false,
          error: `Tool "${toolName}" is not registered in the agent registry.`
        };
        executedCount += 1;
        continue;
      }

      try {
        const rawArgs = item.args || {};
        const toolPromise =
          typeof toolInstance.invoke === "function"
            ? toolInstance.invoke(rawArgs)
            : typeof toolInstance.func === "function"
              ? toolInstance.func(rawArgs)
              : Promise.reject(new Error("Invalid tool instance"));

        const result = await withTimeout(toolPromise, 8000, toolName);
        executionResults[toolName] = result;

        // If search_clauses was executed and returned clauses, record them
        if (toolName === "search_clauses" && result?.success && Array.isArray(result.clauses)) {
          newRetrievedClauses = result.clauses;
          toolContext.retrievedEvidence = result.clauses;
        }
      } catch (err) {
        executionResults[toolName] = {
          success: false,
          error: err?.message || "Tool execution failed.",
          isTimeout: err?.message?.includes("timed out") || false
        };
      } finally {
        executedCount += 1;
      }
    }

    return {
      toolResults: executionResults,
      toolExecutionCount: currentCount + executedCount,
      retrievedEvidence: newRetrievedClauses,
      status: "tools_executed"
    };
  };
}

/**
 * Pre-configured default executeToolsNode.
 */
export const defaultExecuteToolsNode = createExecuteToolsNode();
