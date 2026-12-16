import type { Metric } from './types'

import { isCaptionBlock, type CaptionLine } from './caption'
import { type ParseBlockOptions, isSubsCommentLine, parseBlockAt } from '../shared/tsvRuns'
import { FPS, TSV_RE, parseTimecodeToFrames } from '../shared/subtitles'
import { stripSuppressionMarker } from '../shared/suppressionMarker'

export type CandidateLine = CaptionLine & {
  rawLineText?: string
}

export type NewsMarker = {
  raw: string
  lineIndex: number
  index: number | null
  time: number | null
  endTime: number | null
  valid: boolean
}

export type SuperPersonEntry = {
  zhTitle: string
  zhName: string
  enName: string
  enTitle: string
  organization?: string
}

export type Segment = {
  lineIndex: number
  lineIndexEnd?: number
  translation: string
  rawTranslation?: string
  suppressCps?: boolean
  suppressSuggestions?: boolean
  blockType?: 'vo' | 'super' | 'people'
  skipTranslation?: boolean
  marker?: NewsMarker
  superPerson?: SuperPersonEntry
  sourceText?: string
  tsIndex?: number
  translationIndex?: number
  startFrames?: number
  endFrames?: number
  sourceLines?: CandidateLine[]
  targetLines?: CandidateLine[]
  rawTargetLines?: CandidateLine[]
  skipAllRules?: boolean
}

export type SegmentCtx = {
  segment: Segment
  segmentIndex: number
  segments: Segment[]
  lines?: string[]
  sourceText?: string
}

export type SegmentRule = (ctx: SegmentCtx) => Metric[]

const PARENTHETICAL_SKIP_RULE_TYPES = new Set<Metric['type']>([
  'PUNCTUATION',
  'JOINABLE_BREAK',
  'MERGE_CANDIDATE',
  'SPAN_GAP',
])

function cleanTranslationLine(line: CandidateLine): CandidateLine {
  const cleaned = stripSuppressionMarker(line.lineText).text
  return {
    ...line,
    lineText: cleaned,
    rawLineText: line.rawLineText ?? line.lineText,
  }
}

function cleanTranslationLines(lines: CandidateLine[]): CandidateLine[] {
  return lines.map((line) => cleanTranslationLine(line))
}

function hasSuppressionMarker(text: string): boolean {
  return stripSuppressionMarker(text).hasMarker
}

export function suppressesBoundarySuggestions(segment: Segment | undefined): boolean {
  return segment?.suppressSuggestions === true
}

export function analyzeSegments(
  segments: Segment[],
  rules: SegmentRule[],
  options: { lines?: string[]; sourceText?: string } = {}
): Metric[] {
  const metrics: Metric[] = []
  const { lines, sourceText } = options
  const suppressedLineIndices = new Set<number>()

  for (const segment of segments) {
    if (!segment.suppressSuggestions) continue
    if (typeof segment.tsIndex === 'number') {
      suppressedLineIndices.add(segment.tsIndex)
    }
    const start = segment.lineIndex
    const end = segment.lineIndexEnd ?? segment.lineIndex
    for (let lineIndex = start; lineIndex <= end; lineIndex += 1) {
      suppressedLineIndices.add(lineIndex)
    }
  }

  const shouldSuppressMetricForSkippedSegment = (
    segment: Segment,
    metric: Metric
  ): boolean => {
    if (!segment.skipAllRules) return false
    if (!PARENTHETICAL_SKIP_RULE_TYPES.has(metric.type)) return false
    const lineIndex = (metric as { lineIndex?: unknown }).lineIndex
    if (typeof lineIndex !== 'number') return false
    const start = segment.lineIndex
    const end = segment.lineIndexEnd ?? segment.lineIndex
    return lineIndex >= start && lineIndex <= end
  }

  segments.forEach((segment, segmentIndex) => {
    const ctx = {
      segment,
      segmentIndex,
      segments,
      lines,
      sourceText,
    }

    for (const rule of rules) {
      const next = rule(ctx)
      if (!segment.skipAllRules) {
        metrics.push(...next)
        continue
      }
      metrics.push(
        ...next.filter((metric) => !shouldSuppressMetricForSkippedSegment(segment, metric))
      )
    }
  })

  return metrics.filter((metric) => {
    if (suppressedLineIndices.has(metric.lineIndex)) return false
    if (
      'nextLineIndex' in metric &&
      suppressedLineIndices.has(metric.nextLineIndex)
    ) {
      return false
    }
    return true
  })
}

