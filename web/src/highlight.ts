/** What this needs of the tree react-markdown makes of a text. */
type Node = {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: Node[]
}

/** What starts a sentence of its own: none goes from one to the next. */
const BLOCKS = new Set(
  'p li ul ol h1 h2 h3 h4 h5 h6 blockquote pre hr table thead tbody tr td th'.split(' '),
)

/**
 * A rehype plugin that wraps some sentences in <mark>, wherever they are.
 *
 * @param quotes - As the API quotes them: without the marks of Markdown, and with
 *   an ellipsis where a long one was cut. One that is not found is left out.
 */
export function highlight(quotes: string[]) {
  const wanted = quotes.map(asFound).filter(Boolean)
  return () => (tree: Node) => {
    if (wanted.length === 0) return
    const marked = new Map<Node, boolean[]>()
    for (const texts of runsOf(tree)) markIn(texts, wanted, marked)
    wrap(tree, marked)
  }
}

/** A quote with only what the text on screen has. */
const asFound = (quote: string) =>
  plain(quote.replace(/^… | …$/g, '').replace(/^\d+[.)]\s+/, '')).trim()

const isDropped = (char: string) => /[*_\\]/.test(char)
const plain = (text: string) => text.replace(/[*_\\]/g, '').replace(/\s+/g, ' ')

/** The texts of each block, in order: a sentence can have several, some in bold. */
function runsOf(tree: Node): Node[][] {
  const runs: Node[][] = [[]]
  const visit = (node: Node) => {
    if (node.type === 'text') runs.at(-1)?.push(node)
    const block = BLOCKS.has(node.tagName ?? '')
    if (block) runs.push([])
    node.children?.forEach(visit)
    if (block) runs.push([])
  }
  visit(tree)
  return runs
}

/** Note which letters of these texts, read as one, are in what is wanted. */
function markIn(texts: Node[], wanted: string[], marked: Map<Node, boolean[]>) {
  let whole = ''
  // Where each letter of the whole comes from.
  const from: [node: Node, index: number][] = []
  for (const node of texts) {
    for (const [index, char] of (node.value ?? '').split('').entries()) {
      if (isDropped(char) || (/\s/.test(char) && whole.endsWith(' '))) continue
      whole += /\s/.test(char) ? ' ' : char
      from.push([node, index])
    }
  }
  for (const quote of wanted) {
    for (let at = whole.indexOf(quote); at !== -1; at = whole.indexOf(quote, at + quote.length)) {
      const inside = from.slice(at, at + quote.length)
      for (const [position, [node, index]] of inside.entries()) {
        const letters = marked.get(node) ?? []
        marked.set(node, letters)
        // What was dropped since the letter before is inside too.
        const before = inside[position - 1]
        const start = before?.[0] === node ? before[1] + 1 : index
        for (let i = start; i <= index; i++) letters[i] = true
      }
    }
  }
}

/** Split each text where what is marked starts and ends. */
function wrap(node: Node, marked: Map<Node, boolean[]>) {
  node.children = node.children?.flatMap((child) => {
    const letters = marked.get(child)
    if (!letters) {
      wrap(child, marked)
      return [child]
    }
    const text = child.value ?? ''
    const pieces: Node[] = []
    for (let start = 0, end = 0; start < text.length; start = end) {
      const inside = letters[start] ?? false
      while (end < text.length && (letters[end] ?? false) === inside) end++
      const piece = { type: 'text', value: text.slice(start, end) }
      pieces.push(
        inside ? { type: 'element', tagName: 'mark', properties: {}, children: [piece] } : piece,
      )
    }
    return pieces
  })
}
