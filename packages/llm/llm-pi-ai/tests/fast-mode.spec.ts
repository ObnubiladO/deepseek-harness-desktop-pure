/**
 * Fast mode end to end at the adapter boundary: the capability the seam validates
 * against, and the provider field each protocol carries on the wire.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import * as LlmPiAi from '@deepseek-ai/dsh-llm-pi-ai'
import { resolveProfiles } from '../src/config.ts'
import { memoryAuth } from './auth-double.ts'
import { assemble } from './assemble.ts'
import { closeMockServers, mockServer } from './mock-server.ts'

afterEach(closeMockServers)

const user = (text: string) => createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }] })

/** Codex derives an account id from the ChatGPT token before it contacts the server. */
const CODEX_TOKEN = `e30.${Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'fixture-account' } })).toString('base64url')}.fixture`

/** Capture the single request the adapter sends for one call. */
async function requestFor(
  provider: string,
  model: string,
  controls: Partial<GenerateOptions>,
  apiKey = 'fixture-key',
): Promise<Record<string, unknown>> {
  const server = await mockServer([{ status: 401, body: JSON.stringify({ error: { message: 'fixture rejection' } }) }])
  const ctx = new Context()
  const runtime = ctx.plugin(LlmRuntime)
  try {
    await runtime
    const adapter = new LlmPiAi.PiAiAdapter({
      profiles: () => resolveProfiles({ [provider]: { baseURL: server.url, apiKeyEnv: 'PI_FAST_MODE_KEY', transport: 'sse' } }),
      resolveApiKey: () => Promise.resolve(apiKey),
      auth: memoryAuth(),
    })
    const dispose = ctx.llm.registerAdapter([provider], adapter)
    try {
      await assemble(ctx, { provider, model, messages: [user('hello')], ...controls })
      expect(server.requests).toHaveLength(1)
      return server.requests[0] as Record<string, unknown>
    } finally { dispose() }
  } finally { await runtime.dispose() }
}

/** The capability the seam reads, straight from the adapter's model descriptor. */
async function capabilityOf(provider: string, model: string): Promise<{ fastMode?: boolean }> {
  const adapter = new LlmPiAi.PiAiAdapter({
    profiles: () => resolveProfiles({ [provider]: { apiKeyEnv: 'PI_FAST_MODE_KEY' } }),
    resolveApiKey: () => Promise.resolve('fixture-key'),
    auth: memoryAuth(),
  })
  const call = await adapter.prepareCall(provider, model)
  return {
    ...call.model.fastMode === true ? { fastMode: true } : {},
    ...call.model.ultracode === true ? { ultracode: true } : {},
  }
}

describe('fast mode capability', () => {
  it('offers fast mode on the Claude models Anthropic documents and on OpenAI routes', async () => {
    expect(await capabilityOf('anthropic', 'claude-opus-5-5')).toEqual({ fastMode: true, ultracode: true })
    expect(await capabilityOf('anthropic', 'claude-fable-5-2')).toEqual({ fastMode: true, ultracode: true })
    // Opus 4.8 deprecates fast mode, and Opus 4.7 never had it.
    expect(await capabilityOf('anthropic', 'claude-opus-4-8')).toEqual({ ultracode: true })
    expect(await capabilityOf('anthropic', 'claude-opus-4-7')).toEqual({ ultracode: true })
    // OpenAI downgrades an unavailable tier instead of failing, so its routes may offer it.
    expect(await capabilityOf('openai', 'gpt-6.2-sol')).toEqual({ fastMode: true })
    expect(await capabilityOf('openai-codex', 'gpt-6.2-astra')).toEqual({ fastMode: true })
  })

  it('rejects a fast request on a model that cannot serve it, before provider I/O', async () => {
    const server = await mockServer([{ status: 401, body: JSON.stringify({ error: { message: 'unused' } }) }])
    const ctx = new Context()
    await ctx.plugin(LlmRuntime)
    const adapter = new LlmPiAi.PiAiAdapter({
      profiles: () => resolveProfiles({ anthropic: { baseURL: server.url, apiKeyEnv: 'PI_FAST_MODE_KEY', transport: 'sse' } }),
      resolveApiKey: () => Promise.resolve('fixture-key'),
      auth: memoryAuth(),
    })
    const dispose = ctx.llm.registerAdapter(['anthropic'], adapter)
    try {
      await expect(ctx.llm.resolveCallConfig({ provider: 'anthropic', model: 'claude-opus-4-8', speed: 'fast' }))
        .rejects.toMatchObject({ code: 'UNSUPPORTED_SPEED' })
      expect(server.requests).toHaveLength(0)
      // Through the loop the same rejection ends the turn instead of streaming.
      const result = await assemble(ctx, {
        provider: 'anthropic', model: 'claude-opus-4-8', messages: [user('hello')], speed: 'fast',
      })
      expect(result.finish).toMatchObject({ kind: 'error', failure: { code: 'UNSUPPORTED_SPEED' } })
    } finally {
      dispose()
      await ctx.fiber.dispose()
    }
  })

  it('does not offer fast mode on a hand-declared route that is not OpenAI-owned', async () => {
    // A private gateway may reject an unknown service_tier, so the capability stays off
    // there and the seam refuses the request instead of sending a field it cannot vouch for.
    const server = await mockServer([{ status: 401, body: JSON.stringify({ error: { message: 'unused' } }) }])
    const ctx = new Context()
    await ctx.plugin(LlmRuntime)
    const adapter = new LlmPiAi.PiAiAdapter({
      profiles: () => resolveProfiles({
        gateway: { api: 'openai-completions', baseURL: server.url, apiKeyEnv: 'PI_FAST_MODE_KEY', models: [{ id: 'acme-fast' }] },
      }),
      resolveApiKey: () => Promise.resolve('fixture-key'),
      auth: memoryAuth(),
    })
    const dispose = ctx.llm.registerAdapter(['gateway'], adapter)
    try {
      await expect(ctx.llm.resolveCallConfig({ provider: 'gateway', model: 'acme-fast', speed: 'fast' }))
        .rejects.toMatchObject({ code: 'UNSUPPORTED_SPEED' })
      expect(server.requests).toHaveLength(0)
    } finally {
      dispose()
      await ctx.fiber.dispose()
    }
  })
})

describe('fast mode on the wire', () => {
  it('sends Anthropic speed and never the OpenAI field', async () => {
    const withFast = await requestFor('anthropic', 'claude-opus-5-5', { speed: 'fast' })
    expect(withFast.speed).toBe('fast')
    expect(withFast).not.toHaveProperty('service_tier')

    const standard = await requestFor('anthropic', 'claude-opus-5-5', {})
    expect(standard).not.toHaveProperty('speed')
  })

  it('sends the OpenAI premium tier as service_tier priority', async () => {
    const responses = await requestFor('openai', 'gpt-6.2-sol', { speed: 'fast' })
    expect(responses.service_tier).toBe('priority')
    expect(responses).not.toHaveProperty('speed')

    const codex = await requestFor('openai-codex', 'gpt-6.2-astra', { speed: 'fast' }, CODEX_TOKEN)
    expect(codex.service_tier).toBe('priority')

    const standard = await requestFor('openai', 'gpt-6.2-sol', {})
    expect(standard).not.toHaveProperty('service_tier')
  })
})
