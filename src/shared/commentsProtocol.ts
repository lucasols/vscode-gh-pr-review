import { z } from 'zod'
import { actorSchema, issueRefSchema } from './overviewProtocol'

/**
 * The messages between the extension and the page of the Comments view, which
 * lists the review comments of the pull request of the checked-out branch.
 * The extension parses what it receives with these schemas.
 */

const snippetLineSchema = z.object({
  kind: z.enum(['add', 'del', 'context']),
  /** The line in the version that the thread is on. Not set for a line of the other version */
  line: z.number().optional(),
  text: z.string(),
})

const commentSchema = z.object({
  id: z.string(),
  author: actorSchema.optional(),
  /** The markdown source, which is what an edit starts from */
  body: z.string(),
  bodyHtml: z.string(),
  createdAt: z.string(),
  url: z.string(),
  /** Part of the review of the viewer that is not submitted yet */
  isPending: z.boolean(),
  /** A pending comment that the viewer decided to publish */
  isKept: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
})

const threadSchema = z.object({
  id: z.string(),
  path: z.string(),
  /** The last line that it is on. An outdated thread has the line it was added to */
  line: z.number().optional(),
  /** The first line, when it is on several lines */
  startLine: z.number().optional(),
  side: z.enum(['LEFT', 'RIGHT']),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  isFileLevel: z.boolean(),
  canResolve: z.boolean(),
  canUnresolve: z.boolean(),
  canReply: z.boolean(),
  /** The lines of the diff that it is about */
  snippet: z.array(snippetLineSchema),
  comments: z.array(commentSchema),
})

export const commentsStateSchema = z.object({
  prKey: z.string(),
  number: z.number(),
  title: z.string(),
  url: z.string(),
  /** In the order of the files of the pull request, and of the lines of each file */
  threads: z.array(threadSchema),
  /** Set while the viewer has a review that is not submitted */
  pendingReviewComments: z.number().optional(),
  refreshError: z.string().optional(),
})

export type CommentsState = z.infer<typeof commentsStateSchema>
export type CommentsThread = z.infer<typeof threadSchema>
export type CommentsComment = z.infer<typeof commentSchema>
export type CommentsSnippetLine = z.infer<typeof snippetLineSchema>

export const commentsToWebviewMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('state'), state: commentsStateSchema }),
  z.object({ type: z.literal('loading'), error: z.string().optional() }),
  /** The checked-out branch has no pull request */
  z.object({ type: z.literal('none') }),
  /**
   * What is running: `thread:<id>` for a reply or a resolve, and
   * `comment:<id>` for an edit or a delete, so their buttons can show it
   */
  z.object({ type: z.literal('busy'), actions: z.array(z.string()) }),
  /** The reply to a thread was added, so its text can be cleared */
  z.object({ type: z.literal('replied'), threadId: z.string() }),
  /** The edit of a comment was saved, so its editor can close */
  z.object({ type: z.literal('edited'), commentId: z.string() }),
  /** The answer to `resolveRefs` */
  z.object({ type: z.literal('issueRefs'), refs: z.array(issueRefSchema) }),
])

export type CommentsToWebviewMessage = z.infer<typeof commentsToWebviewMessageSchema>

export const commentsFromWebviewMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready') }),
  /** Opens the diff of the file of a thread, on the line of the thread */
  z.object({ type: z.literal('openThread'), threadId: z.string() }),
  z.object({ type: z.literal('openFile'), path: z.string() }),
  z.object({ type: z.literal('submitReview') }),
  z.object({
    type: z.literal('reply'),
    threadId: z.string(),
    body: z.string(),
    /** Published right away, or added to the review of the viewer */
    mode: z.enum(['single', 'review']),
  }),
  z.object({ type: z.literal('setResolved'), threadId: z.string(), resolved: z.boolean() }),
  z.object({ type: z.literal('editComment'), commentId: z.string(), body: z.string() }),
  /** A pending comment is discarded, a published one is deleted after a confirmation */
  z.object({ type: z.literal('deleteComment'), commentId: z.string() }),
  z.object({
    type: z.literal('setKept'),
    commentIds: z.array(z.string()),
    kept: z.boolean(),
  }),
  /** The page links to these issues and pull requests (`owner/name#number`) */
  z.object({ type: z.literal('resolveRefs'), keys: z.array(z.string()).max(500) }),
])

export type CommentsFromWebviewMessage = z.infer<typeof commentsFromWebviewMessageSchema>
