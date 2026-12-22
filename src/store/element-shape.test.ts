import { parse } from '@/lib/dsl/parser'
import { serialize } from '@/lib/dsl/serializer'
import { applyElementPatch } from './workspace-helpers'

it('round-trips a component shape without changing its icon, peers or tag style', () => {
  const { workspace } = parse(`workspace {
    model {
      system = softwareSystem "Shop" {
        api = container "API" {
          a = component "A" {
            tags "Worker"
            properties {
              "c4hero.icon" "none"
            }
          }
          b = component "B" {
            tags "Worker"
          }
        }
      }
    }
    views {
      styles {
        element "Worker" {
          shape Hexagon
        }
      }
    }
  }`)
  const [a] = workspace.model.softwareSystems[0].containers[0].components
  expect(applyElementPatch(workspace, a.id, { shape: 'Cylinder' })).toBe(true)
  expect(applyElementPatch(workspace, a.id, { shape: 'Cylinder' })).toBe(false)
  const result = parse(serialize(workspace))
  expect(result.errors).toEqual([])
  const [edited, peer] = result.workspace.model.softwareSystems[0].containers[0].components
  expect(edited.properties).toMatchObject({ 'c4hero.shape': 'Cylinder', 'c4hero.icon': 'none' })
  expect(peer.properties['c4hero.shape']).toBeUndefined()
  expect(applyElementPatch(result.workspace, edited.id, { shape: undefined })).toBe(true)
  const reset = serialize(result.workspace)
  expect(reset).not.toContain('c4hero.shape')
  expect(reset).toContain('shape Hexagon')
  expect(reset).toContain('c4hero.icon')
})
