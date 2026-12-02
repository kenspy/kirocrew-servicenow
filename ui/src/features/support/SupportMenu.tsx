import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useNavigate } from '@kirocrew/app-sdk'
import { useSndApi } from '../../shared/ui'

type UpdateInfo = {
  current: string
  latest: string | null
  update_available: boolean
  release_url: string | null
}

// Shows only when a newer GitHub release exists. Clicking opens the app's
// detail page in Apps, where the user presses Update: an app cannot update
// itself, the gateway requires the owner's own click.
export function UpdateButton({ info }: { info: UpdateInfo | null }) {
  const navigate = useNavigate() as (path: string) => void
  if (!info?.update_available || !info.latest) return null
  const label = `Update available: v${info.latest} (installed v${info.current})`
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => navigate('/apps/detail/servicenow')}
      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/20"
      style={{ borderColor: 'var(--primary, #3b82f6)', color: 'var(--primary, #3b82f6)' }}
    >
      <Glyph char="⬆" className="text-sm" />
      Update
    </button>
  )
}

// NOTE: the dashboard's vendored lucide-react shim only NAMED-exports a fixed
// allowlist (X is in it; HelpCircle/BookOpen/Github/Info are NOT). Importing an
// icon outside the allowlist throws "does not provide an export named ..." at
// runtime even though the build succeeds. Use dependency-free glyphs for those.
const Glyph = ({ char, className }: { char: string; className?: string }) => (
  <span
    aria-hidden
    className={className}
    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}
  >
    {char}
  </span>
)

// App metadata surfaced in the About panel. Keep in sync with app.json.
const APP = {
  name: 'ServiceNow',
  version: '0.2.2',
  description: 'Develop ServiceNow integrations end to end across an API lane and a browser lane.',
  docsUrl: 'https://github.com/kenspy/kirocrew-servicenow#readme',
  githubUrl: 'https://github.com/kenspy/kirocrew-servicenow',
  author: 'Markenson G',
  authorUrl: 'https://www.linkedin.com/in/markensongilles',
  disclaimerVendor: 'ServiceNow',
}

type MenuItem = {
  key: string
  label: string
  glyph: string
  onClick: () => void
}

export function SupportMenu() {
  const [open, setOpen] = useState(false)
  const [about, setAbout] = useState(false)
  const [changelog, setChangelog] = useState(false)
  const [docs, setDocs] = useState(false)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const { get } = useSndApi()

  useEffect(() => {
    let alive = true
    get('/update-check')
      .then((r: UpdateInfo) => alive && setUpdate(r))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [get])

  // The installed version comes from app.json via the backend; APP.version is
  // only a fallback before the check answers.
  const app = { ...APP, version: update?.current || APP.version }

  // Close the popover on outside-click or Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const openUrl = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer')
    setOpen(false)
  }
  void openUrl // retained for future external links

  const items: MenuItem[] = [
    { key: 'docs', label: 'Docs', glyph: '📖', onClick: () => { setDocs(true); setOpen(false) } },
    { key: 'about', label: 'About', glyph: 'ℹ️', onClick: () => { setAbout(true); setOpen(false) } },
  ]

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      <UpdateButton info={update} />
      <button
        type="button"
        aria-label="Support"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center justify-center rounded-md border border-border p-1.5 text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
      >
        <Glyph char="❔" className="h-4 w-4 text-base" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1 min-w-[9rem] overflow-hidden rounded-md border border-border bg-popover py-1 text-popover-foreground shadow-lg"
          style={{ background: 'var(--popover, var(--card, #1a1a1a))' }}
        >
          {items.map((it) => {
            return (
              <button
                key={it.key}
                role="menuitem"
                type="button"
                onClick={it.onClick}
                className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-muted/30"
              >
                <Glyph char={it.glyph} className="h-4 w-5 shrink-0 text-base" />
                {it.label}
              </button>
            )
          })}
        </div>
      )}

      {about && (
        <AboutModal
          app={app}
          onClose={() => setAbout(false)}
          onOpenChangelog={() => { setAbout(false); setChangelog(true) }}
        />
      )}
      {changelog && <ChangelogModal onClose={() => setChangelog(false)} currentVersion={app.version} />}
      {docs && <DocsModal onClose={() => setDocs(false)} />}
    </div>
  )
}

