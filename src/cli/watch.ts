#!/usr/bin/env -S sh -c 'script=$(readlink -f "$1" 2>/dev/null || printf "%s" "$1"); shift; exec "$(dirname "$script")/../../node_modules/.bin/tsx" "$script" "$@"' sh
import { stat } from 'node:fs/promises'
import chokidar from 'chokidar'

import type { Reporter } from './reporter'
import { parseArgs } from './watchArgs'
import { normalizeRuleFilters } from './watchRuleFilters'
import { shouldRunForWatchEvent } from './watchEvents'
import { resolveWatchProfile } from './watchProfiles'
import { createWatchReporter } from './watchReporter'
import { watchDirectory } from './watchDirectory'
import { parseWatchDirectoryArgs } from './watchDirectoryCore'

type WatchOptions = {
  label?: string
}

// Parse CLI args once
const USAGE = 'Usage: watch [file|directory] [--once] [--type subs|news|dramas|docs|text]'

// Usage: watch <file> [--type subs|news|dramas|docs|text] [--rule NAME] [--no-warn] [--baseline path] [--ignore-empty-lines] [--max-cps number] [--min-cps number]
const args = process.argv.slice(2)
const {
  filePath,
  type,
  includeWarnings,
  ruleFilters,
  baselinePath,
  ignoreEmptyLines,
  maxCps,
  minCps,
  joinCompleteSentences,
  once,
} = parseArgs(args)

function debounce<TArgs extends any[]>(
  fn: (...args: TArgs) => void | Promise<void>,
  ms: number
) {
  let t: NodeJS.Timeout | null = null

  return (...args: TArgs) => {
    if (t) clearTimeout(t)
    t = setTimeout(() => {
      t = null
      void fn(...args)
    }, ms)
  }
}

function clearScreen() {
  process.stdout.write('\x1b[2J\x1b[H')
}


export async function watch(
  path: string,
  reporter: Reporter,
  options: WatchOptions = {}
) {
  const label = options.label ? ` ${options.label}` : ''
  const watchBanner = `watching ${path}${label}`
  const clearScreenWithBanner = () => {
    clearScreen()
    console.log(watchBanner)
    console.log('')
  }

  // Lint once immediately
  try {
    await reporter(path, { clearScreen: clearScreenWithBanner })
  } catch (err) {
    clearScreenWithBanner()
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`ERROR ${msg}`)
  }

  // Then watch and re-run on changes
  const run = debounce(async () => {
    try {
      await reporter(path, { clearScreen: clearScreenWithBanner })
    } catch (err) {
      clearScreenWithBanner()
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`ERROR ${msg}`)
    }
  }, 200)

  const watcher = chokidar.watch(path, {
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 80,
      pollInterval: 20,
    },
  })

  let initialScanComplete = false
  watcher.on('ready', () => {
    initialScanComplete = true
  })
  watcher.on('all', (event) => {
    if (shouldRunForWatchEvent(event, initialScanComplete)) run()
  })
  watcher.on('error', (err) => {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`WATCHER_ERROR ${msg}`)
  })
}

// --- CLI entry ---

const directory = filePath ?? '.'
if (!once && (await stat(directory).catch(() => null))?.isDirectory()) {
  const options = parseWatchDirectoryArgs(args)
  if (options.type && !resolveWatchProfile(options.type)) {
    console.error(USAGE)
    process.exit(1)
  }
  await watchDirectory(directory, options)
} else if (!filePath || (await stat(filePath).catch(() => null))?.isDirectory()) {
  console.error(USAGE)
  process.exit(1)
} else {

const profile = resolveWatchProfile(type)

if (!profile) {
  console.error(USAGE)
  process.exit(1)
}

if (!profile.supportsBaseline && baselinePath) {
  console.warn('WARN --baseline is only supported with subtitle types; ignoring.')
}

const ruleFiltersOrUndefined = normalizeRuleFilters(ruleFilters)

const reporter = createWatchReporter(profile, {
  includeWarnings,
  ruleFilters: ruleFiltersOrUndefined,
  baselinePath: baselinePath ?? undefined,
  ignoreEmptyLines,
  maxCps: maxCps ?? undefined,
  minCps: minCps ?? undefined,
  joinCompleteSentences,
})

const label = profile.label

if (once) {
  try {
    await reporter(filePath, { clearScreen: () => {} })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`ERROR ${msg}`)
    process.exit(1)
  }
} else {
  void watch(filePath, reporter, { label })
}
}
