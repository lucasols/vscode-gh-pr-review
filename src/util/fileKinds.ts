function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** `*.test.*`, e.g. `src/a.test.ts` */
export function isTestFile(path: string): boolean {
  return /^[^.].*\.test\.[^.]/.test(fileName(path))
}

/** `*.stories.*`, e.g. `src/Button.stories.tsx` */
export function isStoryFile(path: string): boolean {
  return /^[^.].*\.stories\.[^.]/.test(fileName(path))
}