function collectTranslationLinesForTimestamp(
  lines: string[],
  tsIndex: number
): CandidateLine[] {
  const out: CandidateLine[] = []
  for (let i = tsIndex + 1; i < lines.length; i += 1) {
    const raw = lines[i] ?? ''
    if (parseBlockAt({ lineCount: lines.length, getLine: (n) => lines[n] ?? '' }, i)) break
    if (raw.trim() === '') break
    out.push({ lineIndex: i, lineText: raw })
  }
  return out
}

export function parseSubs(
  text: string,
  options: ParseBlockOptions = {}
): Segment[] {
  const lines = text.split('\n')
  const src = {
    lineCount: lines.length,
    getLine: (i: number) => lines[i] ?? '',
  }

  const segments: Segment[] = []
  let skipNextNonEmptyAfterUrl = false

  for (let i = 0; i < lines.length; i += 1) {
    const block = parseBlockAt(src, i, options)
    if (!block) continue
    const rawTranslationLines = collectTranslationLinesForTimestamp(lines, block.tsIndex)
    const translationLines = cleanTranslationLines(rawTranslationLines)
    const trimmedTranslation = block.translation.trim()

    if (isReferenceUrlLine(trimmedTranslation)) {
      skipNextNonEmptyAfterUrl = true
      continue
    }

    if (skipNextNonEmptyAfterUrl && trimmedTranslation !== '') {
      skipNextNonEmptyAfterUrl = false
      continue
    }

    const rawTargetLines = block.translationIndices.map((lineIndex, idx) => ({
      lineIndex,
      lineText: block.translationLines[idx] ?? '',
    }))
    const targetLines = cleanTranslationLines(rawTargetLines)
    const skipAllRules = isCaptionBlock(translationLines)
    const suppressSuggestions = hasSuppressionMarker(block.translation)
    segments.push({
      lineIndex: block.translationIndex,
      lineIndexEnd: block.translationIndices[block.translationIndices.length - 1] ?? block.translationIndex,
      translation: targetLines.map((line) => line.lineText).join(''),
      rawTranslation: block.translation,
      suppressCps: suppressSuggestions,
      suppressSuggestions,
      tsIndex: block.tsIndex,
      translationIndex: block.translationIndex,
      startFrames: block.startFrames,
      endFrames: block.endFrames,
      targetLines,
      rawTargetLines,
      skipAllRules,
    })
  }

  return segments
}

const DOCS_TIMESTAMP_RE =
  /^(?:.*?)(?:\d{2}:\d{2}:\d{2}:\d{2})[ \t]+(?:\d{2}:\d{2}:\d{2}:\d{2})(?:\s+.*)?$/

function isDocsTimestamp(line: string): boolean {
  return DOCS_TIMESTAMP_RE.test(line)
}

function isDocsBoundary(line: string): boolean {
  return isDocsTimestamp(line) && /\s+\*\s*$/.test(line)
}

function isDocsSingleBlockRange(line: string): boolean {
  return isDocsTimestamp(line) && /\s+\*\*\s*$/.test(line)
}

function hasHan(text: string): boolean {
  return /\p{Script=Han}/u.test(text)
}

function docsTimestampText(line: string): string {
  if (!isDocsTimestamp(line)) return ''
  const withoutMarker =
    isDocsBoundary(line) || isDocsSingleBlockRange(line)
      ? line.replace(/\s+\*{1,2}\s*$/, '')
      : line
  const columns = withoutMarker.split(/\t+/)
  return columns.slice(2).join('\t').trim()
}

function docsTimestampKey(line: string): string {
  return (line.match(/\d{2}:\d{2}:\d{2}:\d{2}/g) ?? []).slice(0, 2).join('\t')
}

function normalizeDocsLine(line: string): string {
  return line.replace(/^\uFEFF/, '').trim()
}

function subtractBaselineLines(
  currentLines: CandidateLine[],
  baselineLines: CandidateLine[]
): CandidateLine[] {
  const remaining = new Map<string, number>()
  for (const line of baselineLines) {
    const text = normalizeDocsLine(line.lineText)
    remaining.set(text, (remaining.get(text) ?? 0) + 1)
  }
  return currentLines.filter((line) => {
    const text = normalizeDocsLine(line.lineText)
    const count = remaining.get(text) ?? 0
    if (count === 0) return true
    remaining.set(text, count - 1)
    return false
  })
}

