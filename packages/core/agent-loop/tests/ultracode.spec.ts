/**
 * Ultracode is a Session policy, so the loop must assemble its guidance into the
 * system prompt for the steps that select it and leave later steps untouched.
 */
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-executor-native'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import AgentRegistry, { type Agent } from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { MockAdapter, textResponse } from './mock-adapter.ts'

async function harness(adapter: MockAdapter) {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt, { personaPrefix: '' })
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolExecutor)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, { agents: [] })
  ctx.llm.registerAdapter(['mock'], adapter)
  return ctx
}

function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        dispose()
        resolve()
      }
    })
  })
}

function systemOf(request: GenerateOptions | undefined): string | undefined {
  const head = request?.messages[0]
  if (head?.role !== 'system') return undefined
  return head.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('')
}

async function speak(ctx: Context, agent: Agent, text: string): Promise<void> {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  await waitForIdle(ctx, agent)
}

describe('ultracode', () => {
  it('adds workflow guidance only for the steps that select it', async () => {
    const adapter = new MockAdapter([textResponse('first'), textResponse('second')])
    const ctx = await harness(adapter)
    const agent = await ctx.agentLoop.create(SessionId('ultracode'), { provider: 'mock', model: 'mock' })

    agent.model.select({ provider: 'mock', model: 'mock', ultracode: true })
    await speak(ctx, agent, 'plan something substantial')
    expect(systemOf(adapter.requests[0])).toContain('Ultracode is on for this session.')
    expect(systemOf(adapter.requests[0])).toContain('workflow tool')
    expect(systemOf(adapter.requests[0])).toContain('must be carried by a real workflow')
    expect(systemOf(adapter.requests[0])).toContain('worktrees or explicit file ownership')
    expect(systemOf(adapter.requests[0])).toContain('final acceptance')

    // Selecting the same route without the policy drops the guidance.
    agent.model.select({ provider: 'mock', model: 'mock' })
    await speak(ctx, agent, 'just answer directly')
    expect(systemOf(adapter.requests[1])).not.toContain('Ultracode is on')
  })
})
