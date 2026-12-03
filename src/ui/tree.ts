/** Layout of the undo tree: one column per round, a new row for every branch. */
export type TreeNode = { id: number; parent: number | null }
export type Placed = { id: number; col: number; row: number }

export function layoutTree(nodes: TreeNode[]): { placed: Placed[]; edges: [Placed, Placed][]; rows: number; cols: number } {
  const ids = new Set(nodes.map((n) => n.id))
  const kids = new Map<number, number[]>()
  const roots: number[] = []
  for (const n of nodes) {
    if (n.parent == null || !ids.has(n.parent)) roots.push(n.id)
    else kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id])
  }
  const at = new Map<number, Placed>()
  let nextRow = 0
  // iterative depth-first walk: the first child continues the row, later children open new rows
  const stack: { id: number; col: number; row: number }[] = []
  for (const r of roots) stack.push({ id: r, col: 0, row: nextRow++ })
  stack.reverse()
  while (stack.length) {
    const { id, col, row } = stack.pop()!
    at.set(id, { id, col, row })
    const ch = kids.get(id) ?? []
    const next: { id: number; col: number; row: number }[] = []
    ch.forEach((c, i) => next.push({ id: c, col: col + 1, row: i === 0 ? row : nextRow++ }))
    for (let i = next.length - 1; i >= 0; i--) stack.push(next[i])
  }
  const placed = nodes.map((n) => at.get(n.id)!).filter(Boolean)
  const edges: [Placed, Placed][] = []
  for (const n of nodes) if (n.parent != null && at.has(n.parent)) edges.push([at.get(n.parent)!, at.get(n.id)!])
  return {
    placed,
    edges,
    rows: Math.max(1, ...placed.map((p) => p.row + 1)),
    cols: Math.max(1, ...placed.map((p) => p.col + 1)),
  }
}
