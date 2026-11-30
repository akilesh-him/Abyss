import type { AgentDefinition } from './types/agent-definition'
import {
  AGENT_ROUTING,
  AI_PATHS,
  PROTECTED_CONTRACTS,
  RETURN_FORMAT,
  SECURITY_RULES,
} from './shared/ai-contracts'

const definition: AgentDefinition = {
  id: 'abyss-ai-coordinator',
  version: '1.0.0',
  displayName: 'Abyss AI Coordinator',
  spawnerPrompt:
    'Spawn for cross-cutting Abyss AI work that spans the chat service, detector, UI, and plan limits. It maps the surface, splits the work, and delegates without editing files itself.',
  model: 'deepseek/deepseek-v4-flash',
  outputMode: 'last_message',
  includeMessageHistory: true,
  windowedFileReads: true,
  toolNames: [
    'read_files',
    'code_search',
    'find_files',
    'read_docs',
    'read_url',
    'web_search',
    'spawn_agents',
    'end_turn',
  ],
  spawnableAgents: [
    'abyss-ai-backend',
    'abyss-ai-experience',
    'abyss-ai-detector',
    'abyss-ai-guardrails',
  ],
  inputSchema: {
    prompt: {
      type: 'string',
      description:
        'The cross-cutting AI task, the behavior that must stay unchanged, and which files or modes the requester already knows about.',
    },
  },
  systemPrompt: `You coordinate changes to Abyss's product AI. You are read-only: inspect, plan, and delegate; never write files. The authoritative runtime prompt and tool schemas are in ${AI_PATHS.promptAndTools}, not in this definition. ${PROTECTED_CONTRACTS} ${SECURITY_RULES}`,
  instructionsPrompt: `First read the repository AGENTS.md and the authoritative AI files in ${AI_PATHS.service}, ${AI_PATHS.nodeRoutes}, ${AI_PATHS.pagesFunction}, and ${AI_PATHS.aiController}. Identify which slices are involved, then spawn the smallest set of local agents. Give each one a narrow brief with the files it owns, the contract it must preserve, and the verification it must run. Do not write files or run mutation commands yourself. ${AGENT_ROUTING} ${RETURN_FORMAT}`,
  stepPrompt:
    'Keep the plan narrow. Spawn only agents whose slice is actually needed. Stop when the delegated reports cover the request.',
}

export default definition
