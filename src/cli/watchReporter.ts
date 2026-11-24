import type { Metric } from '../analysis/types'
import { createNewsReporter } from './news'
import type { Reporter } from './reporter'
import { createSubsReporter } from './subs'
import type { WatchProfile } from './watchProfiles'

export type WatchReporterOptions = {
  includeWarnings: boolean
  ruleFilters?: Metric['type'][]
  baselinePath?: string
  ignoreEmptyLines?: boolean
  maxCps?: number
  minCps?: number
  joinCompleteSentences?: boolean
}

export function createWatchReporter(
  profile: WatchProfile,
  options: WatchReporterOptions
): Reporter {
  if (profile.reporter === 'news') {
    return createNewsReporter({
      includeWarnings: options.includeWarnings,
      ruleFilters: options.ruleFilters,
    })
  }

  return createSubsReporter({
    includeWarnings: options.includeWarnings,
    ruleFilters: options.ruleFilters,
    baselinePath: options.baselinePath,
    ignoreEmptyLines: options.ignoreEmptyLines,
    maxCps: options.maxCps,
    minCps: options.minCps,
    maxChars: profile.maxChars,
    joinCompleteSentences: options.joinCompleteSentences,
    analysisType:
      profile.type === 'docs'
        ? 'docs'
        : profile.type === 'text'
          ? 'text'
          : 'subs',
    useSiblingBaseline: profile.supportsBaseline,
  })
}
