import { renderDiagrams } from './diagrams'
import { linkIssueRefs } from './issueRefs'

/** What the pages of the extension build their DOM with */

export type Child = Node | string | undefined | false
export type Attrs = Record<string, string | boolean | undefined | ((event: Event) => void)>

export function h(tag: string, attrs: Attrs = {}, ...children: Child[]): HTMLElement {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue
    if (typeof value === 'function') {
      element.addEventListener(name.replace(/^on/, ''), value)
    } else if (value === true) {
      element.setAttribute(name, '')
    } else {
      element.setAttribute(name, value)
    }
  }
  for (const child of children) {
    if (child === undefined || child === false) continue
    element.append(child)
  }
  return element
}

/** GitHub renders and sanitizes this HTML, and the page does not allow scripts */
export function markdown(html: string): HTMLElement {
  const element = h('div', { class: 'markdown' })
  element.innerHTML = html
  renderDiagrams(element)
  linkIssueRefs(element)
  return element
}

export function timeAgo(iso: string): HTMLElement {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return h('span')
  const seconds = Math.max(0, (Date.now() - time) / 1000)
  const units: [number, string][] = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [30, 'day'],
    [12, 'month'],
    [Number.POSITIVE_INFINITY, 'year'],
  ]
  let value = seconds
  let text = 'just now'
  for (const [size, unit] of units) {
    if (value < size) {
      const rounded = Math.floor(value)
      if (unit !== 'second') text = `${rounded} ${unit}${rounded === 1 ? '' : 's'} ago`
      break
    }
    value /= size
  }
  return h('span', { class: 'muted', title: new Date(time).toLocaleString() }, text)
}

export function avatar(actor: { login: string; avatarUrl?: string } | undefined): Child {
  if (!actor?.avatarUrl) return undefined
  return h('img', { class: 'avatar', src: actor.avatarUrl, alt: '' })
}

export function authorName(actor: { login: string } | undefined): HTMLElement {
  return h('strong', {}, actor?.login ?? 'ghost')
}

export function isNode(child: Child): child is Node {
  return child instanceof Node
}
