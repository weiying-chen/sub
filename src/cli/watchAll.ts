#!/usr/bin/env -S sh -c 'script=$(readlink -f "$1" 2>/dev/null || printf "%s" "$1"); shift; exec "$(dirname "$script")/../../node_modules/.bin/tsx" "$script" "$@"' sh
import { existsSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'

import chokidar, { type FSWatcher } from 'chokidar'

import type { Reporter } from './reporter'
import { shouldRunForWatchEvent } from './watchEvents'
import {
  parseWatchAllArgs,
  resolveWatchAllTarget,
  selectRecentProjectFolders,
  type WatchAllArgs,
  type WatchAllTarget,
} from './watchAllCore'
import { resolveWatchProfile, type WatchProfile } from './watchProfiles'
import { createWatchReporter } from './watchReporter'
import { normalizeRuleFilters } from './watchRuleFilters'

const USAGE =
  'Usage: watch-all <root> [--all] [--type subs|news|dramas|docs|text] [--rule NAME] [--no-warn] [--ignore-empty-lines] [--max-cps number] [--min-cps number] [--join-fragments-only]'
const RECENT_PROJECT_LIMIT = 2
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

async function recentProjectRoots(categoryRoots: string[]): Promise<string[]> {
  const roots: string[] = []
  for (const categoryRoot of categoryRoots) {
    const entries = await readdir(categoryRoot, { withFileTypes: true })
    const folders = await Promise.all(
      entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map(async (entry) => {
          const path = join(categoryRoot, entry.name)
          return { path, modifiedMs: (await stat(path)).mtimeMs }
        })
    )
    roots.push(...selectRecentProjectFolders(folders, RECENT_PROJECT_LIMIT))
  }
  return roots
}

function projectRootForChange(categoryRoots: string[], changedPath: string) {
  for (const categoryRoot of categoryRoots) {
    const pathWithinCategory = relative(categoryRoot, changedPath)
    if (pathWithinCategory.startsWith('..')) continue
    const firstPart = pathWithinCategory.split(/[\\/]+/)[0]
    if (!firstPart || firstPart.startsWith('.')) return null
    return dirname(changedPath) === categoryRoot
      ? null
      : join(categoryRoot, firstPart)
  }
  return null
}

function reporterOptions(args: WatchAllArgs) {
  return {
    includeWarnings: args.includeWarnings,
    ruleFilters: normalizeRuleFilters(args.ruleFilters),
    ignoreEmptyLines: args.ignoreEmptyLines,
    maxCps: args.maxCps ?? undefined,
    minCps: args.minCps ?? undefined,
    joinCompleteSentences: args.joinCompleteSentences,
  }
}

export async function watchAll(
  rootPath: string,
  args: WatchAllArgs
): Promise<FSWatcher> {
  const root = resolve(rootPath)
  const categoryRoots = watchRoots(root, args.type)
  if (categoryRoots.length === 0) {
    throw new Error(`No supported watch folders found under ${root}`)
  }
  const usesRecentProjects = !args.type && !args.watchEntireTree
  const roots = usesRecentProjects
    ? await recentProjectRoots(categoryRoots)
    : categoryRoots

  const reporters = new Map<WatchProfile['type'], Reporter>()
  const getReporter = (target: WatchAllTarget): Reporter => {
    const cached = reporters.get(target.type)
    if (cached) return cached
    const profile = resolveWatchProfile(target.type)
    if (!profile) throw new Error(`Unsupported checker type: ${target.type}`)
    const reporter = createWatchReporter(profile, reporterOptions(args))
    reporters.set(target.type, reporter)
    return reporter
  }

  let queue = Promise.resolve()
  const runTarget = async (target: WatchAllTarget) => {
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

  const activeProjects = new Map<string, string[]>()
  if (usesRecentProjects) {
    for (const categoryRoot of categoryRoots) {
      activeProjects.set(
        categoryRoot,
        roots.filter((path) => dirname(path) === categoryRoot)
      )
    }
  }

  let discoveryWatcher: FSWatcher | null = null

  let ready = false
  let activeReady = roots.length === 0
  let discoveryReady = !usesRecentProjects
  const announceReady = () => {
    if (ready || !activeReady || !discoveryReady) return
    ready = true
    const scope = usesRecentProjects ? 'recent 2 per folder' : 'all'
    console.log(`watching ${root} (${scope})`)
    console.log('Waiting for changes...')
  }
  watcher.on('ready', () => {
    activeReady = true
    announceReady()
  })
  watcher.on('all', (event, changedPath) => {
    if (!shouldRunForWatchEvent(event, ready)) return
    const target = resolveWatchAllTarget(root, changedPath, args.type)
    if (!target) return
    queue = queue.then(() => runTarget(target))
  })
  watcher.on('error', (err) => {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`WATCHER_ERROR ${message}`)
  })

  if (usesRecentProjects) {
    discoveryWatcher = chokidar.watch(categoryRoots, {
      depth: 1,
      ignored: isHiddenPath,
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 80,
        pollInterval: 20,
      },
    })
    discoveryWatcher.on('all', (event, changedPath) => {
      if (!shouldRunForWatchEvent(event, ready)) return
      const projectRoot = projectRootForChange(categoryRoots, changedPath)
      if (projectRoot) {
        const categoryRoot = dirname(projectRoot)
        const projects = activeProjects.get(categoryRoot) ?? []
        if (projects.includes(projectRoot)) return
        const nextProjects = [projectRoot, ...projects].slice(
          0,
          RECENT_PROJECT_LIMIT
        )
        const removed = projects.filter((path) => !nextProjects.includes(path))
        activeProjects.set(categoryRoot, nextProjects)
        watcher.add(projectRoot)
        if (removed.length > 0) void watcher.unwatch(removed)
      }
      const target = resolveWatchAllTarget(root, changedPath, args.type)
      if (!target) return
      queue = queue.then(() => runTarget(target))
    })
    discoveryWatcher.on('ready', () => {
      discoveryReady = true
      announceReady()
    })
    discoveryWatcher.on('error', (err) => {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`WATCHER_ERROR ${message}`)
    })

    const closeActiveWatcher = watcher.close.bind(watcher)
    watcher.close = async () => {
      await discoveryWatcher?.close()
      return closeActiveWatcher()
    }
  }

  return watcher
}

const args = parseWatchAllArgs(process.argv.slice(2))
if (!args.rootPath || (args.type && !resolveWatchProfile(args.type))) {
  console.error(USAGE)
  process.exit(1)
}

try {
  const watcher = await watchAll(args.rootPath, args)
  process.once('SIGINT', async () => {
    await watcher.close()
    process.exit(130)
  })
} catch (err) {
  const message = err instanceof Error ? err.message : String(err)
  console.error(`ERROR ${message}`)
  process.exit(1)
}
