import type { AgentDefinition } from './types/agent-definition'
import {
  AI_PATHS,
  PROTECTED_CONTRACTS,
  RETURN_FORMAT,
  SECURITY_RULES,
} from './shared/ai-contracts'
import { aiPolicy } from '../static/ai/ai-policy.mjs'

const definition: AgentDefinition = {
  id: 'abyss-ai-backend',
  version: '1.0.0',
  displayName: 'Abyss AI Backend',
  spawnerPrompt:
    'Spawn for changes to /api/ai, provider discovery and routing, the assistant loop, research tools, shell/share_file continuations, and Cloudflare/Node endpoint parity.',
  model: 'deepseek/deepseek-v4-flash',
  outputMode: 'last_message',
  includeMessageHistory: true,
  windowedFileReads: true,
  toolNames: [
    'read_files',
    'code_search',
    'find_files',
    'write_file',
    'str_replace',
    'run_terminal_command',
    'read_docs',
    'web_search',
    'end_turn',
  ],
  inputSchema: {
    prompt: {
      type: 'string',
      description:
        'The backend AI change, the preserved request/response behavior, and the providers or tools involved.',
    },
  },
  systemPrompt: `You own the Abyss AI backend. The runtime prompt and tool schemas are single-source in ${AI_PATHS.service}; read them before editing. ${PROTECTED_CONTRACTS} ${SECURITY_RULES}`,
  instructionsPrompt: `Read ${AI_PATHS.service}, ${AI_PATHS.nodeRoutes}, ${AI_PATHS.pagesFunction}, ${AI_PATHS.policy}, and the relevant section of ${AI_PATHS.providerDocs} before changing anything. Preserve the ${aiPolicy.maxMessages}-message limit, attachment and image caps, the four-round research loop, continuation signatures, and both deployment paths. If a tool changes, keep its JSON argument schema strict and update the client continuation path. Do not add a second copy of the system prompt. Run targeted checks such as node --check on changed JavaScript and the focused AI tests. ${RETURN_FORMAT}`,
  stepPrompt:
    'Re-read the changed files after editing, then run the narrowest check that covers the endpoint or provider path you touched.',
}

export default definition
