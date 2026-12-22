import { create } from 'zustand'
import type { ModelElement, Workspace } from '@/types/model'
import {
  allDocsDirs,
  appendToIndex,
  bundleKey,
  defaultDocsDir,
  dirTitle,
  docsDirectiveLine,
  elementDocsScope,
  nextAdrFilename,
  parseDocsBundle,
  renderNewAdr,
  renderNewDoc,
  slugify,
  uniqueDocFilename,
  workspaceDocsScope,
  type DocConcept,
  type DocsBundle,
  type DocsKind,
  type DocsScope,
  type NewDocInput,
} from '@/lib/docs/bundle'
import { getCurrentDirHandle, listFilesAt, readTextFileAt, writeTextFileAt } from '@/lib/folderIO'
import { findElementHelper } from '@/store/workspace-helpers'
import { useWorkspaceStore } from '@/store/workspace'
import { createLogger } from '@/lib/logger'

const log = createLogger('docs')

type Links = Map<string, Record<DocsKind, DocConcept[]>>

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

const mapFile = 'documentation-map.json'

function parseMap(text: string | null) {
  const raw: unknown = JSON.parse(text ?? '{}')
  if (!isRecord(raw)) throw new Error('Invalid documentation map')
  const flat = !('version' in raw) || Array.isArray(raw.version)
  const entries = flat ? raw : raw.version === 1 ? raw.elements : null
  if (!isRecord(entries)) throw new Error('Unsupported documentation map')
  return { raw, flat, entries }
}

function updatedMap(text: string | null, id: string, kind: DocsKind, path: string, add: boolean) {
  const { raw, flat, entries } = parseMap(text)
  const entry = Object.hasOwn(entries, id) ? entries[id] : undefined
  const target = flat ? entries : (entry === undefined ? {} : entry)
  if (!isRecord(target)) throw new Error('Invalid element entry')
  const key = flat ? id : kind
  const paths = Object.hasOwn(target, key) ? target[key] : []
  if (!Array.isArray(paths) || paths.some(p => typeof p !== 'string')) throw new Error('Invalid paths')
  if (paths.includes(path) === add) return text
  const next = add ? [...paths, path] : paths.filter(p => p !== path)
  const value = flat ? next : { ...target, [kind]: next }
  const changed = { ...entries, [id]: value }
  return JSON.stringify(flat ? changed : { ...raw, elements: changed }, null, 2) + '\n'
}

// Resolve only files already loaded from DSL directives. Never read a path from the map.
function resolveLinks(bundles: DocsState['bundles'], text: string | null): Links {
  const links: Links = new Map()
  try {
    if (!text) return links
    const { flat, entries } = parseMap(text)
    const index: Record<DocsKind, Map<string, DocConcept>> = { docs: new Map(), adrs: new Map() }
    for (const bundle of Object.values(bundles)) {
      if (bundle) for (const doc of bundle.concepts) index[bundle.kind].set(doc.path, doc)
    }
    for (const [id, entry] of Object.entries(entries)) {
      const linked: Record<DocsKind, DocConcept[]> = { docs: [], adrs: [] }
      for (const kind of ['docs', 'adrs'] as const) {
        const paths = flat ? entry : isRecord(entry) ? entry[kind] : null
        if (!Array.isArray(paths)) continue
        for (const path of new Set(paths)) {
          const doc = typeof path === 'string' && index[kind].get(path)
          if (doc) linked[kind].push(doc)
        }
      }
      if (linked.docs.length || linked.adrs.length) links.set(id, linked)
    }
  } catch (err) {
    log.warn('Cannot read documentation-map.json', err)
  }
  return links
}

/**
 * The documentation attached to the open workspace through `!docs` / `!adrs`
 * directives, read from disk as OKF bundles. Lives beside the workspace store
 * rather than inside it: docs are files the DSL points at, not part of the
 * model, so they are never serialized, undone or diffed with it.
 *
 * Loading needs an open folder (File System Access API). Without one the
 * store is simply empty and the UI says why.
 */

