#!/usr/bin/env -S sh -c 'script=$(readlink -f "$1" 2>/dev/null || printf "%s" "$1"); shift; exec "$(dirname "$script")/../../node_modules/.bin/tsx" "$script" "$@"' sh
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

import chokidar, { type FSWatcher } from 'chokidar'

import type { Reporter } from './reporter'
import { shouldRunForWatchEvent } from './watchEvents'
import {
  parseWatchAllArgs,
  resolveWatchAllTarget,
  type WatchAllArgs,
  type WatchAllTarget,
} from './watchAllCore'
import { resolveWatchProfile, type WatchProfile } from './watchProfiles'
import { createWatchReporter } from './watchReporter'
import { normalizeRuleFilters } from './watchRuleFilters'

const USAGE =
  'Usage: watch-all <root> [--type subs|news|dramas|docs|text] [--rule NAME] [--no-warn] [--ignore-empty-lines] [--max-cps number] [--min-cps number] [--join-fragments-only]'
const AUTO_PROFILE_TYPES: WatchProfile['type'][] = [
  'news',
  'subs',
  'docs',
  'dramas',
]

function clearScreen() {
  process.stdout.write('\x1b[2J\x1b[H')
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
  const roots = watchRoots(root, args.type)
  if (roots.length === 0) {
    throw new Error(`No supported watch folders found under ${root}`)
  }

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
    const target = resolveWatchAllTarget(root, changedPath, args.type)
    if (!target) return
    queue = queue.then(() => runTarget(target))
  })
  watcher.on('error', (err) => {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`WATCHER_ERROR ${message}`)
  })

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