function AboutModal({
  app,
  onClose,
  onOpenChangelog,
}: {
  app: typeof APP
  onClose: () => void
  onOpenChangelog: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-sm rounded-lg border border-border p-5 shadow-xl"
        style={{ background: 'var(--card, #1a1a1a)', color: 'var(--foreground, #e5e5e5)' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between">
          <div className="flex items-center gap-2">
            <Glyph char="ℹ️" className="h-5 w-5" />
            <h2 className="text-base font-semibold">About</h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded p-1 text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-sm text-muted">{app.description}</p>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Version</dt>
            <dd>
              <button
                type="button"
                onClick={onOpenChangelog}
                title="View changelog"
                className="font-mono text-blue-400 hover:underline"
              >
                {app.version}
              </button>
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Author</dt>
            <dd>
              <a
                href={app.authorUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:underline"
              >
                {app.author}
              </a>
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Repository</dt>
            <dd>
              <a
                href={app.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:underline"
              >
                GitHub
              </a>
            </dd>
          </div>
        </dl>
        <p className="mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted">
          This is an unofficial, independent app. The developer is not affiliated
          with, endorsed by, or sponsored by {app.disclaimerVendor}. All product
          names and trademarks are the property of their respective owners.
        </p>
      </div>
    </div>
  )
}

// ── Changelog ────────────────────────────────────────────────────────────────

type Release = {
  version: string
  date: string
  // Section heading ("Added", "Fixed", ...) -> bullet lines.
  sections: { heading: string; items: string[] }[]
}

// Parse a Keep-a-Changelog markdown body into structured releases.
// Expects: "## [x.y.z] - DATE" release headers, "### Heading" section headers,
// and "- item" bullets. Reference-link lines ("[x.y.z]: url") are ignored.
function parseChangelog(md: string): Release[] {
  const releases: Release[] = []
  let cur: Release | null = null
  let sec: { heading: string; items: string[] } | null = null
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd()
    const rel = line.match(/^##\s+\[([^\]]+)\]\s*-\s*(.+)$/)
    if (rel) {
      cur = { version: rel[1], date: rel[2].trim(), sections: [] }
      releases.push(cur)
      sec = null
      continue
    }
    const sm = line.match(/^###\s+(.+)$/)
    if (sm && cur) {
      sec = { heading: sm[1].trim(), items: [] }
      cur.sections.push(sec)
      continue
    }
    const bullet = line.match(/^[-*]\s+(.+)$/)
    if (bullet && cur) {
      if (!sec) {
        sec = { heading: '', items: [] }
        cur.sections.push(sec)
      }
      sec.items.push(stripMd(bullet[1]))
    }
  }
  return releases
}

// Minimal inline-markdown strip: **bold** and `code` -> plain text, drop link URLs.
function stripMd(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\[(.+?)\]\((.+?)\)/g, '$1')
}

function ChangelogModal({
  onClose,
  currentVersion,
}: {
  onClose: () => void
  currentVersion: string
}) {
  const { get } = useSndApi()
  const [releases, setReleases] = useState<Release[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    get('/changelog')
      .then((r: { markdown?: string }) => {
        if (!alive) return
        setReleases(parseChangelog(r?.markdown || ''))
      })
      .catch(() => alive && setError('Could not load the changelog.'))
    return () => {
      alive = false
    }
  }, [get])

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onMouseDown={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg border border-border shadow-xl"
        style={{ background: 'var(--card, #1a1a1a)', color: 'var(--foreground, #e5e5e5)' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-border p-5 pb-3">
          <div className="flex items-center gap-2">
            <Glyph char="📝" className="h-5 w-5" />
            <h2 className="text-base font-semibold">Changelog</h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded p-1 text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 pt-4">
          {error && <p className="text-sm text-red-400">{error}</p>}
          {!error && releases === null && (
            <p className="text-sm text-muted">Loading…</p>
          )}
          {!error && releases !== null && releases.length === 0 && (
            <p className="text-sm text-muted">No changelog entries found.</p>
          )}
          {releases?.map((r) => (
            <section key={r.version} className="mb-5 last:mb-0">
              <div className="mb-2 flex items-baseline gap-2">
                <h3 className="font-mono text-sm font-semibold">{r.version}</h3>
                {r.version === currentVersion && (
                  <span className="rounded bg-green-500/15 px-1.5 py-0.5 text-[10px] font-medium text-green-500">
                    current
                  </span>
                )}
                <span className="text-xs text-muted">{r.date}</span>
              </div>
              {r.sections.map((s, i) => (
                <div key={i} className="mb-2 last:mb-0">
                  {s.heading && (
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {s.heading}
                    </div>
                  )}
                  <ul className="ml-4 list-disc space-y-0.5 text-sm">
                    {s.items.map((it, j) => (
                      <li key={j}>{it}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Docs (how-tos) ─────────────────────────────────────────────────────────

type DocEntry = { slug: string; title: string; group?: string; order?: number }

// Minimal markdown renderer for how-to docs. Covers the common subset:
// headings (#..###), paragraphs, unordered + ordered lists, fenced code
// blocks, inline `code`, **bold**, and [links](url). Intentionally not a full
// CommonMark parser — keep the docs to this subset.
type Block =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'code'; text: string }

function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block
    if (/^```/.test(line.trim())) {
      const buf: string[] = []
      i++
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        buf.push(lines[i])
        i++
      }
      i++ // consume closing fence
      blocks.push({ kind: 'code', text: buf.join('\n') })
      continue
    }

    // Heading
    const h = line.match(/^(#{1,3})\s+(.+)$/)
    if (h) {
      blocks.push({ kind: 'h', level: h[1].length, text: h[2].trim() })
      i++
      continue
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''))
        i++
      }
      blocks.push({ kind: 'ul', items })
      continue
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''))
        i++
      }
      blocks.push({ kind: 'ol', items })
      continue
    }

    // Blank line
    if (line.trim() === '') {
      i++
      continue
    }

    // Paragraph (gather consecutive non-blank, non-special lines)
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^```/.test(lines[i].trim())
    ) {
      para.push(lines[i])
      i++
    }
    blocks.push({ kind: 'p', text: para.join(' ') })
  }
  return blocks
}

// Render inline markdown (**bold**, `code`, [link](url)) to React nodes.
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  // Tokenize on the three inline forms.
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
      if (lm) {
        nodes.push(
          <a
            key={k}
            href={lm[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-400 hover:underline"
          >
            {lm[1]}
          </a>,
        )
      } else {
        nodes.push(tok)
      }
    }
    last = m.index + tok.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

function Markdown({ md }: { md: string }) {
  const blocks = parseMarkdown(md)
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((b, i) => {
        if (b.kind === 'h') {
          const cls =
            b.level === 1
              ? 'text-lg font-semibold'
              : b.level === 2
                ? 'mt-4 text-base font-semibold'
                : 'mt-3 text-sm font-semibold'
          return (
            <div key={i} className={cls}>
              {renderInline(b.text, `h${i}`)}
            </div>
          )
        }
        if (b.kind === 'p') {
          return <p key={i}>{renderInline(b.text, `p${i}`)}</p>
        }
        if (b.kind === 'ul') {
          return (
            <ul key={i} className="ml-5 list-disc space-y-1">
              {b.items.map((it, j) => (
                <li key={j}>{renderInline(it, `ul${i}-${j}`)}</li>
              ))}
            </ul>
          )
        }
        if (b.kind === 'ol') {
          return (
            <ol key={i} className="ml-5 list-decimal space-y-1">
              {b.items.map((it, j) => (
                <li key={j}>{renderInline(it, `ol${i}-${j}`)}</li>
              ))}
            </ol>
          )
        }
        return (
          <pre
            key={i}
            className="overflow-x-auto rounded-md border border-border bg-muted/20 p-3 font-mono text-xs"
          >
            {b.text}
          </pre>
        )
      })}
    </div>
  )
}

function DocsModal({ onClose }: { onClose: () => void }) {
  const { get } = useSndApi()
  const [list, setList] = useState<DocEntry[] | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [body, setBody] = useState<string | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [bodyError, setBodyError] = useState<string | null>(null)
  // Which accordion groups are expanded (by group label).
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Load the doc list; expand the first group and auto-select its first doc.
  // The backend already returns entries sorted by group order, then per-doc
  // order, then title — so insertion order here is the intended sequence.
  useEffect(() => {
    let alive = true
    get('/docs')
      .then((r: { docs?: DocEntry[] }) => {
        if (!alive) return
        const docs = r?.docs || []
        setList(docs)
        if (docs.length) {
          setActive(docs[0].slug)
          const firstGroup = docs[0].group || ''
          setOpenGroups({ [firstGroup]: true })
        }
      })
      .catch(() => alive && setListError('Could not load the docs list.'))
    return () => {
      alive = false
    }
  }, [get])

  // Load the active doc's body whenever the selection changes.
  useEffect(() => {
    if (!active) return
    let alive = true
    setBody(null)
    setBodyError(null)
    get(`/docs/${active}`)
      .then((r: { markdown?: string }) => {
        if (!alive) return
        setBody(r?.markdown || '')
      })
      .catch(() => alive && setBodyError('Could not load this doc.'))
    return () => {
      alive = false
    }
  }, [active, get])

  // Group the flat list into [groupLabel, docs[]] preserving the backend's
  // already-sorted order (first-seen group order; items in listed order).
  const groups: { label: string; docs: DocEntry[] }[] = []
  if (list) {
    const index: Record<string, DocEntry[]> = {}
    for (const d of list) {
      const g = d.group || ''
      if (!index[g]) {
        index[g] = []
        groups.push({ label: g, docs: index[g] })
      }
      index[g].push(d)
    }
  }
  const toggleGroup = (label: string) =>
    setOpenGroups((o) => ({ ...o, [label]: !o[label] }))

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onMouseDown={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-3xl flex-col rounded-lg border border-border shadow-xl"
        style={{ background: 'var(--card, #1a1a1a)', color: 'var(--foreground, #e5e5e5)' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-border p-5 pb-3">
          <div className="flex items-center gap-2">
            <Glyph char="📖" className="h-5 w-5" />
            <h2 className="text-base font-semibold">Docs</h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded p-1 text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Left nav — grouped accordion */}
          <nav className="w-56 shrink-0 overflow-y-auto border-r border-border p-2 snd-scroll">
            {listError && <p className="px-2 py-1 text-xs text-red-400">{listError}</p>}
            {!listError && list === null && (
              <p className="px-2 py-1 text-xs text-muted">Loading…</p>
            )}
            {!listError && list !== null && list.length === 0 && (
              <p className="px-2 py-1 text-xs text-muted">No docs yet.</p>
            )}
            {groups.map((grp) => {
              // A group with no label (ungrouped docs) renders its items flat,
              // without an accordion header.
              if (!grp.label) {
                return grp.docs.map((d) => (
                  <DocNavItem
                    key={d.slug}
                    doc={d}
                    active={d.slug === active}
                    onSelect={() => setActive(d.slug)}
                  />
                ))
              }
              const expanded = !!openGroups[grp.label]
              return (
                <div key={grp.label} className="mb-1">
                  <button
                    type="button"
                    onClick={() => toggleGroup(grp.label)}
                    aria-expanded={expanded}
                    className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
                  >
                    <span
                      className="inline-block transition-transform"
                      style={{ transform: expanded ? 'rotate(90deg)' : 'none' }}
                      aria-hidden
                    >
                      ▸
                    </span>
                    <span className="truncate">{grp.label}</span>
                  </button>
                  {expanded && (
                    <div className="mt-0.5 ml-2 border-l border-border pl-1">
                      {grp.docs.map((d) => (
                        <DocNavItem
                          key={d.slug}
                          doc={d}
                          active={d.slug === active}
                          onSelect={() => setActive(d.slug)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </nav>

          {/* Content */}
          <div className="min-w-0 flex-1 overflow-y-auto p-5 snd-scroll">
            {bodyError && <p className="text-sm text-red-400">{bodyError}</p>}
            {!bodyError && active && body === null && (
              <p className="text-sm text-muted">Loading…</p>
            )}
            {!bodyError && body !== null && <Markdown md={body} />}
            {!bodyError && !active && list !== null && list.length === 0 && (
              <p className="text-sm text-muted">
                No how-to docs are available yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// A single doc entry in the left-nav (shared by grouped + ungrouped render).
function DocNavItem({
  doc,
  active,
  onSelect,
}: {
  doc: DocEntry
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={
        'mb-0.5 block w-full truncate rounded px-2 py-1.5 text-left text-sm transition-colors ' +
        (active
          ? 'bg-muted/40 font-medium text-foreground'
          : 'text-muted hover:bg-muted/20 hover:text-foreground')
      }
      title={doc.title}
    >
      {doc.title}
    </button>
  )
}
