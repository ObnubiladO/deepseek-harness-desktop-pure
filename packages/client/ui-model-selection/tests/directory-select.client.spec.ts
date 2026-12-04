/**
 * The picker's shared directory is the one place a selection reaches the Host.
 * Its `select` used to forward only provider, model, and effort, so the Fast and
 * Ultracode toggles submitted an unchanged selection and snapped back to their
 * previous value. These tests pin the request on the wire.
 */
import { describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-remotes/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ModelCatalogDirectory } from '../src/client/catalog.ts'
import { ModelDirectory } from '../src/client/directory.ts'

const CATALOG: ModelCatalog = {
  default: { provider: 'anthropic', model: 'claude-opus-5-5' },
  routableProviders: ['anthropic'],
  groups: [{
    id: 'anthropic',
    name: 'Anthropic',
    models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5', fastMode: true, ultracode: true }],
  }],
  failures: [],
}

function directoryWith(selectModel: ReturnType<typeof vi.fn>): ModelDirectory {
  const catalog = {
    store: createSnapshotStore({ value: CATALOG, status: 'ready' as const, error: null }),
    load: async () => CATALOG,
    reasoningFor: () => undefined,
  }
  const projected = createSnapshotStore<unknown>({
    next: { provider: 'anthropic', model: 'claude-opus-5-5' },
    lastUsed: null,
  })
  return new ModelDirectory(
    { selectModel } as never,
    SessionId('s'),
    () => true,
    catalog as unknown as ModelCatalogDirectory,
    projected,
    () => false,
  )
}

describe('ModelDirectory.select', () => {
  it('forwards the fast-mode and ultracode controls to the Host', async () => {
    const selectModel = vi.fn(async (_request: Record<string, unknown>) => ({ ok: true, value: undefined }))
    const directory = directoryWith(selectModel)

    const outcome = await directory.select({
      provider: 'anthropic', model: 'claude-opus-5-5', speed: 'fast', ultracode: true,
    })

    expect(outcome.ok).toBe(true)
    expect(selectModel).toHaveBeenCalledWith({
      sessionId: 's',
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      speed: 'fast',
      ultracode: true,
    })
  })

  it('omits both controls when the selection does not name them', async () => {
    const selectModel = vi.fn(async (_request: Record<string, unknown>) => ({ ok: true, value: undefined }))
    const directory = directoryWith(selectModel)

    await directory.select({ provider: 'anthropic', model: 'claude-opus-5-5' })

    const request = selectModel.mock.calls[0]?.[0] ?? {}
    expect(request).not.toHaveProperty('speed')
    expect(request).not.toHaveProperty('ultracode')
  })
})
