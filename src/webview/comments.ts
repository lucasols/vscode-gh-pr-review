// only types are imported, so that the schema library stays out of the page
import type {
  CommentsComment,
  CommentsFromWebviewMessage,
  CommentsState,
  CommentsThread,
  CommentsToWebviewMessage,
} from '../shared/commentsProtocol'
import { onDiagramThemeChange } from './diagrams'
import { authorName, avatar, h, markdown, timeAgo, type Child } from './dom'
import { invalidateIssueRefs, onIssueRefsRequest, receiveIssueRefs } from './issueRefs'

const MESSAGE_TYPES = new Set([
  'state',
  'loading',
  'none',
  'busy',
  'replied',
  'edited',
  'issueRefs',
])

/**
 * The messages come from the extension, which builds them with the types of
 * the protocol, so checking the kind of message is enough here.
 */
function isToWebviewMessage(data: unknown): data is CommentsToWebviewMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    typeof data.type === 'string' &&
    MESSAGE_TYPES.has(data.type)
  )
}

declare function acquireVsCodeApi(): { postMessage: (message: unknown) => void }

const vscode = acquireVsCodeApi()

function send(message: CommentsFromWebviewMessage): void {
  vscode.postMessage(message)
}

const hasPending = (thread: CommentsThread) =>
  thread.comments.some((comment) => comment.isPending)

/** A pending comment that the viewer did not decide to keep or discard yet */
const hasUnkept = (thread: CommentsThread) =>
  thread.comments.some((comment) => comment.isPending && !comment.isKept)

const FILTERS = [
  { key: 'all', label: 'All', matches: () => true },
  {
    key: 'unresolved',
    label: 'Unresolved',
    matches: (thread: CommentsThread) => !thread.isResolved,
  },
  { key: 'pending', label: 'Pending', matches: hasPending },
  { key: 'toConfirm', label: 'To confirm', matches: hasUnkept },
  {
    key: 'resolved',
    label: 'Resolved',
    matches: (thread: CommentsThread) => thread.isResolved,
  },
] as const

type Filter = (typeof FILTERS)[number]['key']

let current: CommentsState | undefined
let currentJson = ''
/** What is running in the extension (see `busy` in the protocol) */
let busy = new Set<string>()
let filter: Filter = 'all'
let search = ''
/** The threads that were opened or closed here. The others are closed when they are resolved */
const collapsed = new Map<string, boolean>()
/** The replies that are not sent yet, by thread */
const replies = new Map<string, string>()
/** The text of the comments that are being edited */
const edits = new Map<string, string>()

const searchBox = document.createElement('input')
searchBox.type = 'search'
searchBox.className = 'search'
searchBox.placeholder = 'Filter by text, file or author'
searchBox.spellcheck = false
searchBox.addEventListener('input', () => {
  search = searchBox.value.trim().toLowerCase()
  render()
})

const elements = {
  status: h('div', { class: 'status' }, 'Loading…'),
  page: h('div', { hidden: true }),
  title: h('div', { class: 'pr' }),
  filters: h('div', { class: 'tabs', role: 'tablist' }),
  tools: h('div', { class: 'tools' }),
  banner: h('div', { class: 'banner', hidden: true }),
  list: h('div', { class: 'threads' }),
}

function isCollapsed(thread: CommentsThread): boolean {
  return collapsed.get(thread.id) ?? thread.isResolved
}

