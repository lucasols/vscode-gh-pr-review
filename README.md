# GH PR Review

Review GitHub pull requests in VS Code. A replacement for the official GitHub
Pull Requests extension that is built around two things:

1. **A list that stays correct.** Pull requests and files refresh in the
   background (on a timer, when the window gets focus, and when the branch or
   commit changes). The tree keeps its expansion and selection, and when
   GitHub cannot be reached the last data stays visible.
2. **Changes since viewed.** When a file that you marked as viewed changes,
   a click on it opens only what changed since you viewed it.

## Features

- **Pull Requests view**: the open pull requests of the repository, grouped by
  the searches of `ghPrReview.queries` (waiting for my review, created by me,
  all open).
- **Changes view**: the files of the pull request of the checked-out branch as
  a tree or a list, with a checkbox to mark each file or folder as viewed.
  Viewed files can be hidden with the eye button. The view follows the branch:
  after a switch, also one made while the window was closed, it shows the pull
  request of the new branch, or nothing when the branch has none. To see
  another pull request here, check out its branch.
- **Tabs of other branches are closed on startup**: when VS Code starts, the
  restored tabs of pull requests that are not the one of the checked-out
  branch (overviews, diffs and stacked changes) are closed, as soon as the
  pull request of the branch is known. Turn it off with
  `ghPrReview.closeUnrelatedTabsOnStartup`.
- **Diffs**: against the merge base, like on GitHub. When the pull request is
  checked out, the right side is the file of the workspace, so it can be
  edited and has full language support.
- **All changes stacked**: the button in the title of the Changes view opens
  the diffs of all files in one editor, in the order of the view. The same
  button on a folder opens only the files of that folder. With viewed files
  hidden, only the files left to review are included.
- **Overview tab**: description, checks, reviewers, conversation, and the
  buttons to merge, check out, comment, approve or request changes. The
  reviewers and the labels can be edited in a dropdown of the page when you
  have the permission: a click outside of it saves, Esc cancels. The page
  does not wait for a save: the reviewers and the labels can be edited while
  the other one saves or another action runs, and the edits of one of them are saved in order. The command
  **Configure Repository Reviewers…** picks who is offered as a reviewer in a
  repository, and stores them in `ghPrReview.reviewers`. Each of them that is
  not a reviewer yet also gets a button under the reviewers, which requests
  the review with one click. The command **Configure Quick Add Labels…** picks
  the labels of a repository that get such a button under the labels, and
  stores them in `ghPrReview.quickAddLabels`. The merge
  button is disabled while GitHub would reject the merge, and auto-merge can
  be enabled or disabled when the repository allows it. Mermaid
  diagrams of the description and of the comments are rendered.
- **Comments**: review threads are shown in the diffs and in the files of the
  workspace. Add single comments, start a review, reply, edit, delete and
  resolve.
- **Comments view**: every review thread of the pull request of the
  checked-out branch in one list, in the secondary side bar. The threads are
  grouped by file, each with the lines of the diff that it is about, also the
  outdated ones, which the editors cannot show. Filter them by state
  (unresolved, pending, to confirm, resolved) or by text, file or author. A
  click on the line of a thread opens the diff there, next to the list. Reply,
  resolve, edit, delete, keep or discard without leaving the list. The
  **Comments** row
  of the Changes view opens it, and is shown whenever the pull request has
  review comments, with how many are unresolved. The icon of the view shows
  that number too.
- **Keep or discard pending comments**: each comment of a pending review has a
  Keep and a Discard button, and the reply box of its thread has them as
  larger buttons. A pending comment starts with ⏳ **Pending**, and a kept one
  with ✅ **Kept**, also in the Comments panel, where the thread of a kept
  one shows as resolved. The **To confirm** tab of the Comments view lists the
  pending comments that are not kept yet. The kept state is stored only on this
  machine. Submitting the review asks what to do with the comments that are
  not kept. While a review is pending, the **Comments** row of the Changes
  view tells how many comments are not submitted, and its button submits the
  review.
- **Status bar**: the pull request of the checked-out branch. A click opens its
  overview and its changes in the side bar.

### Changes since viewed

GitHub knows that a viewed file changed, but not which version you viewed. The
extension remembers that version for each file. Then:

- the file is shown in another color with the description `changed since viewed`
- a click opens the diff between the version that you viewed and the current one
- the history button in the editor title switches to the full diff and back
- `Open Changes Since Commit…` in the context menu compares with any commit of
  the pull request, for files that do not have a viewed version

When the base branch was merged into the pull request after a file was viewed,
the changes that came from the base are applied to the viewed version first,
so the diff shows only the changes of the pull request. Where a change of the
base touches a change of the pull request, it stays in the diff. A file that
only got the changes of the base has nothing new to review, so it is marked as
viewed again automatically. If you unmark it, it stays unmarked.

The viewed versions are stored on this machine. A file that was marked as
viewed on github.com gets its version the next time the extension sees it as
viewed, so keep VS Code open on the pull request, or mark files as viewed here.

The viewed version is always the one that GitHub has. When a file that is open
in the workspace differs from it, for example because of edits that are not
pushed, marking the file as viewed shows a warning.