function findAddedEnglishLines(
  currentLines: CandidateLine[],
  baselineLines: CandidateLine[]
): CandidateLine[] {
  const sourceNumbers = new Set(
    currentLines
      .filter((line) => hasHan(line.lineText))
      .flatMap((line) => line.lineText.match(/\d[\d,.]*/g) ?? [])
      .map((value) => value.replace(/[,.]/g, ''))
  )

  return subtractBaselineLines(currentLines, baselineLines).filter(
    (line) => {
      if (hasHan(line.lineText)) return false
      if (/[A-Za-z]/.test(line.lineText)) return true
      if (!/^\s*\d[\d,.:%/\-–—\s]*\s*$/.test(line.lineText)) return false

      const targetNumbers = (line.lineText.match(/\d[\d,.]*/g) ?? [])
        .map((value) => value.replace(/[,.]/g, ''))
      return (
        targetNumbers.length > 0 &&
        targetNumbers.every((value) => sourceNumbers.has(value))
      )
    }
  )
}

type UntimedBaselineBlock = {
  lines: CandidateLine[]
}

function parseUntimedBaselineBlocks(text: string): UntimedBaselineBlock[] {
  const blocks: UntimedBaselineBlock[] = []
  let current: CandidateLine[] = []

  const flush = () => {
    if (current.length > 0) blocks.push({ lines: current })
    current = []
  }

  text.split('\n').forEach((rawLine, lineIndex) => {
    if (isSubsCommentLine(rawLine)) return
    const lineText = normalizeDocsLine(rawLine)
    if (lineText === '') {
      flush()
      return
    }
    current.push({ lineIndex, lineText })
  })
  flush()

  return blocks
}

function parseUntimedDocs(text: string, baselineText: string): Segment[] {
  const lines = text.split('\n')
  const baselineBlocks = parseUntimedBaselineBlocks(baselineText)
  const matchedBlocks: Array<{
    baselineLines: CandidateLine[]
    sourceLines: CandidateLine[]
    matchedIndices: number[]
  }> = []
  let cursor = 0

  for (const block of baselineBlocks) {
    const sourceLines: CandidateLine[] = []
    const matchedIndices: number[] = []

    for (const baselineLine of block.lines) {
      let matchedIndex = -1
      for (let lineIndex = cursor; lineIndex < lines.length; lineIndex += 1) {
        if (
          normalizeDocsLine(lines[lineIndex] ?? '') ===
          baselineLine.lineText
        ) {
          matchedIndex = lineIndex
          break
        }
      }
      if (matchedIndex < 0) continue
      cursor = matchedIndex + 1
      matchedIndices.push(matchedIndex)
      if (hasHan(baselineLine.lineText)) {
        sourceLines.push({
          lineIndex: matchedIndex,
          lineText: baselineLine.lineText,
        })
      }
    }

    matchedBlocks.push({
      baselineLines: block.lines,
      sourceLines,
      matchedIndices,
    })
  }

  return matchedBlocks.flatMap((block, blockIndex) => {
    if (block.sourceLines.length === 0 || block.matchedIndices.length === 0) {
      return []
    }

    const start = block.matchedIndices[0]
    const nextStart = matchedBlocks
      .slice(blockIndex + 1)
      .map((nextBlock) => nextBlock.matchedIndices[0])
      .find((lineIndex) => lineIndex != null)
    const end = nextStart == null ? lines.length - 1 : nextStart - 1
    const candidates: CandidateLine[] = []

    for (let lineIndex = start; lineIndex <= end; lineIndex += 1) {
      const rawLine = lines[lineIndex] ?? ''
      if (isSubsCommentLine(rawLine)) continue
      const lineText = normalizeDocsLine(rawLine)
      if (lineText !== '') candidates.push({ lineIndex, lineText })
    }
    const targetLines = findAddedEnglishLines(candidates, block.baselineLines)

    return [{
      lineIndex: block.sourceLines[0].lineIndex,
      lineIndexEnd: end,
      translation: targetLines.map((line) => line.lineText).join(' '),
      blockType: 'super' as const,
      sourceText: block.sourceLines.map((line) => line.lineText).join(' '),
      sourceLines: block.sourceLines,
      targetLines,
      skipTranslation: false,
    }]
  })
}