function matchesSearch(thread: CommentsThread): boolean {
  if (!search) return true
  return (
    thread.path.toLowerCase().includes(search) ||
    thread.comments.some(
      (comment) =>
        comment.body.toLowerCase().includes(search) ||
        comment.author?.login.toLowerCase().includes(search),
    )
  )
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

function renderHeader(state: CommentsState): void {
  const pending = state.pendingReviewComments

  const title = h(
    'div',
    { class: 'pr-title', title: state.title },
    h('a', { href: state.url, title: 'Open on GitHub' }, `#${state.number}`),
    ` ${state.title}`,
  )
  // the menu of the view submits a review that has no pending comments
  const submit =
    pending === undefined ? undefined : (
      h(
        'button',
        {
          class: 'primary',
          title: `Publishes ${plural(pending, 'pending comment')}`,
          onclick: () => send({ type: 'submitReview' }),
        },
        `Submit review (${pending} pending)…`,
      )
    )
  elements.title.replaceChildren(...(submit ? [title, submit] : [title]))

  elements.filters.replaceChildren(
    ...FILTERS.map((item) =>
      h(
        'button',
        {
          class: item.key === filter ? 'tab active' : 'tab',
          role: 'tab',
          'aria-selected': String(item.key === filter),
          onclick: () => {
            filter = item.key
            render()
          },
        },
        item.label,
        h('span', { class: 'count' }, String(state.threads.filter(item.matches).length)),
      ),
    ),
  )

  const setAll = (value: boolean) => {
    for (const thread of state.threads) collapsed.set(thread.id, value)
    render()
  }
  elements.tools.replaceChildren(
    h('button', { class: 'link', onclick: () => setAll(false) }, 'Expand all'),
    h('button', { class: 'link', onclick: () => setAll(true) }, 'Collapse all'),
  )

  elements.banner.hidden = !state.refreshError
  elements.banner.textContent = `Could not refresh: ${state.refreshError ?? ''}`
}

function lineLabel(thread: CommentsThread): string {
  if (thread.isFileLevel) return 'File'
  if (thread.line === undefined) return 'Outdated'
  return thread.startLine === undefined ?
      `Line ${thread.line}`
    : `Lines ${thread.startLine}–${thread.line}`
}

function firstLine(text: string): string {
  return text.trim().split('\n', 1)[0] ?? ''
}

const SNIPPET_SIGNS = { add: '+', del: '−', context: ' ' } as const

function renderSnippet(thread: CommentsThread): Child {
  if (thread.snippet.length === 0) return undefined
  return h(
    'div',
    {
      class: 'snippet',
      title: 'Open in the diff',
      onclick: () => send({ type: 'openThread', threadId: thread.id }),
    },
    ...thread.snippet.map((line) =>
      h(
        'div',
        { class: `snippet-line ${line.kind}` },
        h('span', { class: 'snippet-number' }, line.line === undefined ? '' : String(line.line)),
        h('span', { class: 'snippet-sign' }, SNIPPET_SIGNS[line.kind]),
        h('span', { class: 'snippet-text' }, line.text),
      ),
    ),
  )
}

/** Sends with Ctrl+Enter or Cmd+Enter, and cancels with Esc */
function onEditorKeys(submit: () => void, cancel?: () => void): (event: Event) => void {
  return (event) => {
    if (!(event instanceof KeyboardEvent)) return
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      submit()
    } else if (event.key === 'Escape' && cancel) {
      event.preventDefault()
      cancel()
    }
  }
}

function renderCommentEditor(comment: CommentsComment, isBusy: boolean): HTMLElement {
  const box = document.createElement('textarea')
  box.value = edits.get(comment.id) ?? comment.body
  box.dataset.focus = `edit:${comment.id}`
  box.addEventListener('input', () => edits.set(comment.id, box.value))

  const save = () => {
    if (isBusy || !box.value.trim()) return
    send({ type: 'editComment', commentId: comment.id, body: box.value })
  }
  const cancel = () => {
    edits.delete(comment.id)
    render()
  }
  box.addEventListener('keydown', onEditorKeys(save, cancel))

  return h(
    'div',
    { class: 'editor' },
    box,
    h(
      'div',
      { class: 'form-actions' },
      h(
        'button',
        { class: 'primary', disabled: isBusy, onclick: save },
        isBusy ? 'Saving…' : 'Save',
      ),
      h('button', { disabled: isBusy, onclick: cancel }, 'Cancel'),
    ),
  )
}