### Reviewing part of a file

A large file does not have to be reviewed in one go. Mark the lines that you
reviewed, like staging them in git, and they leave the diff:

- **Mark Lines Above as Reviewed**: every change up to the line of the cursor
- **Mark Selected Lines as Reviewed** and **Mark Selected Lines as Not
  Reviewed**: the changes in the selection

They are in the context menu of the editor and work in both sides of the diff
and in the file of the workspace. The left side of a diff is the version that
you started from with the reviewed changes applied, so the diff shows only
what is left. The Changes view shows how much of a file is reviewed, e.g.
`40% reviewed`. When every change of a file is reviewed, the file is marked as
viewed, and the reviewed lines of a viewed file are forgotten.

A change keeps its removed lines on the left until all its added lines are
reviewed. A deletion counts as the line after it. After a push, the reviewed
lines that did not change stay reviewed. "Open Full Diff" shows the diff
without the reviewed changes applied.

### Changes that are not relevant

Some changes are noise in a review. They get an indicator in the tree:

| Indicator           | Meaning                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `lockfile`          | A lockfile of a package manager, e.g. `pnpm-lock.yaml`                     |
| `rename only`       | The file was renamed or moved, its content is the same                     |
| `imports only`      | Only import statements changed (TypeScript and JavaScript)                 |
| `base changes only` | Since you viewed the file, it only got the changes of a merge of the base |

They can be marked as viewed automatically:

```jsonc
"ghPrReview.autoMarkNonRelevantChangesAsViewed": ["lockfile", "renameOnly", "importsOnly"]
```

A file with `base changes only` is always marked as viewed again, without the
setting. For a file that changed since it was viewed, only the changes made
since then count. Each version of a file is marked at most once, so a file
that you unmark stays unmarked.

To mark them at once, run "Mark as Viewed by Kind…" from the `…` menu of the
Changes view. It lists the kinds that the unviewed files have, with tests
(`*.test.*`) and stories (`*.stories.*`), and marks the kinds you check. It
remembers what you checked.

"Undo Mark as Viewed" in the same menu, or `Cmd+Z` (`Ctrl+Z`) while the Changes
view has the focus, takes back the last mark that you made in this window,
with a checkbox, a command or by kind. Run it again for the mark before that.
The files that were marked automatically are not part of it: uncheck them
instead. Unlike unchecking the files, it gives them back the version that was
viewed before and their reviewed lines, so a file that was `changed since
viewed` shows only those changes again. A file that changed after the mark is
left as it is.

## Settings

| Setting                                         | Default      | Description                                      |
| ----------------------------------------------- | ------------ | ------------------------------------------------ |
| `ghPrReview.queries`                            | 3 categories | The categories of the Pull Requests view         |
| `ghPrReview.refreshIntervalSeconds`             | `60`         | How often GitHub is asked for changes            |
| `ghPrReview.fileLayout`                         | `tree`       | Show the files as a `tree` or a `list`           |
| `ghPrReview.hideViewedFiles`                    | `false`      | Hide the viewed files from the Changes view      |
| `ghPrReview.autoMarkNonRelevantChangesAsViewed` | `[]`         | Kinds of changes that are marked automatically   |
| `ghPrReview.defaultDiff`                        | `sinceViewed`| What a click on a file that changed since viewed opens |
| `ghPrReview.useLocalFiles`                      | `true`       | Use the files of the workspace in the diffs      |
| `ghPrReview.authSource`                         | `auto`       | `vscode` account, `gh-cli`, or `auto` for both   |
| `ghPrReview.reviewers`                          | `{}`         | Who is offered as a reviewer, by repository (user setting) |
| `ghPrReview.quickAddLabels`                     | `{}`         | The labels that one click adds, by repository (user setting) |

## Authentication

The GitHub account of VS Code is used. Without one, the token of the GitHub
CLI (`gh auth token`) is used. Only github.com is supported.

## Using it together with the official extension

Disable the GitHub Pull Requests extension in the workspaces where you use
this one. Both show the review comments, so every thread would appear twice.

## Maestro

When [Maestro](https://github.com/lucasols/maestro) runs, every change made
here (files marked as viewed, comments, reviews, labels, reviewers, merges)
asks it to refetch that pull request, so its cards and its list of pull
requests show the change at once instead of at its next poll. Changes in a
burst make one request. The socket is
`~/Library/Application Support/Maestro/maestro.sock`, or `MAESTRO_SOCKET`.
When Maestro is not running, nothing happens.

The overview of a pull request has a **Focus Maestro** button while the socket
exists. It brings the card of Maestro that has the pull request to the front.
It never starts a card, and it does not wake a sleeping one.

## Development

```sh
pnpm install
pnpm dev                # rebuild on change, then press F5
pnpm test               # unit tests
pnpm test:host          # activates the extension in a separate, signed-out VS Code
pnpm validate-graphql   # checks every GraphQL document against the schema of GitHub
pnpm build-and-install  # lint, test, package and install
```

The tests that read from the real GitHub API are skipped unless a token is set:

```sh
GH_PR_REVIEW_LIVE_TOKEN=$(gh auth token) pnpm vitest run src/github/api.live.test.ts
```