export interface DocsState {
  links: Links
  savingLink: boolean
  changeLink: (id: string, kind: DocsKind, path: string, add: boolean) => Promise<boolean>
  /** Loaded bundles keyed by `kind:dir`. A key maps to `null` while its
   *  folder does not exist on disk. */
  bundles: Record<string, DocsBundle | null>
  /** True once a load has run for the current directive set. */
  loaded: boolean
  /** Re-read every bundle the workspace references. Safe to call often:
   *  no-op without an open folder. Only the latest call lands: a slower,
   *  earlier read (or one still in flight when the store is reset) is
   *  dropped rather than overwriting newer state. */
  load: (ws: Workspace) => Promise<void>
  /** Write a new doc or ADR into the scope's bundle, creating the folder,
   *  the index and — when the scope has no directive yet — the `!docs` /
   *  `!adrs` line in the DSL. Resolves with the new file's path, or `null`
   *  when nothing could be written (no folder open, or the write failed). */
  create: (kind: DocsKind, scope: { elementId?: string }, input: NewDocInput) => Promise<string | null>
  reset: () => void
}

export { bundleKey }

/** Identity of the most recent load / reset; a load whose ticket is stale by
 *  the time its reads finish discards its result. */
let loadTicket = 0

export const useDocsStore = create<DocsState>((set, get) => ({
  links: new Map(),
  savingLink: false,
  bundles: {},
  loaded: false,

  load: async (ws) => {
    const ticket = ++loadTicket
    const refs = allDocsDirs(ws)
    if (!getCurrentDirHandle() || refs.length === 0) {
      set({ bundles: {}, links: new Map(), loaded: true })
      return
    }
    const bundles: Record<string, DocsBundle | null> = {}
    await Promise.all(refs.map(async ({ kind, dir }) => {
      try {
        const names = await listFilesAt(dir)
        if (names === null) {
          bundles[bundleKey(kind, dir)] = null
          return
        }
        const files = await Promise.all(
          names.filter((n) => n.toLowerCase().endsWith('.md')).map(async (name) => ({
            name,
            text: (await readTextFileAt(`${dir}/${name}`)) ?? '',
          })),
        )
        bundles[bundleKey(kind, dir)] = parseDocsBundle(kind, dir, files)
      } catch (err) {
        // A folder we cannot read shows as absent rather than breaking the
        // load for every other bundle.
        log.warn('docs bundle unreadable', { kind, dir, err })
        bundles[bundleKey(kind, dir)] = null
      }
    }))
    if (ticket !== loadTicket) return
    const text = await readTextFileAt(mapFile).catch((err) => {
      log.warn('Cannot read documentation map', err)
      return null
    })
    if (ticket !== loadTicket) return
    set({ bundles, links: resolveLinks(bundles, text), loaded: true })
  },

  changeLink: async (id, kind, path, add) => {
    const { bundles, savingLink } = get()
    const ticket = loadTicket
    const ws = useWorkspaceStore.getState().workspace
    const element = ws && findElementHelper(ws, id)
    if (savingLink || !element || !getCurrentDirHandle()) return false
    const dir = elementDocsScope(element)[kind]
    if (dir && bundles[bundleKey(kind, dir)]?.concepts.some(c => c.path === path)) return false
    if (!Object.values(bundles).some(b => b?.kind === kind && b.concepts.some(c => c.path === path))) return false
    set({ savingLink: true })
    try {
      // Merge into the latest file. Preserve other elements and unresolved references.
      const text = await readTextFileAt(mapFile)
      if (ticket !== loadTicket || ws !== useWorkspaceStore.getState().workspace) return false
      const next = updatedMap(text, id, kind, path, add)
      if (next !== text && next !== null && !(await writeTextFileAt(mapFile, next))) return false
      if (ticket !== loadTicket) return false
      set({ links: resolveLinks(bundles, next) })
      return true
    } catch (err) {
      log.warn('Cannot update documentation map', err)
      return false
    } finally {
      set({ savingLink: false })
    }
  },

  create: async (kind, scope, input) => {
    const wsStore = useWorkspaceStore.getState()
    const ws = wsStore.workspace
    if (!ws || !getCurrentDirHandle()) return null

    const element = scope.elementId ? findElementHelper(ws, scope.elementId) : undefined
    const existingScope: DocsScope = element ? elementDocsScope(element) : workspaceDocsScope(ws)
    let dir = existingScope[kind]
    const needsDirective = dir === undefined
    if (dir === undefined) dir = defaultDocsDir(kind, scope.elementId)

    // Reads can throw (permission revoked, an oversized index.md); the
    // callers only branch on the path, so a failure is a `null` like any
    // other failed write.
    let path: string
    try {
      const existing = (await listFilesAt(dir)) ?? []
      const file = kind === 'adrs'
        ? nextAdrFilename(existing, input.title)
        : uniqueDocFilename(existing, slugify(input.title))
      // The file's leading number, however many digits adr-tools reached.
      const number = kind === 'adrs' ? parseInt(file, 10) : 0
      const content = kind === 'adrs'
        ? renderNewAdr({ ...input, number, elementId: scope.elementId })
        : renderNewDoc({ ...input, elementId: scope.elementId })

      path = `${dir}/${file}`
      if (!(await writeTextFileAt(path, content))) return null

      // Keep the bundle's section index in step, as an OKF consumer expects.
      const indexPath = `${dir}/index.md`
      const index = appendToIndex(await readTextFileAt(indexPath), dirTitle(kind, dir), file, input.title, input.description)
      await writeTextFileAt(indexPath, index)
    } catch (err) {
      log.error('docs create failed', { kind, dir, err })
      return null
    }

    if (needsDirective) {
      const line = docsDirectiveLine(kind, dir)
      if (scope.elementId) wsStore.addElementDirective(scope.elementId, line)
      else wsStore.addWorkspaceDirective(line)
    }

    const current = useWorkspaceStore.getState().workspace
    if (current) await get().load(current)
    return path
  },

  reset: () => { loadTicket++; set({ bundles: {}, links: new Map(), loaded: false }) },
}))