export function parseDocs(text: string, baselineText?: string): Segment[] {
  const lines = text.split('\n')
  const timestampIndices = lines
    .map((line, lineIndex) => (isDocsTimestamp(line) ? lineIndex : -1))
    .filter((lineIndex) => lineIndex >= 0)
  if (timestampIndices.length === 0 && baselineText != null) {
    return parseUntimedDocs(text, baselineText)
  }
  const boundaryIndices = timestampIndices.filter((lineIndex) =>
    isDocsBoundary(lines[lineIndex] ?? '')
  )
  const checkedTimestampIndices = new Set<number>()
  const baselineTargetLines = new Map<string, CandidateLine[][]>()

  if (baselineText != null) {
    const baselineLines = baselineText.split('\n')
    const baselineTimestampIndices = baselineLines
      .map((line, lineIndex) => (isDocsTimestamp(line) ? lineIndex : -1))
      .filter((lineIndex) => lineIndex >= 0)
    baselineTimestampIndices.forEach((tsIndex, position) => {
      const nextTsIndex = baselineTimestampIndices[position + 1] ?? baselineLines.length
      const candidates: CandidateLine[] = []
      const inlineText = docsTimestampText(baselineLines[tsIndex] ?? '')
      if (inlineText !== '') candidates.push({ lineIndex: tsIndex, lineText: inlineText })
      for (let lineIndex = tsIndex + 1; lineIndex < nextTsIndex; lineIndex += 1) {
        const rawLine = baselineLines[lineIndex] ?? ''
        if (isSubsCommentLine(rawLine)) continue
        const lineText = rawLine.trim()
        if (lineText !== '') candidates.push({ lineIndex, lineText })
      }
      const targetLines = candidates.filter(
        (line) => !hasHan(line.lineText) && /[A-Za-z]/.test(line.lineText)
      )
      const key = docsTimestampKey(baselineLines[tsIndex] ?? '')
      const entries = baselineTargetLines.get(key) ?? []
      entries.push(targetLines)
      baselineTargetLines.set(key, entries)
    })
  }

  for (let i = 0; i + 1 < boundaryIndices.length; i += 2) {
    const start = boundaryIndices[i]
    const end = boundaryIndices[i + 1]
    for (const timestampIndex of timestampIndices) {
      if (timestampIndex >= start && timestampIndex <= end) {
        checkedTimestampIndices.add(timestampIndex)
      }
    }
  }
  for (const timestampIndex of timestampIndices) {
    if (isDocsSingleBlockRange(lines[timestampIndex] ?? '')) {
      checkedTimestampIndices.add(timestampIndex)
    }
  }

  const baselineOccurrences = new Map<string, number>()
  return timestampIndices.flatMap((tsIndex, timestampPosition) => {
    const nextTsIndex = timestampIndices[timestampPosition + 1] ?? lines.length
    const candidates: CandidateLine[] = []
    const inlineText = docsTimestampText(lines[tsIndex] ?? '')
    if (inlineText !== '' && inlineText !== '*') {
      candidates.push({ lineIndex: tsIndex, lineText: inlineText })
    }
    for (let lineIndex = tsIndex + 1; lineIndex < nextTsIndex; lineIndex += 1) {
      const rawLine = lines[lineIndex] ?? ''
      if (isSubsCommentLine(rawLine)) continue
      const lineText = rawLine.trim()
      if (lineText !== '') candidates.push({ lineIndex, lineText })
    }

    const sourceLines = candidates.filter((line) => hasHan(line.lineText))
    const key = docsTimestampKey(lines[tsIndex] ?? '')
    const occurrence = baselineOccurrences.get(key) ?? 0
    baselineOccurrences.set(key, occurrence + 1)
    const insideMarkedRange = checkedTimestampIndices.has(tsIndex)
    const originalTargetLines = baselineTargetLines.get(key)?.[occurrence] ?? []
    const targetLines = findAddedEnglishLines(candidates, originalTargetLines)
    if (sourceLines.length === 0) return []
    const timecodes = lines[tsIndex]?.match(/\d{2}:\d{2}:\d{2}:\d{2}/g) ?? []
    const startFrames = parseTimecodeToFrames(timecodes[0] ?? '') ?? undefined
    const endFrames = parseTimecodeToFrames(timecodes[1] ?? '') ?? undefined

    return [{
      lineIndex: sourceLines[0].lineIndex,
      lineIndexEnd: candidates.at(-1)?.lineIndex ?? sourceLines[0].lineIndex,
      translation: targetLines.map((line) => line.lineText).join(' '),
      blockType: 'super' as const,
      sourceText: sourceLines.map((line) => line.lineText).join(' '),
      sourceLines,
      targetLines,
      tsIndex,
      startFrames,
      endFrames,
      skipTranslation: !insideMarkedRange,
    }]
  })
}

