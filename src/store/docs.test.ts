import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// An in-memory folder standing in for the File System Access API.
const fs = new Map<string, string>()
let folderOpen = true
/** When set, directory listings wait on it — lets a test hold a load in flight. */
let gate: Promise<void> | null = null
let failReads = false

vi.mock('@/lib/folderIO', () => ({
  getCurrentDirHandle: () => (folderOpen ? { name: 'shop' } : null),
  listFilesAt: async (dir: string) => {
    if (gate) await gate
    const prefix = `${dir}/`
    const names = [...fs.keys()].filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/')).map((p) => p.slice(prefix.length))
    return names.length ? names.sort() : null
  },
  readTextFileAt: async (path: string) => {
    if (failReads) throw new Error('Document too large')
    return fs.get(path) ?? null
  },
  writeTextFileAt: async (path: string, content: string) => { fs.set(path, content); return true },
}))

import { useDocsStore, bundleKey, selectElementDocs, selectElementHasDocs, selectWorkspaceDocs } from './docs'
import { useWorkspaceStore } from '@/store/workspace'
import { parseDSL, serializeDSL } from '@/lib/dsl'
import { buildDocsContext } from '@/lib/ai/docsContext'

const DSL = `
workspace "Shop" {
    !docs docs
    model {
        cust = person "Customer"
        shop = softwareSystem "Shop" {
            !adrs decisions/shop
        }
    }
    views {
        systemContext shop "Context" { include * }
    }
}`

function loadWs() {
  const { workspace } = parseDSL(DSL)
  useWorkspaceStore.getState().loadWorkspace(workspace)
  return useWorkspaceStore.getState().workspace!
}

