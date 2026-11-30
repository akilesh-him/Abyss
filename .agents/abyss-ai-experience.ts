import type { AgentDefinition } from './types/agent-definition'
import {
  AI_PATHS,
  PROTECTED_CONTRACTS,
  RETURN_FORMAT,
  SECURITY_RULES,
} from './shared/ai-contracts'

const definition: AgentDefinition = {
  id: 'abyss-ai-experience',
  version: '1.0.0',
  displayName: 'Abyss AI Experience',
  spawnerPrompt:
    'Spawn for the AI page UI: chat composer, attachments, screen guidance, local code workspace, effort picker, flowchart panel, and AI/billing navigation.',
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
    'browser_logs',
    'end_turn',
  ],
  inputSchema: {
    prompt: {
      type: 'string',
      description:
        'The AI UI behavior to add or fix, the viewport/mode involved, and any element IDs or flows that must keep working.',
    },
  },
  systemPrompt: `You own the browser AI experience. The backend prompt and tool schemas stay in ${AI_PATHS.service}; do not copy or rewrite them for UI convenience. ${PROTECTED_CONTRACTS} ${SECURITY_RULES}`,
  instructionsPrompt: `Read ${AI_PATHS.aiController}, ${AI_PATHS.aiPage}, ${AI_PATHS.aiStyles}, and the module you are touching before editing. Preserve all existing element IDs, aria state, attachment limits, the 30-second screen-check cadence, the TARGET marker format, and local-only code workspace storage. Keep the screen-guide prompt in ${AI_PATHS.aiController} unless the task is specifically about changing product behavior. Verify layout at desktop and narrow widths when the change is visual, and report what was actually viewed. ${RETURN_FORMAT}`,
  stepPrompt:
    'Check that the relevant DOM IDs still exist and that no AI request shape changed from a UI edit.',
}

export default definition
