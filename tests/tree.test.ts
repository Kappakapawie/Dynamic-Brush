import { describe, expect, it } from 'vitest'
import { layoutTree } from '../src/ui/tree'

describe('undo tree layout', () => {
  it('puts a straight line of picks in one row', () => {
    const { placed, rows } = layoutTree([{ id: 1, parent: null }, { id: 2, parent: 1 }, { id: 3, parent: 2 }])
    expect(rows).toBe(1)
    expect(placed.map((p) => p.col)).toEqual([0, 1, 2])
  })

  it('opens a new row for a branch and keeps every node', () => {
    // 1 -> 2 -> 3, then back to 2 and a different pick: 4; back to 1: 5
    const { placed, edges, rows } = layoutTree([
      { id: 1, parent: null }, { id: 2, parent: 1 }, { id: 3, parent: 2 }, { id: 4, parent: 2 }, { id: 5, parent: 1 },
    ])
    const at = Object.fromEntries(placed.map((p) => [p.id, p]))
    expect(rows).toBe(3)
    expect([at[3].row, at[4].row]).not.toEqual([at[3].row, at[3].row])
    expect(at[4].col).toBe(2)
    expect(at[5].col).toBe(1)
    expect(edges).toHaveLength(4)
    expect(new Set(placed.map((p) => `${p.col},${p.row}`)).size).toBe(5)
  })

  it('treats a node whose parent was dropped as a root', () => {
    const { placed } = layoutTree([{ id: 7, parent: 3 }, { id: 8, parent: 7 }])
    expect(placed.find((p) => p.id === 7)!.col).toBe(0)
  })
})
