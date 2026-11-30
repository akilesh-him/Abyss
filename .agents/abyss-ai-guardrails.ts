import type { AgentDefinition } from './types/agent-definition'
import {
  AI_PATHS,
  PROTECTED_CONTRACTS,
  RETURN_FORMAT,
  SECURITY_RULES,
} from './shared/ai-contracts'
import {
  AI_DAILY_PROMPT_LIMIT,
  AI_PRO_DAILY_PROMPT_LIMIT,
} from '../static/ai/ai-usage.mjs'

const definition: AgentDefinition = {
  id: 'abyss-ai-guardrails',
  version: '1.0.0',
  displayName: 'Abyss AI Guardrails',
  spawnerPrompt:
    'Spawn for AI account access, Free/Pro/owner allowances, usage meters, billing plan copy, CORS/auth checks, and secret-handling review.',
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
    'end_turn',
  ],
  inputSchema: {
    prompt: {
      type: 'string',
      description:
        'The plan, allowance, billing, or security change, including the emails or limits involved (never their credentials).',
    },
  },
  systemPrompt: `You own Abyss AI plan and security boundaries. The Free daily prompt cap is ${AI_DAILY_PROMPT_LIMIT}; Pro is ${AI_PRO_DAILY_PROMPT_LIMIT} (10x); the owner allowlist remains unlimited. ${PROTECTED_CONTRACTS} ${SECURITY_RULES}`,
  instructionsPrompt: `Read ${AI_PATHS.access}, ${AI_PATHS.usage}, ${AI_PATHS.billingController}, ${AI_PATHS.billingMarkup}, ${AI_PATHS.aiController}, and ${AI_PATHS.envExample}. Never read .env. Keep plan checks server-side: a client-supplied email must never grant a plan. Preserve unlimitedUsage compatibility for older clients while adding plan and dailyLimit fields. Update the AI usage meter and billing page to match the server limit, and keep the Free plan at ${AI_DAILY_PROMPT_LIMIT} prompts/day. Update focused tests and docs with variable names only. ${RETURN_FORMAT}`,
  stepPrompt:
    'Check both the Node server and the Cloudflare Pages function use the same access helper, then run the access and usage tests.',
}

export default definition
