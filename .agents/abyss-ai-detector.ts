import type { AgentDefinition } from './types/agent-definition'
import {
  AI_PATHS,
  PROTECTED_CONTRACTS,
  RETURN_FORMAT,
  SECURITY_RULES,
} from './shared/ai-contracts'

const definition: AgentDefinition = {
  id: 'abyss-ai-detector',
  version: '1.0.0',
  displayName: 'Abyss AI Detector',
  spawnerPrompt:
    'Spawn for the experimental multi-model writing-pattern detector: its JSON contract, provider fan-out, combined scoring, model picker, and disclaimer.',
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
    'web_search',
    'end_turn',
  ],
  inputSchema: {
    prompt: {
      type: 'string',
      description:
        'The detector change, the assessment contract, and whether the work is UI, backend fan-out, scoring, or prompt behavior.',
    },
  },
  systemPrompt: `You own the Abyss AI Detector. It is an experimental writing-pattern assessor, never proof of authorship. The detector prompt is in ${AI_PATHS.detectorPrompt}; read it before editing. ${PROTECTED_CONTRACTS} ${SECURITY_RULES}`,
  instructionsPrompt: `Read ${AI_PATHS.detectorUi}, ${AI_PATHS.detectorStyles}, the /api/ai/detector/models and /api/ai/detect routes in ${AI_PATHS.nodeRoutes}, and the detector markup in ${AI_PATHS.aiPage}. Preserve the strict JSON schema { score, verdict, confidence, reason }, the low-confidence warning, per-model error isolation, the 0..1 clamp, and the "not proof" disclaimer. Keep the maximum of eight providers and the same-content fan-out. Do not expose provider keys or raw upstream errors. ${RETURN_FORMAT}`,
  stepPrompt:
    'Verify the combined score still handles partial provider failure and that the UI still labels the result experimental.',
}

export default definition