export function parseText(text: string): Segment[] {
  const lines = text.split('\n')
  const segments: Segment[] = []
  let skipReferenceBlockAfterUrl = false

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? ''
    const trimmed = raw.trim()

    if (/^(?:XXX|\d{1,2}:\d{2}(?::\d{2})?)$/i.test(trimmed)) continue

    if (isReferenceUrlLine(trimmed)) {
      skipReferenceBlockAfterUrl = true
      continue
    }
    if (isSubsCommentLine(raw)) continue

    if (skipReferenceBlockAfterUrl) {
      if (trimmed === '') {
        skipReferenceBlockAfterUrl = false
      }
      continue
    }

    if (TSV_RE.test(raw)) continue
    if (!isEnglishLikeLine(raw)) continue

    const cleaned = stripSuppressionMarker(raw)
    segments.push({
      lineIndex: i,
      lineIndexEnd: i,
      translation: cleaned.text,
      rawTranslation: raw,
      suppressCps: cleaned.hasMarker,
      suppressSuggestions: cleaned.hasMarker,
      targetLines: [{ lineIndex: i, lineText: cleaned.text, rawLineText: raw }],
      rawTargetLines: [{ lineIndex: i, lineText: raw }],
    })
  }

  return segments
}

export function parseNews(text: string): Segment[] {
  const lines = text.split('\n')
  const segments: Segment[] = []

  let sourceBuffer: CandidateLine[] = []
  let targetBuffer: CandidateLine[] = []
  let currentBlock: Segment['blockType'] | null = null
  let currentSkipTranslation = false
  let currentMarker: NewsMarker | undefined
  let pendingVoMarker: NewsMarker | undefined
  let inComment = false
  let inSuperComment = false
  let inReportComment = false
  let skipReportTail = false
  let inSuperPeopleSection = false
  let superPeopleBuffer: CandidateLine[] = []
  let superActive = false
  let skipNextNonEmptyAfterUrl = false
  let pendingSuperDuration: { seconds: number; lineIndex: number } | undefined
  let currentSuperDuration: { seconds: number; lineIndex: number } | undefined

  const flush = () => {
    if (!currentBlock || (sourceBuffer.length === 0 && targetBuffer.length === 0)) {
      sourceBuffer = []
      targetBuffer = []
      currentBlock = null
      return
    }

    const anchorLines = targetBuffer.length > 0 ? targetBuffer : sourceBuffer
    const lineIndex = anchorLines[0].lineIndex
    const lineIndexEnd = anchorLines[anchorLines.length - 1].lineIndex
    const cleanedTargetBuffer = cleanTranslationLines(targetBuffer)
    const rawTranslation = targetBuffer.map((line) => line.lineText.trim()).join(' ')
    const suppressSuggestions = hasSuppressionMarker(rawTranslation)
    segments.push({
      lineIndex,
      lineIndexEnd,
      marker: currentMarker,
      translation: cleanedTargetBuffer.map((line) => line.lineText.trim()).join(' '),
      rawTranslation,
      suppressCps: suppressSuggestions,
      suppressSuggestions,
      sourceText: sourceBuffer.map((line) => line.lineText.trim()).join(' '),
      sourceLines: sourceBuffer,
      targetLines: cleanedTargetBuffer,
      rawTargetLines: targetBuffer,
      blockType: currentBlock,
      skipTranslation: currentSkipTranslation,
      ...(currentBlock === 'super' && currentSuperDuration
        ? {
            tsIndex: currentSuperDuration.lineIndex,
            startFrames: 0,
            endFrames: currentSuperDuration.seconds * FPS,
          }
        : {}),
      ...(currentBlock === 'vo' && currentMarker?.endTime != null
        ? {
            tsIndex: currentMarker.lineIndex,
            startFrames: newsTimecodeToSeconds(currentMarker.time!) * FPS,
            endFrames: newsTimecodeToSeconds(currentMarker.endTime) * FPS,
          }
        : {}),
    })
    sourceBuffer = []
    targetBuffer = []
    currentBlock = null
    currentSkipTranslation = false
    currentMarker = undefined
    currentSuperDuration = undefined
  }

  const flushSuperPeople = () => {
    if (superPeopleBuffer.length === 0) return

    const first = superPeopleBuffer[0]
    const last = superPeopleBuffer[superPeopleBuffer.length - 1]
    const entry = parseSuperPersonEntry(superPeopleBuffer)
    const cleanedSuperPeopleBuffer = cleanTranslationLines(superPeopleBuffer)
    const rawTranslation = superPeopleBuffer.map((line) => line.lineText.trim()).join(' ')
    const suppressSuggestions = hasSuppressionMarker(rawTranslation)

    segments.push({
      lineIndex: first.lineIndex,
      lineIndexEnd: last.lineIndex,
      translation: cleanedSuperPeopleBuffer.map((line) => line.lineText.trim()).join(' '),
      rawTranslation,
      suppressCps: suppressSuggestions,
      suppressSuggestions,
      blockType: 'people',
      targetLines: cleanedSuperPeopleBuffer,
      rawTargetLines: [...superPeopleBuffer],
      superPerson: entry,
    })

    superPeopleBuffer = []
  }

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]
    const trimmed = raw.trim()

    const generatedSeconds = trimmed.match(/^\(\s*(\d{1,3})\s*s\s*\)$/i)
    const stationNamedSeconds = trimmed.match(
      /^[（(]\s*(\d{1,3})\s*[，,]\s*[^）)]+[）)]$/
    )
    const stationTrailingNameSeconds = trimmed.match(
      /^[（(]\s*(\d{1,3})\s*[）)]\s*\S.*$/
    )
    const stationWhitespaceNamedSeconds = trimmed.match(
      /^[（(]\s*(\d{1,3})\s+[^）)]+[）)]$/
    )
    const stationUnitNamedSeconds = trimmed.match(
      /^[（(]\s*(\d{1,3})\s*(?:秒|s)\s+[^）)]+[）)](?:\s*\d+)?$/i
    )
    const parenthesizedSeconds = trimmed.match(/^[（(]\s*(\d{1,3})\s*[）)]$/)
    const stationSeconds =
      stationNamedSeconds ??
      stationTrailingNameSeconds ??
      stationUnitNamedSeconds ??
      stationWhitespaceNamedSeconds ??
      parenthesizedSeconds
    const plainSeconds = trimmed.match(/^(\d{1,3})$/)
    if (!inComment && generatedSeconds) {
      const seconds = Number(generatedSeconds[1])
      if (
        seconds > 0 &&
        currentBlock === 'super' &&
        targetBuffer.length > 0
      ) {
        currentSuperDuration = { seconds, lineIndex: i }
        flush()
      }
      superActive = false
      continue
    }
    if (!inComment && stationSeconds) {
      flush()
      const seconds = Number(stationSeconds[1])
      if (seconds > 0) pendingSuperDuration = { seconds, lineIndex: i }
      superActive = false
      continue
    }
    if (
      !inComment &&
      plainSeconds &&
      currentBlock === 'super' &&
      targetBuffer.length > 0
    ) {
      const seconds = Number(plainSeconds[1])
      if (seconds > 0) {
        currentSuperDuration = { seconds, lineIndex: i }
        flush()
      }
      superActive = false
      continue
    }

    if (isReferenceUrlLine(trimmed)) {
      skipNextNonEmptyAfterUrl = true
      continue
    }

    if (skipNextNonEmptyAfterUrl && trimmed !== '') {
      skipNextNonEmptyAfterUrl = false
      continue
    }

    if (trimmed === 'PEOPLE:') {
      flush()
      inSuperPeopleSection = true
      superActive = false
      continue
    }

    if (inSuperPeopleSection) {
      if (trimmed === '') {
        flushSuperPeople()
        continue
      }

      const parsedMarker = parseNewsMarker(trimmed, i)
      if (parsedMarker) {
        flushSuperPeople()
        inSuperPeopleSection = false
        pendingVoMarker = parsedMarker
        continue
      }

      superPeopleBuffer.push({ lineIndex: i, lineText: raw })
      continue
    }

    if (skipReportTail) {
      continue
    }

    const isSuperStart = trimmed.startsWith('/*SUPER')
    const isReportStart = trimmed.startsWith('/*REPORT')
    const isCommentStart = trimmed.startsWith('/*')
    const isCommentEnd = trimmed.includes('*/')

    if (isCommentStart) {
      flush()
      if (isSuperStart) {
        pendingVoMarker = undefined
        currentSuperDuration = pendingSuperDuration
        pendingSuperDuration = undefined
      }
      inComment = true
      inSuperComment = isSuperStart
      inReportComment = isReportStart
      if (isCommentEnd) {
        inComment = false
        if (inSuperComment) superActive = true
        if (inReportComment) skipReportTail = true
        inSuperComment = false
        inReportComment = false
      }
      continue
    }

    if (inComment) {
      if (inSuperComment && isNewsSourceLine(raw)) {
        currentBlock = 'super'
        sourceBuffer.push({ lineIndex: i, lineText: raw.trim() })
      }
      if (isCommentEnd) {
        inComment = false
        if (inSuperComment) superActive = true
        if (inReportComment) skipReportTail = true
        inSuperComment = false
        inReportComment = false
      }
      continue
    }

    if (trimmed === '') {
      const hasSourceWithoutTarget =
        currentBlock != null && sourceBuffer.length > 0 && targetBuffer.length === 0
      if (hasSourceWithoutTarget) {
        const next = nextNonEmptyLine(lines, i + 1)
        if (next) {
        const nextIsTargetText =
            isNewsTranslationLine(next.raw, currentBlock === 'super') &&
            !isNewsStructureLine(next.trimmed)
          const nextIsSourceParagraph =
            currentBlock === 'vo' && isNewsSourceLine(next.raw)
          const nextIsSkipMarker = currentBlock != null && next.trimmed === '~'
          if (nextIsTargetText || nextIsSourceParagraph || nextIsSkipMarker) {
            continue
          }
        }
      }

      flush()
      superActive = false
      continue
    }

    if (isInlineNewsMarker(trimmed)) {
      continue
    }

    const parsedMarker = parseNewsMarker(trimmed, i)
    if (parsedMarker) {
      flush()
      pendingVoMarker = parsedMarker
      superActive = false
      continue
    }

    if (
      trimmed.startsWith('*/') &&
      (currentBlock === 'super' ||
        (currentBlock === 'vo' && nextNonEmptyLine(lines, i + 1)?.trimmed === '~')) &&
      sourceBuffer.length > 0 &&
      targetBuffer.length === 0
    ) {
      superActive = currentBlock === 'super'
      continue
    }

    if (isNewsStructureLine(trimmed)) {
      flush()
      superActive = false
      continue
    }

    if (looksLikeNamedSuperLabel(trimmed)) {
      if (currentBlock && currentBlock !== 'super') flush()
      currentBlock = 'super'
      superActive = true
      pendingVoMarker = undefined
      sourceBuffer.push({ lineIndex: i, lineText: trimmed })
      continue
    }

    if (isNewsTranslationLine(raw, superActive)) {
      const blockType: Segment['blockType'] = superActive ? 'super' : 'vo'
      if (currentBlock && currentBlock !== blockType) {
        flush()
      }

      if (!currentBlock) {
        if (blockType === 'vo') {
          currentMarker = pendingVoMarker
          pendingVoMarker = undefined
        }
      }
      currentBlock = blockType
      targetBuffer.push({ lineIndex: i, lineText: raw })
      continue
    }

    if (isNewsSourceLine(raw)) {
      const blockType: Segment['blockType'] = superActive ? 'super' : 'vo'
      if (targetBuffer.length > 0 || (currentBlock && currentBlock !== blockType)) {
        flush()
      }

      if (!currentBlock) {
        if (blockType === 'vo') {
          currentMarker = pendingVoMarker
          pendingVoMarker = undefined
        }
      }
      currentBlock = blockType
      sourceBuffer.push({ lineIndex: i, lineText: raw.trim() })
      continue
    }

    if (
      currentBlock === 'vo' &&
      sourceBuffer.length > 0 &&
      targetBuffer.length === 0 &&
      isParentheticalNoteLine(trimmed)
    ) {
      continue
    }

    if (
      trimmed === '~' &&
      currentBlock != null &&
      sourceBuffer.length > 0 &&
      targetBuffer.length === 0
    ) {
      currentSkipTranslation = true
      flush()
      superActive = false
      continue
    }

    if (!isNewsTranslationLine(raw, superActive)) {
      flush()
      superActive = false
      continue
    }
  }

  if (inSuperPeopleSection) flushSuperPeople()
  flush()

  return segments
}

