/**
 * Local subset of Freebuff's AgentDefinition contract.
 *
 * Kept in the repository so `.agents/*.ts` files are checked without importing
 * a package that is not installed in this project.
 */

export type ToolName =
  | 'add_subgoal'
  | 'browser_logs'
  | 'code_search'
  | 'create_plan'
  | 'end_turn'
  | 'find_files'
  | 'read_docs'
  | 'read_files'
  | 'read_url'
  | 'run_file_change_hooks'
  | 'run_terminal_command'
  | 'spawn_agents'
  | 'str_replace'
  | 'think_deeply'
  | 'update_subgoal'
  | 'web_search'
  | 'write_file'
  | 'set_output'
  | 'skill'

export interface JsonObjectSchema {
  type: 'object'
  properties?: Record<string, unknown>
  required?: string[]
  additionalProperties?: boolean
}

export interface AgentDefinition {
  /** Lowercase letters, numbers, and hyphens only. */
  id: string
  version?: string
  publisher?: string
  displayName: string
  model: string
  reasoningOptions?: {
    enabled?: boolean
    exclude?: boolean
    effort?: 'max' | 'xhigh' | 'high' | 'medium' | 'low' | 'minimal' | 'none'
  }
  maxOutputTokens?: number
  mcpServers?: Record<string, unknown>
  toolNames?: ToolName[]
  spawnableAgents?: string[]
  outputMode?: 'last_message' | 'all_messages' | 'structured_output'
  outputSchema?: JsonObjectSchema
  spawnerPrompt?: string
  includeMessageHistory?: boolean
  inheritParentSystemPrompt?: boolean
  windowedFileReads?: boolean
  completionCheck?: boolean
  spawnableAgentsInSystemPrompt?: boolean
  systemPrompt?: string | { path: string }
  instructionsPrompt?: string
  stepPrompt?: string
  inputSchema?: {
    prompt?: { type: 'string'; description?: string }
    params?: JsonObjectSchema
  }
}