beforeEach(() => {
  fs.clear()
  folderOpen = true
  gate = null
  failReads = false
  useDocsStore.getState().reset()
  vi.useFakeTimers({ now: new Date('2026-09-13T12:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useDocsStore.load', () => {
  it('shares documents and updates assistant associations without changing the source bundles', async () => {
    const { workspace: ws } = parseDSL(`workspace "Parcel Lab" {
      model {
        parcel = softwareSystem "Parcel Lab" {
          !docs docs
          !adrs adrs
          api = container "Backend API"
          agent = container "Agent Runtime"
        }
      }
    }`)
    fs.set('docs/job.md', '# Job')
    fs.set('docs/api.md', '# API')
    fs.set('docs/agent.md', '# Runtime')
    fs.set('adrs/0001-job-id.md', '# 1. Job ID')
    fs.set('private.md', '# Private')
    const { load } = useDocsStore.getState()
    await load(ws)
    const before = buildDocsContext(useDocsStore.getState().bundles, ws)
    expect(before?.included).toBe(4)
    const shared = ['docs/job.md', 'adrs/0001-job-id.md']
    fs.set('documentation-map.json', JSON.stringify({
      api: [...shared, 'docs/api.md', 'docs/job.md', 'private.md'],
      agent: [...shared, 'docs/agent.md'],
      parcel: shared,
    }))
    await load(ws)
    const { bundles, links } = useDocsStore.getState()
    const api = selectElementDocs(bundles, ws, 'api', links)
    const agent = selectElementDocs(bundles, ws, 'agent', links)
    expect(api.docs.map(d => d.title)).toEqual(['Job', 'API'])
    expect(agent.docs.map(d => d.title)).toEqual(['Job', 'Runtime'])
    expect(api.docs[0]).toBe(agent.docs[0])
    expect(api.adrs).toHaveLength(1)
    expect(api.adrs[0]).toBe(agent.adrs[0])
    expect(selectElementDocs(bundles, ws, 'parcel', links).docs).toHaveLength(3)
    expect(selectElementHasDocs(bundles, ws.model.softwareSystems[0].containers[1], links)).toBe(true)
    expect(buildDocsContext(bundles, ws)).toEqual(before)
    const context = () => {
      const state = useDocsStore.getState()
      return buildDocsContext(state.bundles, ws, null, { links: state.links })!
    }
    expect(context().text.match(/containers: Backend API \[api\], Agent Runtime \[agent\]/g)).toHaveLength(2)
    expect(context().included).toBe(4)
    useWorkspaceStore.getState().loadWorkspace(ws)
    const { changeLink } = useDocsStore.getState()
    const original = new Map(fs)
    for (const [kind, path] of [['docs', shared[0]], ['adrs', shared[1]]] as const) {
      expect(await changeLink('api', kind, path, false)).toBe(true)
      const header = () => context().text.split('\n').find(line => line.startsWith('=== ' + path.slice(0, -3) + ' |'))
      expect(header()).toContain('containers: Agent Runtime [agent]')
      expect(header()).not.toContain('[api]')
      const saved = JSON.parse(fs.get('documentation-map.json')!)
      expect(saved.api).not.toContain(path)
      expect(saved.agent).toContain(path)
      expect(saved.api).toContain('private.md')
      await load(ws)
      expect(useDocsStore.getState().links.get('api')![kind].some(d => d.path === path)).toBe(false)
      expect(await changeLink('api', kind, path, true)).toBe(true)
      expect(header()).toContain('containers: Backend API [api], Agent Runtime [agent]')
      expect(await changeLink('api', kind, path, true)).toBe(true)
      expect(JSON.parse(fs.get('documentation-map.json')!).api.filter((p: string) => p === path)).toHaveLength(1)
    }
    expect(await changeLink('api', 'docs', 'private.md', true)).toBe(false)
    expect(await changeLink('parcel', 'docs', 'docs/job.md', false)).toBe(false)
    expect(buildDocsContext(useDocsStore.getState().bundles, ws)).toEqual(before)
    for (const [path, text] of original) {
      if (path !== 'documentation-map.json') expect(fs.get(path)).toBe(text)
    }
    fs.set('documentation-map.json', '{')
    expect(await changeLink('api', 'docs', 'docs/job.md', false)).toBe(false)
    expect(fs.get('documentation-map.json')).toBe('{')
    await load(ws)
    expect(useDocsStore.getState().links.size).toBe(0)
    expect(context()).toEqual(before)
    expect(buildDocsContext(useDocsStore.getState().bundles, ws)).toEqual(before)
  })

  it('checks the document kind in version 1 maps and clears links on reset', async () => {
    fs.set('docs/overview.md', '# Overview')
    fs.set('documentation-map.json', JSON.stringify({
      version: 1, elements: { shop: { docs: ['docs/overview.md'], adrs: ['docs/overview.md'] } },
    }))
    await useDocsStore.getState().load(loadWs())
    expect(useDocsStore.getState().links.get('shop')).toMatchObject({ docs: [{ title: 'Overview' }], adrs: [] })
    expect(await useDocsStore.getState().changeLink('shop', 'docs', 'docs/overview.md', false)).toBe(true)
    expect(JSON.parse(fs.get('documentation-map.json')!)).toEqual({
      version: 1, elements: { shop: { docs: [], adrs: ['docs/overview.md'] } },
    })
    useDocsStore.getState().reset()
    expect(useDocsStore.getState().links.size).toBe(0)
  })

  it('reads every referenced bundle and marks missing folders', async () => {
    fs.set('docs/overview.md', '---\ntype: Documentation\ntitle: Overview\n---\n\n# Overview')
    fs.set('docs/index.md', '# Docs')
    const ws = loadWs()
    await useDocsStore.getState().load(ws)
    const { bundles, loaded } = useDocsStore.getState()
    expect(loaded).toBe(true)
    expect(bundles[bundleKey('docs', 'docs')]?.concepts.map((c) => c.title)).toEqual(['Overview'])
    expect(bundles[bundleKey('adrs', 'decisions/shop')]).toBeNull()

    expect(selectWorkspaceDocs(bundles, ws).docs.map((c) => c.title)).toEqual(['Overview'])
    expect(selectElementDocs(bundles, ws, 'shop')).toMatchObject({ adrs: [], missing: [{ kind: 'adrs', dir: 'decisions/shop' }] })
    expect(selectElementHasDocs(bundles, ws.model.softwareSystems[0])).toBe(false)
  })

  it('drops a load that is still in flight when the store is reset or reloaded', async () => {
    fs.set('docs/overview.md', '# Overview')
    const ws = loadWs()
    let release!: () => void
    gate = new Promise<void>((resolve) => { release = resolve })
    const stale = useDocsStore.getState().load(ws)
    useDocsStore.getState().reset()
    release()
    await stale
    expect(useDocsStore.getState().bundles).toEqual({})
    expect(useDocsStore.getState().loaded).toBe(false)

    // A newer load wins over an older one that finishes later.
    gate = new Promise<void>((resolve) => { release = resolve })
    const older = useDocsStore.getState().load(ws)
    gate = null
    fs.set('docs/second.md', '# Second')
    await useDocsStore.getState().load(ws)
    release()
    await older
    expect(selectWorkspaceDocs(useDocsStore.getState().bundles, ws).docs.map((c) => c.title)).toEqual(['Overview', 'Second'])
  })

  it('is empty without an open folder', async () => {
    folderOpen = false
    fs.set('docs/overview.md', '# Overview')
    await useDocsStore.getState().load(loadWs())
    expect(useDocsStore.getState().bundles).toEqual({})
    expect(useDocsStore.getState().loaded).toBe(true)
  })
})

describe('useDocsStore.create', () => {
  it('resolves null instead of throwing when a read fails mid-way', async () => {
    const ws = loadWs()
    await useDocsStore.getState().load(ws)
    failReads = true
    await expect(useDocsStore.getState().create('docs', {}, { title: 'Overview' })).resolves.toBeNull()
  })

  it('writes an ADR into an element bundle, numbers it, updates the index, and reloads', async () => {
    fs.set('decisions/shop/0001-first.md', '# 1. First\n\n## Status\n\nAccepted')
    const ws = loadWs()
    await useDocsStore.getState().load(ws)

    const path = await useDocsStore.getState().create('adrs', { elementId: 'shop' }, { title: 'Use Postgres', description: 'Need a DB' })
    expect(path).toBe('decisions/shop/0002-use-postgres.md')
    expect(fs.get(path!)).toContain('type: "Decision"')
    expect(fs.get(path!)).toContain('element: "shop"')
    expect(fs.get(path!)).toContain('timestamp: "2026-09-13T12:00:00.000Z"')
    expect(fs.get('decisions/shop/index.md')).toBe('# Architecture decision records\n\n- [Use Postgres](0002-use-postgres.md) - Need a DB\n')

    const { bundles } = useDocsStore.getState()
    expect(selectElementDocs(bundles, useWorkspaceStore.getState().workspace!, 'shop').adrs.map((c) => c.title)).toEqual(['First', 'Use Postgres'])
    expect(selectElementHasDocs(bundles, useWorkspaceStore.getState().workspace!.model.softwareSystems[0])).toBe(true)
    // No new directive: the element already declared the folder.
    expect(serializeDSL(useWorkspaceStore.getState().workspace!)).not.toContain('!adrs adrs/shop')
  })

  it('creates the folder and adds the !docs line to the element when none is declared', async () => {
    const ws = loadWs()
    await useDocsStore.getState().load(ws)
    const path = await useDocsStore.getState().create('docs', { elementId: 'cust' }, { title: 'Personas' })
    expect(path).toBe('docs/cust/personas.md')
    expect(fs.get('docs/cust/index.md')).toContain('- [Personas](personas.md)')

    const after = useWorkspaceStore.getState().workspace!
    expect(after.model.people[0].directives).toEqual(['!docs docs/cust'])
    const dsl = serializeDSL(after)
    expect(dsl).toMatch(/cust = person "Customer" \{\n\s+!docs docs\/cust\n\s+\}/)
    expect(parseDSL(dsl).errors).toHaveLength(0)
    // The undo stack recorded the directive so a stray create can be reverted.
    useWorkspaceStore.getState().undo()
    expect(useWorkspaceStore.getState().workspace!.model.people[0].directives).toBeUndefined()
  })

  it('adds a workspace-scope !adrs line for a workspace-level decision', async () => {
    const ws = loadWs()
    await useDocsStore.getState().load(ws)
    const path = await useDocsStore.getState().create('adrs', {}, { title: 'Record decisions' })
    expect(path).toBe('adrs/0001-record-decisions.md')
    const after = useWorkspaceStore.getState().workspace!
    expect(after.directives).toContainEqual({ scope: 'workspace', raw: '!adrs adrs' })
    expect(serializeDSL(after)).toContain('!adrs adrs')
    // Second create reuses the folder and directive.
    await useDocsStore.getState().create('adrs', {}, { title: 'Another' })
    expect(after.directives!.filter((d) => d.raw === '!adrs adrs')).toHaveLength(1)
    expect(fs.has('adrs/0002-another.md')).toBe(true)
  })

  it('returns null without an open folder and writes nothing', async () => {
    folderOpen = false
    loadWs()
    expect(await useDocsStore.getState().create('docs', {}, { title: 'X' })).toBeNull()
    expect(fs.size).toBe(0)
  })
})