function renderComment(comment: CommentsComment): HTMLElement {
  const isBusy = busy.has(`comment:${comment.id}`)
  const isEditing = edits.has(comment.id)
  const action = (label: string, title: string, onClick: () => void) =>
    h('button', { class: 'link', title, disabled: isBusy, onclick: onClick }, label)

  const actions: Child[] = []
  if (comment.isPending) {
    actions.push(
      comment.isKept ?
        action('Undo keep', 'Decide later if this comment is published', () =>
          send({ type: 'setKept', commentIds: [comment.id], kept: false }),
        )
      : action('Keep', 'Publish this comment when the review is submitted', () =>
          send({ type: 'setKept', commentIds: [comment.id], kept: true }),
        ),
    )
  }
  if (comment.canEdit && !isEditing) {
    actions.push(
      action('Edit', 'Edit this comment', () => {
        edits.set(comment.id, comment.body)
        render()
        focus(`edit:${comment.id}`)
      }),
    )
  }
  if (comment.canDelete) {
    actions.push(
      comment.isPending ?
        action('Discard', 'Delete this pending comment', () =>
          send({ type: 'deleteComment', commentId: comment.id }),
        )
      : action('Delete', 'Delete this comment', () =>
          send({ type: 'deleteComment', commentId: comment.id }),
        ),
    )
  }

  return h(
    'div',
    { class: comment.isPending ? 'comment pending' : 'comment' },
    h(
      'div',
      { class: 'comment-meta' },
      avatar(comment.author),
      authorName(comment.author),
      timeAgo(comment.createdAt),
      comment.isPending &&
        h(
          'span',
          {
            class: comment.isKept ? 'tag kept' : 'tag pending',
            title:
              comment.isKept ?
                'Published when you submit your review'
              : 'Only you see it until you submit your review',
          },
          // short, so that the buttons fit beside it in a narrow side bar
          comment.isKept ? 'Kept' : 'Pending',
        ),
      h('span', { class: 'spacer' }),
      ...actions,
      h('a', { href: comment.url, title: 'Open on GitHub' }, '↗'),
    ),
    isEditing ? renderCommentEditor(comment, isBusy) : markdown(comment.bodyHtml),
  )
}

function renderReply(thread: CommentsThread, state: CommentsState, isBusy: boolean): HTMLElement {
  const inReview = state.pendingReviewComments !== undefined
  const box = document.createElement('textarea')
  box.rows = 1
  box.placeholder = 'Reply…'
  box.value = replies.get(thread.id) ?? ''
  box.dataset.focus = `reply:${thread.id}`

  const reply = (mode: 'single' | 'review') => {
    if (isBusy) return
    if (!box.value.trim()) {
      box.focus()
      return
    }
    send({ type: 'reply', threadId: thread.id, body: box.value, mode })
  }

  const container = h(
    'div',
    { class: box.value.trim() ? 'reply has-text' : 'reply' },
    box,
    h(
      'div',
      { class: 'form-actions' },
      inReview ?
        h(
          'button',
          { class: 'primary', disabled: isBusy, onclick: () => reply('review') },
          isBusy ? 'Adding…' : 'Add review comment',
        )
      : h(
          'button',
          { class: 'primary', disabled: isBusy, onclick: () => reply('single') },
          isBusy ? 'Adding…' : 'Reply',
        ),
      !inReview &&
        h(
          'button',
          {
            disabled: isBusy,
            title: 'The reply stays pending until you submit your review',
            onclick: () => reply('review'),
          },
          'Start a review',
        ),
      h('span', { class: 'muted hint' }, 'Ctrl+Enter or ⌘Enter to send'),
    ),
  )

  box.addEventListener('input', () => {
    if (box.value) replies.set(thread.id, box.value)
    else replies.delete(thread.id)
    container.classList.toggle('has-text', box.value.trim() !== '')
  })
  box.addEventListener(
    'keydown',
    onEditorKeys(() => reply(inReview ? 'review' : 'single')),
  )
  return container
}