function isNewsTranslationLine(text: string, allowParenthesized: boolean): boolean {
  if (isEnglishLikeLine(text)) return true
  if (!allowParenthesized) return false
  const trimmed = text.trim()
  const leadingNote = trimmed.match(/^(?:\([^)]*\)|（[^）]*）)\s*(.+)$/)
  if (leadingNote) return isEnglishLikeLine(leadingNote[1] ?? '')

  const asciiWrapped = trimmed.startsWith('(') && trimmed.endsWith(')')
  const fullWidthWrapped = trimmed.startsWith('（') && trimmed.endsWith('）')
  const opensMultilineQuestion = /^[(（][^）)]+$/.test(trimmed)
  if (!asciiWrapped && !fullWidthWrapped && !opensMultilineQuestion) return false
  const inner = trimmed.slice(1, opensMultilineQuestion ? undefined : -1).trim()
  return inner !== '' && isEnglishLikeLine(inner)
}

function looksLikeNamedSuperLabel(text: string): boolean {
  if (!text.endsWith('//')) return false
  const label = text.slice(0, -2).trim().replace('│', '｜')
  const separatorIndex = Math.max(label.indexOf('｜'), label.indexOf('|'))
  if (separatorIndex < 1) return false
  return label.slice(separatorIndex + 1).trim() !== ''
}

