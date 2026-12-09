import { basename, dirname, extname, join } from 'node:path'

import { sortFindingsWithIndex } from '../shared/findingsSort'
import type { Finding, Metric } from '../analysis/types'
import type { Reporter } from './reporter'
import { findMarkerScope } from './markerScope'
import { runAnalysis } from './runAnalysis'
import { formatCliFindingValue } from './findingValueFormat'
import { formatCliNumber } from './numberFormat'
import { DEFAULT_MAX_CPS, DEFAULT_MIN_CPS, NEWS_MIN_CPS } from '../shared/cps'
import { readTextFile } from './readTextFile'

// --- ANSI colors (use terminal theme palette) ---

const RESET = '\x1b[0m'
const BOLD = '\x1b[1m'
const CYAN = '\x1b[36m'
const MAGENTA = '\x1b[35m'
const YELLOW = '\x1b[33m'
const RED = '\x1b[31m'

type SubsOptions = {
  includeWarnings: boolean
  ruleFilters?: Metric['type'][]
  baselinePath?: string
  ignoreEmptyLines?: boolean
  maxCps?: number
  minCps?: number
  maxChars?: number
  joinCompleteSentences?: boolean
  analysisType?: 'subs' | 'docs' | 'text'
  useSiblingBaseline?: boolean
}

function asNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function defaultBaselinePathFor(path: string): string {
  const ext = extname(path)
  const stem = basename(path, ext)
  return join(dirname(path), `${stem}.baseline${ext}`)
}

async function readOptionalSiblingBaseline(path: string): Promise<string | null> {
  try {
    return await readTextFile(defaultBaselinePathFor(path))
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: unknown }).code === 'ENOENT'
    ) {
      return null
    }
    throw err
  }
}

function formatFinding(f: Finding): string {
  const anyF: any = f

  // Anchor (shown once). Prefer lineIndex if present.
  const lineIndex =
    asNum(anyF.lineIndex) ??
    asNum(anyF.tsIndex) ??
    asNum(anyF.startTsIndex) ??
    asNum(anyF.index)

  const anchor = lineIndex != null ? `L${Math.trunc(lineIndex) + 1}` : 'L?'

  const type =
    (typeof anyF.type === 'string' && anyF.type) ||
    (typeof anyF.rule === 'string' && anyF.rule) ||
    'ISSUE'

  if (type === 'PUNCTUATION') {
    const lines: string[] = []
    const instruction =
      typeof anyF.instruction === 'string' && anyF.instruction
        ? anyF.instruction
        : 'Fix punctuation.'
    const currText =
      typeof anyF.text === 'string' && anyF.text.trim() !== ''
        ? anyF.text
        : null
    const currTs =
      typeof anyF.timestamp === 'string' && anyF.timestamp
        ? ` (${anyF.timestamp})`
        : ''

    if (currText) {
      lines.push(`${BOLD}${CYAN}${anchor}${RESET}  ${currText}`)
      const ruleCode =
        typeof anyF.ruleCode === 'string' ? `ruleCode: ${anyF.ruleCode}  ` : ''
      const legacyRuleId =
        typeof anyF.ruleId === 'number' ? `ruleId: ${anyF.ruleId}  ` : ''
      const rulePrefix = ruleCode || legacyRuleId
      const severity =
        typeof anyF.severity === 'string'
          ? anyF.severity.toUpperCase()
          : 'ERROR'
      const severityColor = severity === 'WARN' ? YELLOW : RED
      lines.push(
        `${severityColor}${severity}${RESET}  ${type}  ${rulePrefix}instruction: ${instruction}`
      )
    } else {
      const severity =
        typeof anyF.severity === 'string'
          ? anyF.severity.toUpperCase()
          : 'ERROR'
      const severityColor = severity === 'WARN' ? YELLOW : RED
      const head = `${BOLD}${CYAN}${anchor}${RESET}  ${severityColor}${severity}${RESET}  ${type}  ${instruction}`
      lines.push(head)
    }

    if (typeof anyF.prevText === 'string' && anyF.prevText.trim() !== '') {
      const prevTs =
        typeof anyF.prevTimestamp === 'string' && anyF.prevTimestamp
          ? ` (${anyF.prevTimestamp})`
          : ''
      lines.push(`PREV${prevTs}: ${anyF.prevText}`)
    }

    if (currText) {
      lines.push(`CURR${currTs}: ${currText}`)
    }

    if (typeof anyF.nextText === 'string' && anyF.nextText.trim() !== '') {
      const nextTs =
        typeof anyF.nextTimestamp === 'string' && anyF.nextTimestamp
          ? ` (${anyF.nextTimestamp})`
          : ''
      lines.push(`NEXT${nextTs}: ${anyF.nextText}`)
    }

    return lines.join('\n')
  }

  const parts: string[] = []
  const severity =
    typeof anyF.severity === 'string'
      ? anyF.severity.toUpperCase()
      : 'ERROR'
  const severityColor = severity === 'WARN' ? YELLOW : RED
  const previewKeys = ['text', 'translation', 'line', 'message']
  const tokenKeys = ['token']
  let lineText: string | null = null
  let tokenText: string | null = null

  for (const [key, value] of Object.entries(anyF)) {
    if (key === 'type' || key === 'rule') continue
    if (key === 'severity') continue
    if (key === 'lineIndex') continue // already covered by anchor
    if (value == null) continue

    // Collect subtitle-ish text, but print it later
    if (previewKeys.includes(key) && typeof value === 'string') {
      if (!lineText && value.trim() !== '') {
        lineText = value
      }
      continue
    }

    if (tokenKeys.includes(key) && typeof value === 'string') {
      if (!tokenText && value.trim() !== '') {
        tokenText = value
      }
      continue
    }

    if (typeof value === 'number') {
      const asNumber = formatCliNumber(key, value)

      // All numeric values in magenta + bold
      parts.push(`${key}: ${BOLD}${MAGENTA}${asNumber}${RESET}`)
      continue
    }

    if (typeof value === 'string') {
      parts.push(`${key}: ${formatCliFindingValue(value)}`)
      continue
    }

    if (typeof value === 'boolean') {
      parts.push(`${key}: ${value}`)
      continue
    }

    try {
      parts.push(`${key}: ${JSON.stringify(value)}`)
    } catch {
      // ignore non-serializable stuff
    }
  }

  if (type === 'BASELINE') {
    const baselineLineIndex = asNum(anyF.baselineLineIndex)
    const baselineParts: string[] = []
    if (typeof anyF.reason === 'string' && anyF.reason) {
      baselineParts.push(`reason: ${anyF.reason}`)
    }
    if (baselineLineIndex != null) {
      const baselineAnchor = `L${Math.trunc(baselineLineIndex) + 1}`
      if (baselineAnchor !== anchor) {
        baselineParts.push(`current: ${anchor}`)
      }
      if (anyF.reason !== 'missing' && baselineAnchor !== anchor) {
        baselineParts.push(`baselineLine: ${baselineAnchor}`)
      }
    }
    if (typeof anyF.expected === 'string' && anyF.reason !== 'missing') {
      baselineParts.push(`expected: ${formatCliFindingValue(anyF.expected)}`)
    }
    if (typeof anyF.actual === 'string') {
      baselineParts.push(`actual: ${formatCliFindingValue(anyF.actual)}`)
    }

    const head = `${severityColor}${severity}${RESET}  ${type}${
      baselineParts.length ? `  ${baselineParts.join('  ')}` : ''
    }`

    const lines: string[] = []
    if (typeof anyF.timestamp === 'string') {
      lines.push(`${BOLD}${CYAN}${anchor}${RESET}  ${anyF.timestamp}`)
    }
    lines.push(head)
    if (tokenText) lines.push(`token: ${tokenText}`)

    return lines.join('\n')
  }

  // Line number cyan+bold, type yellow, rest plain (except magenta numbers)
  const head = `${BOLD}${CYAN}${anchor}${RESET}  ${severityColor}${severity}${RESET}  ${type}${
    parts.length ? `  ${parts.join('  ')}` : ''
  }`
  const headNoAnchor = `${severityColor}${severity}${RESET}  ${type}${
    parts.length ? `  ${parts.join('  ')}` : ''
  }`

  // Subtitle text on its own indented line, no extra color
  if (lineText) {
    const lines = [
      `${BOLD}${CYAN}${anchor}${RESET}  ${lineText}`,
      headNoAnchor,
    ]
    if (tokenText) lines.push(`  token: ${tokenText}`)
    return lines.join('\n')
  }

  if (tokenText) {
    return `${head}\n  token: ${tokenText}`
  }

  return head
}