function renderThread(thread: CommentsThread, state: CommentsState): HTMLElement {
  const isClosed = isCollapsed(thread)
  const isBusy = busy.has(`thread:${thread.id}`)
  const pending = thread.comments.filter((comment) => comment.isPending)
  const first = thread.comments[0]

  const toggle = () => {
    collapsed.set(thread.id, !isClosed)
    render()
  }

  const header = h(
    'div',
    {
      class: 'thread-header',
      onclick: (event) => {
        // its links and buttons do what they say
        if (event.target instanceof Element && event.target.closest('a, button')) return
        toggle()
      },
    },
    h(
      'button',
      {
        class: 'twisty',
        'aria-expanded': String(!isClosed),
        title: isClosed ? 'Show the comments' : 'Hide the comments',
        onclick: toggle,
      },
      isClosed ? '▸' : '▾',
    ),
    h(
      'a',
      {
        class: 'thread-location',
        href: '#',
        title: 'Open in the diff',
        onclick: (event) => {
          event.preventDefault()
          send({ type: 'openThread', threadId: thread.id })
        },
      },
      lineLabel(thread),
    ),
    thread.isResolved && h('span', { class: 'tag resolved' }, 'Resolved'),
    thread.isOutdated &&
      h(
        'span',
        { class: 'tag', title: 'The lines changed after the comment was added' },
        'Outdated',
      ),
    thread.side === 'LEFT' &&
      !thread.isFileLevel &&
      h('span', { class: 'tag', title: 'On a line of the base version' }, 'Base'),
    pending.length > 0 &&
      (pending.every((comment) => comment.isKept) ?
        h('span', { class: 'tag kept' }, 'Pending · Kept')
      : h('span', { class: 'tag pending' }, 'Pending')),
    isClosed && first ?
      h(
        'span',
        { class: 'preview muted' },
        h('strong', {}, first.author?.login ?? 'ghost'),
        ` ${firstLine(first.body)}`,
      )
    : h('span', { class: 'spacer' }),
    isClosed &&
      thread.comments.length > 1 &&
      h('span', { class: 'muted count' }, plural(thread.comments.length, 'comment')),
    thread.isResolved ?
      // a closed thread gives the room to its first comment
      thread.canUnresolve &&
        !isClosed &&
        h(
          'button',
          {
            disabled: isBusy,
            onclick: () =>
              send({ type: 'setResolved', threadId: thread.id, resolved: false }),
          },
          'Unresolve',
        )
    : thread.canResolve &&
        h(
          'button',
          {
            disabled: isBusy,
            onclick: () => {
              // a resolved thread closes, like on GitHub
              collapsed.delete(thread.id)
              send({ type: 'setResolved', threadId: thread.id, resolved: true })
            },
          },
          'Resolve',
        ),
  )

  if (isClosed) return h('div', { class: 'card thread closed' }, header)
  return h(
    'div',
    { class: thread.isResolved ? 'card thread resolved' : 'card thread' },
    header,
    renderSnippet(thread),
    ...thread.comments.map(renderComment),
    thread.canReply && renderReply(thread, state, isBusy),
  )
}

/** The card of each thread, which is built again only when what it shows changed */
const cards = new Map<string, { signature: string; element: HTMLElement }>()

function threadCard(thread: CommentsThread, state: CommentsState): HTMLElement {
  const signature = JSON.stringify([
    thread,
    isCollapsed(thread),
    state.pendingReviewComments !== undefined,
    busy.has(`thread:${thread.id}`),
    thread.comments.map((comment) => [
      edits.has(comment.id),
      busy.has(`comment:${comment.id}`),
    ]),
  ])
  const cached = cards.get(thread.id)
  if (cached?.signature === signature) return cached.element
  const element = renderThread(thread, state)
  cards.set(thread.id, { signature, element })
  return element
}

/**
 * Makes `nodes` the children of `parent` and leaves the ones that are already
 * in place untouched, so that they keep the focus, the text that is being
 * typed and the scroll position.
 */
function setChildren(parent: HTMLElement, nodes: readonly Node[]): void {
  nodes.forEach((node, index) => {
    const existing = parent.childNodes[index]
    if (existing !== node) parent.insertBefore(node, existing ?? null)
  })
  while (parent.childNodes.length > nodes.length) parent.lastChild?.remove()
}

type FileGroup = { element: HTMLElement; header: HTMLElement; body: HTMLElement }
const groups = new Map<string, FileGroup>()

function fileGroup(path: string): FileGroup {
  let group = groups.get(path)
  if (!group) {
    const header = h('div', { class: 'file-header' })
    const body = h('div', { class: 'file-threads' })
    group = { element: h('section', { class: 'file' }, header, body), header, body }
    groups.set(path, group)
  }
  return group
}

function renderFileHeader(group: FileGroup, path: string, threads: CommentsThread[]): void {
  const slash = path.lastIndexOf('/')
  const unresolved = threads.filter((thread) => !thread.isResolved).length
  group.header.replaceChildren(
    h(
      'a',
      {
        class: 'file-path',
        href: '#',
        title: `Open the changes of ${path}`,
        onclick: (event) => {
          event.preventDefault()
          send({ type: 'openFile', path })
        },
      },
      // the name first, like the lists of files of VS Code, so it is never cut
      h('strong', { class: 'file-name' }, path.slice(slash + 1)),
      slash > 0 && h('span', { class: 'muted file-dir' }, path.slice(0, slash)),
    ),
    h(
      'span',
      { class: 'muted count' },
      unresolved === threads.length ?
        plural(threads.length, 'thread')
      : `${unresolved} unresolved of ${threads.length}`,
    ),
  )
}

