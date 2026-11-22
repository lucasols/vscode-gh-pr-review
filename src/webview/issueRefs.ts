// only types are imported, so that the schema library stays out of the page
import type { OverviewIssueRef } from '../shared/overviewProtocol'

/**
 * Shows the links to issues and pull requests (`#123`) like GitHub does: with
 * the icon of their state and their title. GitHub renders only the number in
 * the HTML, so the extension loads the rest.
 */

type Info = NonNullable<OverviewIssueRef['info']>
type IconName =
  'pr' | 'prDraft' | 'prMerged' | 'prClosed' | 'issue' | 'issueClosed' | 'skip'

// the octicons of GitHub, 16px
const ICON_PATHS: Record<IconName, string[]> = {
  pr: [
    'M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z',
  ],
  prDraft: [
    'M3.25 1A2.25 2.25 0 0 1 4 5.372v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.251 2.251 0 0 1 3.25 1Zm9.5 14a2.25 2.25 0 1 1 0-4.5 2.25 2.25 0 0 1 0 4.5ZM2.5 3.25a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0ZM3.25 12a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm9.5 0a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5ZM14 7.5a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0Zm0-4.25a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0Z',
  ],
  prMerged: [
    'M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z',
  ],
  prClosed: [
    'M3.25 1A2.25 2.25 0 0 1 4 5.372v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.251 2.251 0 0 1 3.25 1Zm9.5 5.5a.75.75 0 0 1 .75.75v3.378a2.251 2.251 0 1 1-1.5 0V7.25a.75.75 0 0 1 .75-.75Zm-2.03-5.273a.75.75 0 0 1 1.06 0l.97.97.97-.97a.748.748 0 0 1 1.265.332.75.75 0 0 1-.205.729l-.97.97.97.97a.751.751 0 0 1-.018 1.042.751.751 0 0 1-1.042.018l-.97-.97-.97.97a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l.97-.97-.97-.97a.75.75 0 0 1 0-1.06ZM2.5 3.25a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0ZM3.25 12a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm9.5 0a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z',
  ],
  issue: [
    'M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
    'M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z',
  ],
  issueClosed: [
    'M11.28 6.78a.75.75 0 0 0-1.06-1.06L7.25 8.69 5.78 7.22a.75.75 0 0 0-1.06 1.06l2 2a.75.75 0 0 0 1.06 0l3.5-3.5Z',
    'M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0Zm-1.5 0a6.5 6.5 0 1 0-13 0 6.5 6.5 0 0 0 13 0Z',
  ],
  skip: [
    'M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm9.78-2.22-5.5 5.5a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l5.5-5.5a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042Z',
  ],
}

const STATE_TEXT: Record<Info['state'], string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
  completed: 'Closed as completed',
  notPlanned: 'Closed as not planned',
}

function iconName(info: Info): IconName {
  if (info.kind === 'pullRequest') {
    switch (info.state) {
      case 'draft':
        return 'prDraft'
      case 'merged':
        return 'prMerged'
      case 'open':
        return 'pr'
      default:
        return 'prClosed'
    }
  }
  switch (info.state) {
    case 'open':
      return 'issue'
    case 'notPlanned':
      return 'skip'
    default:
      return 'issueClosed'
  }
}

const SVG = 'http://www.w3.org/2000/svg'

function icon(info: Info): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', `issue-ref-icon ${info.state}`)
  for (const d of ICON_PATHS[iconName(info)]) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', d)
    svg.append(path)
  }
  return svg
}

const ISSUE_URL =
  /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:pull|issues)\/(\d+)\/?$/
/** What GitHub writes for a reference: `#1`, `owner/name#1` or the URL */
const SHORT_LABEL = /^(?:[\w.-]+\/[\w.-]+)?#\d+$/

/** What the page knows of each reference. Null when it cannot be seen */
const known = new Map<string, Info | null>()
/** The references that were asked for since the last `invalidateIssueRefs` */
const requested = new Set<string>()
const queued = new Set<string>()
let flushQueued = false

let request: (keys: string[]) => void = () => undefined

export function onIssueRefsRequest(handler: (keys: string[]) => void): void {
  request = handler
}

function decorate(link: HTMLAnchorElement, info: Info | null | undefined): void {
  const label = link.dataset.refLabel
  if (!info || label === undefined) return
  const kind = info.kind === 'pullRequest' ? 'pull request' : 'issue'
  link.classList.add('issue-ref')
  link.title = `${STATE_TEXT[info.state]} ${kind}${info.author ? ` by ${info.author}` : ''}`
  link.replaceChildren(icon(info), `${info.title} ${label}`)
}

/** Shows the references of rendered markdown, and asks for the ones the page lacks */
export function linkIssueRefs(root: HTMLElement): void {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a.issue-link')) {
    const match = ISSUE_URL.exec(link.href)
    const text = link.textContent.trim()
    if (!match || !(SHORT_LABEL.test(text) || text === link.href)) continue
    const [, owner, name, number] = match
    const key = `${owner}/${name}#${number}`
    link.dataset.refKey = key
    link.dataset.refLabel = text === link.href ? `#${number}` : text
    decorate(link, known.get(key))
    if (requested.has(key)) continue
    requested.add(key)
    queued.add(key)
  }

  // markdown is rendered in pieces, so the keys of one render go together
  if (queued.size === 0 || flushQueued) return
  flushQueued = true
  queueMicrotask(() => {
    flushQueued = false
    const keys = [...queued]
    queued.clear()
    request(keys)
  })
}

/** The references are asked for again, as the page may be showing an old state */
export function invalidateIssueRefs(): void {
  requested.clear()
}

export function receiveIssueRefs(refs: OverviewIssueRef[]): void {
  const keys = new Set<string>()
  for (const ref of refs) {
    known.set(ref.key, ref.info ?? null)
    keys.add(ref.key)
  }
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-ref-key]')) {
    const key = link.dataset.refKey
    if (key !== undefined && keys.has(key)) decorate(link, known.get(key))
  }
}