async function printReport(
  path: string,
  options: SubsOptions,
  clearScreen: () => void
) {
  const text = await readTextFile(path)
  const lines = text.split('\n')
  const baselineText = options.baselinePath
    ? await readTextFile(options.baselinePath)
    : options.useSiblingBaseline === false
      ? null
      : await readOptionalSiblingBaseline(path)
  const findings = (await runAnalysis(text, {
    type: options.analysisType ?? 'subs',
    mode: 'findings',
    ruleFilters: options.ruleFilters,
    baselineText: baselineText ?? undefined,
    ignoreEmptyLines: options.ignoreEmptyLines,
    includeWarnings: options.includeWarnings,
    maxCps: options.maxCps ?? DEFAULT_MAX_CPS,
    minCps:
      options.minCps ??
      ((options.analysisType ?? 'subs') === 'news'
        ? NEWS_MIN_CPS
        : DEFAULT_MIN_CPS),
    maxChars: options.maxChars,
    joinCompleteSentences: options.joinCompleteSentences,
  })) as Finding[]

  const scope = findMarkerScope(lines)
  const scopedFindings = scope
    ? findings.filter((finding: any) => {
        const lineIndex =
          asNum(finding?.lineIndex) ??
          asNum(finding?.tsIndex) ??
          asNum(finding?.startTsIndex)
        return lineIndex != null && lineIndex >= scope.start && lineIndex <= scope.end
      })
    : findings

  clearScreen()

  if (scopedFindings.length === 0) {
    console.log('OK')
    return
  }

  console.log(`${scopedFindings.length} issues`)
  console.log('')

  const sorted = sortFindingsWithIndex(scopedFindings).map((x) => x.finding)

  const baselineFindings = sorted.filter(
    (f: any) => typeof f?.type === 'string' && f.type === 'BASELINE'
  )
  const otherFindings = sorted.filter((f) => !baselineFindings.includes(f))

  if (baselineFindings.length > 0) {
    console.log('[Integrity]')
    console.log('')
    baselineFindings.forEach((f, index) => {
      console.log(formatFinding(f))
      if (index < baselineFindings.length - 1) {
        console.log('')
      }
    })
    if (otherFindings.length > 0) console.log('')
  }

  if (otherFindings.length > 0) {
    const checksHeading =
      options.analysisType === 'docs'
        ? '[Document checks]'
        : options.analysisType === 'text'
          ? '[Text checks]'
          : '[Subtitle checks]'
    console.log(checksHeading)
    console.log('')
    otherFindings.forEach((f, index) => {
      console.log(formatFinding(f))
      if (index < otherFindings.length - 1) {
        console.log('')
      }
    })
  }
}

export function createSubsReporter(options: SubsOptions): Reporter {
  return async (path, { clearScreen }) => {
    await printReport(path, options, clearScreen)
  }
}