function renderList(state: CommentsState): void {
  const activeFilter = FILTERS.find((item) => item.key === filter)
  const visible = state.threads.filter(
    (thread) => (activeFilter?.matches(thread) ?? true) && matchesSearch(thread),
  )

  if (visible.length === 0) {
    elements.list.replaceChildren(
      h(
        'div',
        { class: 'status' },
        state.threads.length === 0 ?
          'This pull request has no review comments. Add one on a line of a diff.'
        : 'No comment matches the filter.',
      ),
    )
    return
  }

  // the threads of a file are together in the state
  const byFile = new Map<string, CommentsThread[]>()
  for (const thread of visible) {
    const list = byFile.get(thread.path)
    if (list) list.push(thread)
    else byFile.set(thread.path, [thread])
  }

  const sections: HTMLElement[] = []
  for (const [path, threads] of byFile) {
    const group = fileGroup(path)
    renderFileHeader(group, path, threads)
    setChildren(
      group.body,
      threads.map((thread) => threadCard(thread, state)),
    )
    sections.push(group.element)
  }
  setChildren(elements.list, sections)

  // what is not shown anymore is built again when it comes back
  const ids = new Set(visible.map((thread) => thread.id))
  for (const id of cards.keys()) {
    if (!ids.has(id)) cards.delete(id)
  }
  for (const path of groups.keys()) {
    if (!byFile.has(path)) groups.delete(path)
  }
}

function focusable(key: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-focus]')].find(
    (element) => element.dataset.focus === key,
  )
}

function focus(key: string): void {
  focusable(key)?.focus()
}

function render(): void {
  if (!current) return

  // a card that is built again takes the place of the one with the focus
  const active = document.activeElement
  const focusKey = active instanceof HTMLElement ? active.dataset.focus : undefined
  const selection =
    active instanceof HTMLTextAreaElement ?
      { start: active.selectionStart, end: active.selectionEnd }
    : undefined

  renderHeader(current)
  renderList(current)

  if (focusKey === undefined) return
  const target = focusable(focusKey)
  if (!target || target === document.activeElement) return
  target.focus()
  if (selection && target instanceof HTMLTextAreaElement) {
    target.setSelectionRange(selection.start, selection.end)
  }
}

/** The view shows another pull request now, or none */
function forgetPullRequest(): void {
  current = undefined
  currentJson = ''
  filter = 'all'
  search = ''
  searchBox.value = ''
  collapsed.clear()
  replies.clear()
  edits.clear()
  cards.clear()
  groups.clear()
  elements.list.replaceChildren()
}

function mount(): void {
  elements.page.append(
    h(
      'div',
      { class: 'header' },
      elements.title,
      elements.filters,
      h('div', { class: 'toolbar' }, searchBox, elements.tools),
      elements.banner,
    ),
    elements.list,
  )
  document.body.append(elements.status, elements.page)
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  if (!isToWebviewMessage(event.data)) return
  const message = event.data

  switch (message.type) {
    case 'state': {
      const json = JSON.stringify(message.state)
      elements.status.hidden = true
      elements.page.hidden = false
      if (json === currentJson) return
      if (message.state.prKey !== current?.prKey) forgetPullRequest()
      currentJson = json
      current = message.state
      // a new state can come from a refresh, when the linked issues may have changed too
      invalidateIssueRefs()
      render()
      return
    }
    case 'loading':
    case 'none':
      // the branch changed, so what is shown belongs to another pull request
      forgetPullRequest()
      elements.page.hidden = true
      elements.status.hidden = false
      elements.status.textContent =
        message.type === 'none' ? 'The current branch has no pull request.'
        : message.error ? `Could not load the pull request: ${message.error}`
        : 'Loading…'
      return
    case 'busy':
      busy = new Set(message.actions)
      render()
      return
    case 'replied':
      replies.delete(message.threadId)
      // its box still has the text that was sent
      cards.delete(message.threadId)
      render()
      return
    case 'edited':
      edits.delete(message.commentId)
      render()
      return
    case 'issueRefs':
      receiveIssueRefs(message.refs)
      return
  }
})

mount()
onIssueRefsRequest((keys) => send({ type: 'resolveRefs', keys }))
// the colors of a diagram are part of its SVG
onDiagramThemeChange(() => {
  cards.clear()
  render()
})
send({ type: 'ready' })
