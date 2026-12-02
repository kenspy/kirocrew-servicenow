import type { ReactNode } from 'react'

// Small markdown renderer for the in-app how-to docs. Supports the subset the
// docs use: headings (# to ####), paragraphs, ordered and unordered lists
// (wrapped continuation lines, paragraphs inside an item, one level of nested
// list), tables, fenced code blocks, inline `code`, **bold** and [links](url).
// Not a full CommonMark parser: keep the docs to this subset.

export type ListItem = { paras: string[]; sub?: { ordered: boolean; items: string[] } }

export type Block =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'code'; text: string }

const ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/
const HEADING = /^(#{1,4})\s+(.+)$/
const FENCE = /^```/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

const indentOf = (line: string) => line.length - line.trimStart().length
const isBlank = (line: string | undefined) => line === undefined || line.trim() === ''
const isTableStart = (lines: string[], i: number) =>
  lines[i].trim().startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])

function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  return s.split('|').map((c) => c.trim())
}

function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i]
  return (
    HEADING.test(line) ||
    FENCE.test(line.trim()) ||
    (ITEM.test(line) && indentOf(line) < 2) ||
    isTableStart(lines, i)
  )
}

export function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (isBlank(line)) {
      i++
      continue
    }

    if (FENCE.test(line.trim())) {
      const buf: string[] = []
      i++
      while (i < lines.length && !FENCE.test(lines[i].trim())) buf.push(lines[i++])
      i++ // closing fence
      blocks.push({ kind: 'code', text: buf.join('\n') })
      continue
    }

    const h = line.match(HEADING)
    if (h) {
      blocks.push({ kind: 'h', level: h[1].length, text: h[2].trim() })
      i++
      continue
    }

    if (isTableStart(lines, i)) {
      const head = splitRow(lines[i])
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(splitRow(lines[i++]))
      blocks.push({ kind: 'table', head, rows })
      continue
    }

    const first = line.match(ITEM)
    if (first && indentOf(line) < 2) {
      const ordered = first[2] !== '-' && first[2] !== '*'
      const start = ordered ? parseInt(first[2], 10) || 1 : 1
      const items: ListItem[] = []
      let subIndent = -1
      let gap = false // a blank line was seen since the last text

      while (i < lines.length) {
        const cur = lines[i]
        if (isBlank(cur)) {
          // Keep going only if the list continues after the blank line.
          let j = i + 1
          while (j < lines.length && isBlank(lines[j])) j++
          const next = lines[j]
          if (next === undefined) break
          const m = next.match(ITEM)
          const sameTop = m && indentOf(next) < 2 && (m[2] === '-' || m[2] === '*') !== ordered
          if (!sameTop && indentOf(next) < 2) break
          gap = true
          i = j
          continue
        }
        const m = cur.match(ITEM)
        const ind = indentOf(cur)
        if (m && ind < 2) {
          const curOrdered = m[2] !== '-' && m[2] !== '*'
          if (curOrdered !== ordered) break
          items.push({ paras: [m[3]] })
          subIndent = -1
          gap = false
          i++
          continue
        }
        const item = items[items.length - 1]
        if (!item || ind < 2) break
        if (m) {
          // Nested list item, one level deep.
          const subOrdered = m[2] !== '-' && m[2] !== '*'
          if (!item.sub) item.sub = { ordered: subOrdered, items: [] }
          item.sub.items.push(m[3])
          subIndent = ind
          gap = false
          i++
          continue
        }
        const text = cur.trim()
        if (item.sub && subIndent >= 0 && ind >= subIndent + 2 && !gap) {
          // Wrapped line of the last nested item.
          const s = item.sub.items
          s[s.length - 1] += ' ' + text
        } else if (gap || subIndent >= 0) {
          // A new paragraph inside the item (after a blank line or right after its sub-list).
          item.paras.push(text)
          subIndent = -1
        } else {
          // Wrapped continuation of the item's current paragraph.
          item.paras[item.paras.length - 1] += ' ' + text
        }
        gap = false
        i++
      }
      blocks.push({ kind: 'list', ordered, start, items })
      continue
    }

    // Paragraph: gather lines until a blank line or another block starts.
    const para: string[] = []
    while (i < lines.length && !isBlank(lines[i]) && (para.length === 0 || !startsBlock(lines, i))) {
      para.push(lines[i].trim())
      i++
    }
    blocks.push({ kind: 'p', text: para.join(' ') })
  }
  return blocks
}

// Render inline markdown (**bold**, `code`, [link](url)) to React nodes.
export function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const re = /(\*\*(?:.+?)\*\*|`(?:.+?)`|\[(?:.+?)\]\((?:.+?)\))/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index))
    const tok = m[0]
    const k = `${keyPrefix}-${n++}`
    if (tok.startsWith('**')) {
      nodes.push(<strong key={k}>{tok.slice(2, -2)}</strong>)
    } else if (tok.startsWith('`')) {
      nodes.push(
        <code key={k} className="rounded bg-muted/30 px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      )
    } else {
      const lm = tok.match(/^\[(.+?)\]\((.+?)\)$/)
      nodes.push(
        lm ? (
          <a key={k} href={lm[2]} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">
            {lm[1]}
          </a>
        ) : (
          tok
        ),
      )
    }
    last = m.index + tok.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

const HEADING_CLASS = ['', 'text-lg font-semibold', 'mt-4 text-base font-semibold', 'mt-3 text-sm font-semibold', 'mt-3 text-sm font-semibold text-muted-foreground']

export function Markdown({ md }: { md: string }) {
  const blocks = parseMarkdown(md)
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((b, i) => {
        if (b.kind === 'h') {
          return (
            <div key={i} className={HEADING_CLASS[b.level]}>
              {renderInline(b.text, `h${i}`)}
            </div>
          )
        }
        if (b.kind === 'p') return <p key={i}>{renderInline(b.text, `p${i}`)}</p>
        if (b.kind === 'list') {
          const ListTag = b.ordered ? 'ol' : 'ul'
          return (
            <ListTag
              key={i}
              start={b.ordered ? b.start : undefined}
              className={`ml-5 space-y-1.5 ${b.ordered ? 'list-decimal' : 'list-disc'}`}
            >
              {b.items.map((it, j) => (
                <li key={j} className="pl-1">
                  {it.paras.map((para, k) => (
                    <div key={k} className={k > 0 ? 'mt-1.5' : undefined}>
                      {renderInline(para, `l${i}-${j}-${k}`)}
                    </div>
                  ))}
                  {it.sub && (() => {
                    const SubTag = it.sub.ordered ? 'ol' : 'ul'
                    return (
                      <SubTag
                        className="ml-5 mt-1 space-y-1"
                        style={{ listStyleType: it.sub.ordered ? 'decimal' : 'circle' }}
                      >
                        {it.sub.items.map((s, k) => (
                          <li key={k} className="pl-1">{renderInline(s, `s${i}-${j}-${k}`)}</li>
                        ))}
                      </SubTag>
                    )
                  })()}
                </li>
              ))}
            </ListTag>
          )
        }
        if (b.kind === 'table') {
          return (
            <div key={i} className="overflow-x-auto rounded-md border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-muted/20">
                    {b.head.map((c, k) => (
                      <th key={k} className="border-b border-border px-3 py-2 font-semibold align-top">
                        {renderInline(c, `th${i}-${k}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, k) => (
                    <tr key={k} className="border-b border-border last:border-b-0">
                      {r.map((c, x) => (
                        <td key={x} className="px-3 py-2 align-top">
                          {renderInline(c, `td${i}-${k}-${x}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        return (
          <pre key={i} className="overflow-x-auto rounded-md border border-border bg-muted/20 p-3 font-mono text-xs">
            {b.text}
          </pre>
        )
      })}
    </div>
  )
}