// ─── Selectors ───────────────────────────────────────────────────────

export interface ScopedDocs {
  scope: DocsScope
  docs: DocConcept[]
  adrs: DocConcept[]
  /** Folders the DSL names that do not exist on disk. */
  missing: Array<{ kind: DocsKind; dir: string }>
}

function collect(bundles: DocsState['bundles'], scope: DocsScope): ScopedDocs {
  const out: ScopedDocs = { scope, docs: [], adrs: [], missing: [] }
  for (const kind of ['docs', 'adrs'] as const) {
    const dir = scope[kind]
    if (!dir) continue
    const bundle = bundles[bundleKey(kind, dir)]
    if (bundle === null) out.missing.push({ kind, dir })
    else if (bundle) out[kind] = bundle.concepts
  }
  return out
}

export function selectWorkspaceDocs(bundles: DocsState['bundles'], ws: Workspace): ScopedDocs {
  return collect(bundles, workspaceDocsScope(ws))
}

export function selectElementDocs(bundles: DocsState['bundles'], ws: Workspace, elementId: string, links?: Links): ScopedDocs {
  const element = findElementHelper(ws, elementId)
  const result = collect(bundles, element ? elementDocsScope(element) : {})
  const linked = element && links?.get(elementId)
  if (linked) {
    for (const kind of ['docs', 'adrs'] as const) {
      const own = new Set(result[kind].map((doc) => doc.path))
      result[kind] = result[kind].concat(linked[kind].filter((doc) => !own.has(doc.path)))
    }
  }
  return result
}

/** Subscribe to the badge state without building the full inspector list. */
export function selectElementHasDocs(bundles: DocsState['bundles'], element: Pick<ModelElement, 'id' | 'directives'>, links?: Links): boolean {
  if (links?.has(element.id)) return true
  const scope = elementDocsScope(element)
  return (['docs', 'adrs'] as const).some((kind) => {
    const dir = scope[kind]
    return !!dir && (bundles[bundleKey(kind, dir)]?.concepts.length ?? 0) > 0
  })
}
