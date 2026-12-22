import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link2, Save } from 'lucide-react'
import DialogShell from '@/components/shared/DialogShell'
import { announce } from '@/lib/announce'
import { parseFrontmatter } from '@/lib/docs/frontmatter'
import { openDocumentSource } from '@/lib/folderIO'
import { useDocsStore } from '@/store/docs'
import type { Workspace } from '@/types/model'
import Markdown from './Markdown'
import './DocumentEditor.css'

type Source = Awaited<ReturnType<typeof openDocumentSource>>
const normalize = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
const button = 'hover-subtle doc-editor-action'

export default function DocumentEditor({ path, owners, workspace, onClose }: {
  path: string
  owners: string[]
  workspace: Workspace
  onClose: () => void
}) {
  const [source, setSource] = useState<Source>()
  const [draft, setDraft] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [discard, setDiscard] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const dirty = !!source && draft !== normalize(source.original)

  useEffect(() => {
    if (source && !preview && !discard) input.current?.focus()
  }, [source, preview, discard])

  useEffect(() => {
    let active = true
    openDocumentSource(path).then(file => {
      if (!active) return
      setSource(file)
      setDraft(normalize(file.original))
    }).catch(() => {
      if (active) setError('Cannot open the file. Check the path, permissions and UTF-8 encoding.')
    })
    return () => { active = false }
  }, [path])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function close() {
    if (busy) return
    if (dirty) setDiscard(true)
    else onClose()
  }

  async function save() {
    if (!source || busy || !dirty || !draft.trim()) return
    setBusy(true)
    setError('')
    try {
      const bom = source.original.startsWith('\uFEFF') ? '\uFEFF' : ''
      const text = source.original.includes('\r\n') ? draft.replace(/\n/g, '\r\n') : draft
      const result = await source.save(bom + text)
      if (result === 'conflict') {
        setError('The file changed on disk. Copy your draft and reopen the editor to see the latest version.')
        return
      }
      if (result !== 'saved') {
        setError('Check the open folder and the 10 MB file limit.')
        return
      }
      // Refresh the same bundles used by the inspector, linked elements and the assistant.
      await useDocsStore.getState().load(workspace)
      announce(`Saved ${path}`)
      onClose()
    } catch {
      setError('Cannot save the document. Check the file and write permissions. Your draft is still here.')
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div data-canvas-chrome="document-editor" onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        if (discard) setDiscard(false)
        else close()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!discard) void save()
      }
    }}>
      <DialogShell ariaLabel="Edit Markdown" closeOnEscape={false} onClose={close}
        className="glass-panel-solid doc-editor flex flex-col gap-3 p-4"
        style={{ width: 'min(740px, 95vw)', maxHeight: '90dvh' }}>
        <div className="flex items-center gap-3">
          <code className="min-w-0 flex-1 truncate text-sm" title={path}>{path}</code>
          <button type="button" className={button} disabled={!source || busy} onClick={() => setPreview(!preview)}>
            {preview ? 'Edit Markdown' : 'Preview'}
          </button>
        </div>
        {owners.length > 0 && <div className="doc-editor-links flex items-center gap-2">
          <Link2 size={14} className="shrink-0 text-accent" />
          <span className="max-h-16 overflow-auto break-words">Linked elements · {owners.join(' · ')}</span>
        </div>}
        <textarea ref={input} aria-label="Markdown source" disabled={!source || busy} hidden={preview}
          className="doc-editor-content" value={draft} spellCheck={false}
          onChange={e => { setDraft(e.target.value); setDiscard(false) }} />
        {preview && <div className="doc-editor-content">
          <Markdown text={parseFrontmatter(draft).body} />
        </div>}
        {error && <p role="alert" className="text-sm">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {discard ? <>
            <span className="mr-auto text-sm">Discard your changes?</span>
            <button type="button" className={button} onClick={() => setDiscard(false)}>Keep editing</button>
            <button type="button" className={button} onClick={onClose}>Discard</button>
          </> : <>
            <span className="mr-auto text-xs text-text-muted">{dirty && 'Unsaved changes'}</span>
            <button type="button" className={button} disabled={busy} onClick={close}>Cancel</button>
            <button type="button" className="doc-editor-action doc-editor-save"
              disabled={!dirty || !draft.trim() || busy} onClick={() => void save()}>
              <Save size={13} /> {busy ? 'Saving…' : 'Save'}
            </button>
          </>}
        </div>
      </DialogShell>
    </div>, document.body,
  )
}