function isParentheticalNoteLine(trimmedText: string): boolean {
  const asciiWrapped = trimmedText.startsWith('(') && trimmedText.endsWith(')')
  const fullWidthWrapped = trimmedText.startsWith('（') && trimmedText.endsWith('）')
  if (!asciiWrapped && !fullWidthWrapped) return false

  const inner = trimmedText.slice(1, -1).trim()
  if (inner === '') return false
  return !isEnglishLikeLine(inner)
}

function parseSuperPersonEntry(lines: CandidateLine[]): SuperPersonEntry {
  const [zhLine, ...englishLines] = lines.map((line) => line.lineText.trim())
  const [zhTitle = '', zhName = ''] = zhLine.split('|').map((part) => part.trim())
  let enName = ''
  let enTitle = ''
  let organization: string | undefined

  if (englishLines.length >= 2) {
    enName = englishLines[0] ?? ''
    enTitle = englishLines[1] ?? ''
    organization = englishLines.slice(2).join(' ').trim() || undefined
  } else if (englishLines.length === 1) {
    const loneLine = englishLines[0] ?? ''
    if (looksLikeSuperPersonName(loneLine)) {
      enName = loneLine
    } else {
      enTitle = loneLine
    }
  }

  return {
    zhTitle,
    zhName,
    enName,
    enTitle,
    organization,
  }
}

