import { afterEach, beforeEach, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { parseDSL } from '@/lib/dsl'
import { setDirHandle } from '@/lib/folderIO'
import { makeCountingDirHandle } from '@/lib/testing/countingDirHandle'
import { buildDocsContext } from '@/lib/ai/docsContext'
import { useDocsStore } from '@/store/docs'
import DocsPane from './DocsPane'

const { workspace } = parseDSL(`workspace "Parcel Lab" {
  model {
    parcel = softwareSystem "Parcel Lab" {
      !docs docs
      !adrs adrs
      api = container "Backend API"
      agent = container "Agent Runtime"
    }
  }
}`)
const paths = ['docs/job.md', 'adrs/0001-job.md']
const source = '\uFEFF---\r\ntitle: Job contract\r\ncustom: keep\r\n---\r\n# Original'
let docs: ReturnType<typeof makeCountingDirHandle>
let adrs: ReturnType<typeof makeCountingDirHandle>
let root: ReturnType<typeof makeCountingDirHandle>
beforeEach(async () => {
  docs = makeCountingDirHandle({ 'job.md': source })
  adrs = makeCountingDirHandle({ '0001-job.md': '# 1. Retry\n\n## Status\n\nAccepted' })
  root = makeCountingDirHandle({ 'documentation-map.json': JSON.stringify({ api: paths, agent: paths }) })
  root.dir.getDirectoryHandle = async name => name === 'docs' ? docs.dir : adrs.dir
  await setDirHandle(root.dir)
  await useDocsStore.getState().load(workspace)
})
afterEach(() => useDocsStore.getState().reset())

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
async function edit(name: string | RegExp) {
  const pane = render(<DocsPane workspace={workspace} elementId="api" />)
  click(name)
  click('Edit')
  const input = screen.getByLabelText('Markdown source') as HTMLTextAreaElement
  await waitFor(() => expect(input.disabled).toBe(false))
  return { pane, input }
}

it('preserves raw metadata, updates both containers and sends the new text only once', async () => {
  const { pane, input } = await edit('Job contract')
  fireEvent.change(input, { target: { value: input.value.replace('Original', 'Revised') } })
  click('Preview')
  expect(screen.getByRole('heading', { name: 'Revised' })).toBeTruthy()
  click('Save')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(docs.content['job.md']).toBe(source.replace('Original', 'Revised'))
  expect(root.opened).toEqual({})
  expect(adrs.opened).toEqual({})
  pane.rerender(<DocsPane workspace={workspace} elementId="agent" />)
  click('Job contract')
  expect(screen.getByRole('heading', { name: 'Revised' })).toBeTruthy()
  const { bundles, links } = useDocsStore.getState()
  const context = buildDocsContext(bundles, workspace, null, { links })!
  expect(context.text).toContain('containers: Backend API [api], Agent Runtime [agent]')
  expect(context.text.match(/Revised/g)).toHaveLength(1)
  expect(context.conceptIds.has('docs/job')).toBe(true)
})

it('refreshes the decision title and status after a keyboard save', async () => {
  const { pane, input } = await edit(/1\. Retry/)
  fireEvent.change(input, { target: { value: '# 1. New policy\n\n## Status\n\nProposed' } })
  fireEvent.keyDown(input, { key: 's', ctrlKey: true })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  pane.rerender(<DocsPane workspace={workspace} elementId="agent" />)
  expect(screen.getByText('New policy')).toBeTruthy()
  expect(screen.getByText('Proposed')).toBeTruthy()
  expect(adrs.opened).toEqual({ '0001-job.md': 1 })
})

it('keeps a conflicting draft until explicit discard and preserves the external change', async () => {
  const { input } = await edit('Job contract')
  fireEvent.change(input, { target: { value: 'Draft' } })
  docs.content['job.md'] = 'External edit'
  click('Save')
  expect((await screen.findByRole('alert')).textContent).toContain('changed on disk')
  click('Cancel')
  click('Keep editing')
  expect(input.value).toBe('Draft')
  click('Cancel')
  click('Discard')
  expect(docs.content['job.md']).toBe('External edit')
})
