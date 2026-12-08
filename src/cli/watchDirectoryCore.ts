import { basename, extname, isAbsolute, relative, resolve } from 'node:path'

import type { Metric } from '../analysis/types'
import { parseSharedCliFlags } from './sharedArgs'
import { resolveWatchProfile, type WatchProfile } from './watchProfiles'

export type WatchDirectoryArgs = {
  rootPath: string
  type: string | null
  includeWarnings: boolean
  ruleFilters: Metric['type'][]
  ignoreEmptyLines: boolean
  maxCps: number | null
  minCps: number | null
  joinCompleteSentences: boolean
}

export type WatchDirectoryTarget = {
  path: string
  type: WatchProfile['type']
}

const AUTO_PROFILE_TYPES = new Set<WatchProfile['type']>([
  'news',
  'subs',
  'docs',
  'dramas',
])

function hasExplicitType(argv: string[]): boolean {
  return argv.some((arg) => arg === '--type' || arg.startsWith('--type='))
}

export function parseWatchDirectoryArgs(argv: string[]): WatchDirectoryArgs {
  const shared = parseSharedCliFlags(argv)
  const positionals = argv.filter(
    (arg, index) =>
      !shared.consumedIndexes.has(index) && !arg.startsWith('-')
  )

  return {
    rootPath: positionals[0] ?? '.',
    type: hasExplicitType(argv) ? shared.type : null,
    includeWarnings: shared.includeWarnings,
    ruleFilters: shared.ruleFilters as Metric['type'][],
    ignoreEmptyLines: shared.ignoreEmptyLines,
    maxCps: shared.maxCps,
    minCps: shared.minCps,
    joinCompleteSentences: shared.joinCompleteSentences,
  }
}

function inferredProfileType(
  rootPath: string,
  relativeParts: string[]
): WatchProfile['type'] | null {
  const rootType = basename(rootPath).toLowerCase()
  if (AUTO_PROFILE_TYPES.has(rootType as WatchProfile['type'])) {
    return rootType as WatchProfile['type']
  }

  const directoryType = relativeParts[0]?.toLowerCase()
  if (AUTO_PROFILE_TYPES.has(directoryType as WatchProfile['type'])) {
    return directoryType as WatchProfile['type']
  }
  return null
}

export function resolveWatchDirectoryTarget(
  rootPath: string,
  changedPath: string,
  explicitType?: string | null
): WatchDirectoryTarget | null {
  const absoluteRoot = resolve(rootPath)
  const absolutePath = resolve(changedPath)
  const relativePath = relative(absoluteRoot, absolutePath)
  if (
    relativePath === '' ||
    relativePath === '..' ||
    relativePath.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) ||
    isAbsolute(relativePath)
  ) {
    return null
  }

  const relativeParts = relativePath.split(/[\\/]+/)
  const fileName = relativeParts.at(-1) ?? ''
  if (relativeParts.some((part) => part.startsWith('.'))) return null
  if (extname(fileName).toLowerCase() !== '.txt') return null
  if (fileName.toLowerCase().endsWith('.baseline.txt')) return null

  const profile = explicitType
    ? resolveWatchProfile(explicitType)
    : null
  if (explicitType && !profile) return null

  const type = profile?.type ?? inferredProfileType(absoluteRoot, relativeParts)
  if (!type) return null

  return { path: absolutePath, type }
}