function looksLikeSuperPersonName(text: string): boolean {
  const words = text.match(/[A-Za-z][A-Za-z.'-]*/g) ?? []
  if (words.length === 0 || words.length > 4) return false

  return words.every(
    (word) =>
      /^[A-Z][a-z.'-]*$/.test(word) ||
      /^[A-Z]{2,}$/.test(word) ||
      /^(?:Dr|Mr|Mrs|Ms)\.?$/.test(word)
  )
}

function isNewsLabel(text: string): boolean {
  return /^[A-Z]{2,5}:$/.test(text)
}

function isNewsStructureLine(text: string): boolean {
  if (isNewsLabel(text)) return true
  if (/^[<>]+$/.test(text)) return true
  if (/^\d+\s*\([^)]*[A-Za-z][^)]*\)(?:\s*\([^)]*\))*$/.test(text)) return true
  return false
}

function isInlineNewsMarker(text: string): boolean {
  return /^NS:?$/i.test(text)
}

function isReferenceUrlLine(trimmed: string): boolean {
  return /^(https?:\/\/|www\.)\S+$/i.test(trimmed)
}

function parseNewsMarker(text: string, lineIndex: number): NewsMarker | null {
  const bareRange = /^([0-9]{4})[-–]([0-9]{4})$/.exec(text)
  if (bareRange) {
    return {
      raw: text,
      lineIndex,
      index: null,
      time: Number(bareRange[1]),
      endTime: Number(bareRange[2]),
      valid: true,
    }
  }

  if (!/^\S+_\S+$/.test(text)) return null

  const match = /^(\d+)_([0-9]{4})(?:[-–]([0-9]{4}))?$/.exec(text)
  if (!match) {
    return {
      raw: text,
      lineIndex,
      index: null,
      time: null,
      endTime: null,
      valid: false,
    }
  }

  return {
    raw: text,
    lineIndex,
    index: Number(match[1]),
    time: Number(match[2]),
    endTime: match[3] == null ? null : Number(match[3]),
    valid: true,
  }
}

function newsTimecodeToSeconds(timecode: number): number {
  const padded = String(timecode).padStart(4, '0')
  return Number(padded.slice(0, -2)) * 60 + Number(padded.slice(-2))
}

function isNewsSourceLine(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed === '') return false
  if (
    trimmed.startsWith('(') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('（') ||
    trimmed.startsWith('［')
  ) {
    return false
  }
  if (trimmed.startsWith('/*') || trimmed === '*/') return false
  if (isNewsStructureLine(trimmed)) return false

  const cjkRe = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/
  return cjkRe.test(trimmed)
}

export function isEnglishLikeLine(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed === '') return false
  if (TSV_RE.test(trimmed)) return false
  if (
    trimmed.startsWith('(') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('（') ||
    trimmed.startsWith('［')
  ) {
    return false
  }
  if (trimmed.startsWith('/*')) return false

  const cjkRe = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/
  if (cjkRe.test(text)) return false

  const letters = text.match(/[A-Za-z]/g)
  return (letters?.length ?? 0) >= 3
}

function nextNonEmptyLine(
  lines: string[],
  startIndex: number
): { raw: string; trimmed: string } | null {
  for (let i = startIndex; i < lines.length; i += 1) {
    const raw = lines[i] ?? ''
    const trimmed = raw.trim()
    if (trimmed === '') continue
    return { raw, trimmed }
  }

  return null
}
