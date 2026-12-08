import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

import chokidar, { type FSWatcher } from 'chokidar'

import type { Reporter } from './reporter'
import { shouldRunForWatchEvent } from './watchEvents'
import {
  resolveWatchDirectoryTarget,
  type WatchDirectoryArgs,
  type WatchDirectoryTarget,
} from './watchDirectoryCore'
import { resolveWatchProfile, type WatchProfile } from './watchProfiles'
import { createWatchReporter } from './watchReporter'
import { normalizeRuleFilters } from './watchRuleFilters'

const AUTO_PROFILE_TYPES: WatchProfile['type'][] = [
  'news',
  'subs',
  'docs',
  'dramas',
]

function clearScreen() {
  process.stdout.write('\x1b[2J\x1b[H')
}

function isHiddenPath(path: string) {
  return basename(path).startsWith('.')
}

function watchRoots(rootPath: string, explicitType: string | null): string[] {
  const root = resolve(rootPath)
  if (explicitType || AUTO_PROFILE_TYPES.includes(basename(root) as WatchProfile['type'])) {
    return [root]
  }
  return AUTO_PROFILE_TYPES
    .map((type) => join(root, type))
    .filter((path) => existsSync(path))
}

function inferDirectoryType(path: string): WatchProfile['type'] {
  for (let folder = path; dirname(folder) !== folder; folder = dirname(folder)) {
    const name = basename(folder) as WatchProfile['type']
    if (AUTO_PROFILE_TYPES.includes(name)) return name
  }
  return 'text'
}

function reporterOptions(args: WatchDirectoryArgs) {
  return {
    includeWarnings: args.includeWarnings,
    ruleFilters: normalizeRuleFilters(args.ruleFilters),
    ignoreEmptyLines: args.ignoreEmptyLines,
    maxCps: args.maxCps ?? undefined,
    minCps: args.minCps ?? undefined,
    joinCompleteSentences: args.joinCompleteSentences,
  }
}

export async function watchDirectory(
  rootPath: string,
  args: WatchDirectoryArgs
): Promise<FSWatcher> {
  const root = resolve(rootPath)
  const categoryRoots = watchRoots(root, args.type)
  const roots = categoryRoots.length ? categoryRoots : [root]
  const type = args.type ?? (categoryRoots.length ? null : inferDirectoryType(root))

  const reporters = new Map<WatchProfile['type'], Reporter>()
  const getReporter = (target: WatchDirectoryTarget): Reporter => {
    const cached = reporters.get(target.type)
    if (cached) return cached
    const profile = resolveWatchProfile(target.type)
    if (!profile) throw new Error(`Unsupported checker type: ${target.type}`)
    const reporter = createWatchReporter(profile, reporterOptions(args))
    reporters.set(target.type, reporter)
    return reporter
  }

  let queue = Promise.resolve()
  const runTarget = async (target: WatchDirectoryTarget) => {
    const profile = resolveWatchProfile(target.type)
    const label = profile?.label ? ` ${profile.label}` : ''
    const clearScreenWithBanner = () => {
      clearScreen()
      console.log(`watching ${target.path}${label}`)
      console.log('')
    }
    try {
      await getReporter(target)(target.path, { clearScreen: clearScreenWithBanner })
    } catch (err) {
      clearScreenWithBanner()
      const message = err instanceof Error ? err.message : String(err)
      console.error(`ERROR ${message}`)
    }
  }

  const watcher = chokidar.watch(roots, {
    ignored: isHiddenPath,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 80,
      pollInterval: 20,
    },
  })

  let ready = false
  watcher.on('ready', () => {
    ready = true
    console.log(`watching ${root} (all)`)
    console.log('Waiting for changes...')
  })
  watcher.on('all', (event, changedPath) => {
    if (!shouldRunForWatchEvent(event, ready)) return
    const target = resolveWatchDirectoryTarget(root, changedPath, type)
    if (!target) return
    queue = queue.then(() => runTarget(target))
  })
  watcher.on('error', (err) => {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`WATCHER_ERROR ${message}`)
  })

  return watcher
}
