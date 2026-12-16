import type { Rule, NumberStyleMetric, RuleCtx } from './types'

import {
  type LineSource,
  type ParseBlockOptions,
  parseBlockAt,
} from '../shared/tsvRuns'
import { createDoubleQuoteSpanTracker } from '../shared/doubleQuoteSpan'
import type { SegmentCtx, SegmentRule } from './segments'

const SMALL: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
}

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
}

const SCALES: Record<string, number> = {
  hundred: 100,
  thousand: 1000,
  million: 1000000,
  billion: 1000000000,
  trillion: 1000000000000,
}

const DECADE_WORDS: Record<string, number> = {
  twenties: 20,
  thirties: 30,
  forties: 40,
  fifties: 50,
  sixties: 60,
  seventies: 70,
  eighties: 80,
  nineties: 90,
}

const WORD_LIST = [
  ...Object.keys(SMALL),
  ...Object.keys(TENS),
  ...Object.keys(SCALES),
  'and',
].join('|')
const NUMBER_WORD_LIST = [
  ...Object.keys(SMALL),
  ...Object.keys(TENS),
  ...Object.keys(SCALES),
].join('|')

const DECADE_WORD_RE = new RegExp(`\\b(?:${Object.keys(DECADE_WORDS).join('|')})\\b`, 'gi')
const DIGIT_TOKEN_RE_SOURCE = '\\b\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?\\b|\\b\\d+(?:\\.\\d+)?\\b'
const WORD_NUMBER_TOKEN_RE_SOURCE =
  `\\b(?:${NUMBER_WORD_LIST})(?:[\\s-]+(?:${WORD_LIST}))*\\b`
const NUMBER_TOKEN_RE_SOURCE =
  `(?:${DIGIT_TOKEN_RE_SOURCE}|(?:${WORD_LIST})(?:[\\s-]+(?:${WORD_LIST}))*)`
const COORDINATED_NUMBER_LIST_RE = new RegExp(
  `\\b${NUMBER_TOKEN_RE_SOURCE}(?:\\s*,\\s*${NUMBER_TOKEN_RE_SOURCE})*(?:\\s*,?\\s+(?:and|or)\\s+${NUMBER_TOKEN_RE_SOURCE})\\s+[A-Za-z]+\\b`,
  'gi'
)
const DIGIT_COUNT_ITEM_RE_SOURCE =
  `(?:${DIGIT_TOKEN_RE_SOURCE})\\s+[A-Za-z]+(?:-[A-Za-z]+)*`
const COORDINATED_DIGIT_COUNT_LIST_RE = new RegExp(
  `\\b${DIGIT_COUNT_ITEM_RE_SOURCE}(?:\\s*,\\s*${DIGIT_COUNT_ITEM_RE_SOURCE})*\\s*,?\\s+(?:and|or)\\s+${DIGIT_COUNT_ITEM_RE_SOURCE}\\b`,
  'gi'
)
const MEASUREMENT_UNIT_RE_SOURCE =
  'millimeters?|centimeters?|meters?|kilometers?|inches?|feet|foot|yards?|miles?|grams?|kilograms?|pounds?|tons?|liters?|litres?'
const HYPHENATED_DIMENSION_RE = new RegExp(
  `\\b\\d+(?:\\.\\d+)?(?:-by-\\d+(?:\\.\\d+)?)+-(?:${MEASUREMENT_UNIT_RE_SOURCE})\\b`,
  'gi'
)

function isSpace(ch: string) {
  return ch === ' ' || ch === '\t'
}

function isQuote(ch: string) {
  return ch === '"' || ch === "'"
}

function isOpening(ch: string) {
  return ch === '(' || ch === '[' || ch === '{'
}

function isClosing(ch: string) {
  return ch === '"' || ch === "'" || ch === ')' || ch === ']' || ch === '}'
}

function isSentenceEnd(ch: string) {
  return ch === '.' || ch === '!' || ch === '?'
}

function isLineStart(text: string, index: number, allowLeadingDoubleQuote = true) {
  let i = 0
  let sawLeadingQuote = false
  while (i < index) {
    const ch = text[i]
    if (isSpace(ch) || isOpening(ch)) {
      i += 1
      continue
    }
    if (isQuote(ch)) {
      if (ch === '"' && !allowLeadingDoubleQuote) return false
      if (sawLeadingQuote) return false
      sawLeadingQuote = true
      i += 1
      continue
    }
    return false
  }
  return true
}

function isSentenceStart(
  text: string,
  index: number,
  allowLeadingDoubleQuote = true
) {
  if (isLineStart(text, index, allowLeadingDoubleQuote)) return true

  let i = index - 1
  while (i >= 0 && isSpace(text[i])) i -= 1
  while (i >= 0 && isClosing(text[i])) i -= 1
  return i >= 0 && isSentenceEnd(text[i])
}

function continuesPreviousSentence(text?: string) {
  const trimmed = text?.trim()
  if (!trimmed) return false
  return !/[.!?]["')\]]*\s*$/.test(trimmed)
}

function isTimeToken(text: string, index: number, length: number) {
  const before = index - 1 >= 0 ? text[index - 1] : ''
  const after = index + length < text.length ? text[index + length] : ''
  return before === ':' || after === ':'
}

function isSlashLinkedNumericToken(text: string, index: number, length: number) {
  const prefix = text.slice(0, index)
  const suffix = text.slice(index + length)
  return (
    /\d(?:\.\d+)?\s*\/\s*$/.test(prefix) ||
    /^\s*\/\s*\d+(?:\.\d+)?\b/.test(suffix)
  )
}

function isCalendarYearToken(rawToken: string, value: number) {
  return /^\d{4}$/.test(rawToken) && value >= 1000 && value <= 2999
}

function isCalendarDayToken(text: string, index: number, value: number) {
  if (value < 1 || value > 31) return false
  const prefix = text.slice(0, index)
  return /(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+$/i.test(
    prefix
  )
}

function isAgeAdjective(text: string, index: number, length: number) {
  const tail = text.slice(index + length).toLowerCase()
  return /^(?:\s*-|\s+)year(?:-|\s+)old\b/.test(tail)
}

function isHyphenatedMeasurementAdjective(
  text: string,
  index: number,
  length: number
) {
  const tail = text.slice(index + length)
  return new RegExp(
    `^-(?:${MEASUREMENT_UNIT_RE_SOURCE})-[A-Za-z]+\\b`,
    'i'
  ).test(
    tail
  )
}

function isPercentToken(text: string, index: number, length: number) {
  const tail = text.slice(index + length)
  return /^\s*(%|percent\b)/i.test(tail)
}

function isLargeScaleQuantityToken(text: string, index: number, length: number) {
  const tail = text.slice(index + length)
  return /^\s+(?:million|billion|trillion)\b/i.test(tail)
}

function isAmPmToken(text: string, index: number, length: number) {
  const tail = text.slice(index + length)
  return /^\s*(?:a\.m\.(?!\w)|p\.m\.(?!\w)|am\b|pm\b)/i.test(tail)
}

function startsWithAmPmTime(text: string) {
  return /^\s*\d+(?:\.\d+)?\s*(?:a\.m\.(?!\w)|p\.m\.(?!\w)|am\b|pm\b)/i.test(text)
}

function isTemperatureUnitToken(text: string, index: number, length: number) {
  const tail = text.slice(index + length)
  return /^\s*(?:°\s*[cf]\b|degrees?\s+(?:celsius|fahrenheit)\b|celsius\b|fahrenheit\b)/i.test(
    tail
  )
}

function isNonRoundCommaNumberAtSentenceStart(
  text: string,
  index: number,
  rawToken: string,
  allowLeadingDoubleQuote = true
) {
  if (!rawToken.includes(',')) return false
  if (!isSentenceStart(text, index, allowLeadingDoubleQuote)) return false

  const normalized = rawToken.replace(/,/g, '')
  const value = Number.parseInt(normalized, 10)
  if (!Number.isFinite(value)) return false

  return value % 1000 !== 0
}

function isCurrencyToken(text: string, index: number) {
  const prefix = text.slice(0, index)
  const window = prefix.slice(Math.max(0, prefix.length - 12))
  if (
    /\b(?:NT|US|HK|SG|AUD|CAD|USD|HKD|TWD|JPY|RMB|CNY|EUR|GBP)\s*\$\s*$/i.test(
      window
    )
  ) {
    return true
  }
  return /\$\s*$/.test(window)
}

function isLabeledNumberToken(text: string, index: number) {
  const prefix = text.slice(0, index)
  return /\b(?:category|grade|level|stage|ward|no\.)\s+$/i.test(prefix)
}

function isEarthquakeMagnitudeToken(text: string, index: number) {
  const prefix = text.slice(0, index)
  return /\bmagnitude(?:\s+of)?\s+$/i.test(prefix)
}

function isDigitRangeToken(text: string, index: number, length: number) {
  const prefix = text.slice(0, index)
  const suffix = text.slice(index + length)
  if (
    /\b\d+(?:\.\d+)?\s*(?:to|[-–—])\s*(?:about\s+|approximately\s+)?$/i.test(
      prefix
    ) ||
    /^\s*(?:to|[-–—])\s*\d+\b/i.test(suffix)
  ) {
    return true
  }

  const currentValue = Number(text.slice(index, index + length).replace(/,/g, ''))
  const followingEndpoint = suffix.match(
    /^\s+[A-Za-z]+(?:-[A-Za-z]+)*\s+to\s+(?:about\s+|approximately\s+)?(\d+(?:\.\d+)?)\b/i
  )
  if (followingEndpoint) {
    return Math.max(currentValue, Number(followingEndpoint[1])) >= 10
  }

  const precedingEndpoint = prefix.match(
    /\b(\d+(?:\.\d+)?)\s+[A-Za-z]+(?:-[A-Za-z]+)*\s+to\s*$/i
  )
  if (precedingEndpoint) {
    return Math.max(Number(precedingEndpoint[1]), currentValue) >= 10
  }

  return false
}

function isStatisticalRatioToken(text: string, index: number, length: number) {
  const prefix = text.slice(0, index)
  const suffix = text.slice(index + length)
  return /\bin(?:\s+a)?\s+$/i.test(prefix) || /^\s+in\b/i.test(suffix)
}

function parseNumberWords(rawToken: string): number | null {
  const parts = rawToken
    .toLowerCase()
    .split(/[\s-]+/)
    .filter((part) => part !== '' && part !== 'and')
  if (parts.length === 0) return null

  let total = 0
  let current = 0
  let sawNumericWord = false
  let sawTensOrScale = false

  for (const part of parts) {
    const small = SMALL[part]
    if (small != null) {
      current += small
      sawNumericWord = true
      continue
    }

    const tens = TENS[part]
    if (tens != null) {
      current += tens
      sawNumericWord = true
      sawTensOrScale = true
      continue
    }

    const scale = SCALES[part]
    if (scale != null) {
      if (current === 0) return null
      current *= scale
      if (scale >= 1000) {
        total += current
        current = 0
      }
      sawNumericWord = true
      sawTensOrScale = true
      continue
    }

    return null
  }

  if (!sawNumericWord) return null
  if (parts.length > 1 && !sawTensOrScale) return null
  return total + current
}

function coordinatedListHasCompliantNumber(
  text: string,
  start: number,
  end: number
) {
  const numberRe = new RegExp(
    `(?:${DIGIT_TOKEN_RE_SOURCE}|${WORD_NUMBER_TOKEN_RE_SOURCE})`,
    'gi'
  )
  const spanText = text.slice(start, end)
  let match: RegExpExecArray | null = null

  while ((match = numberRe.exec(spanText))) {
    const rawToken = match[0]
    const index = start + match.index
    const sentenceStart = isSentenceStart(text, index)

    if (isAmPmToken(text, index, rawToken.length)) return true

    if (/^\d/.test(rawToken)) {
      if (rawToken.includes('.')) return true
      const value = Number.parseInt(rawToken.replace(/,/g, ''), 10)
      if (Number.isFinite(value) && value >= 10 && !sentenceStart) return true
      continue
    }

    const value = parseNumberWords(rawToken)
    if (value != null && (value <= 10 || sentenceStart)) return true
  }

  return false
}

function getCoordinatedNumberListSpans(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = []
  let match: RegExpExecArray | null = null

  while ((match = COORDINATED_NUMBER_LIST_RE.exec(text))) {
    const start = match.index
    const end = match.index + match[0].length
    if (coordinatedListHasCompliantNumber(text, start, end)) {
      spans.push({ start, end })
    }
  }

  while ((match = COORDINATED_DIGIT_COUNT_LIST_RE.exec(text))) {
    spans.push({ start: match.index, end: match.index + match[0].length })
  }

  return spans
}

function getHyphenatedDimensionSpans(
  text: string
): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = []
  let match: RegExpExecArray | null = null
  HYPHENATED_DIMENSION_RE.lastIndex = 0
  while ((match = HYPHENATED_DIMENSION_RE.exec(text))) {
    spans.push({ start: match.index, end: match.index + match[0].length })
  }
  return spans
}

function isWithinAnySpan(
  spans: Array<{ start: number; end: number }>,
  index: number,
  length: number
) {
  const end = index + length
  return spans.some((span) => index >= span.start && end <= span.end)
}

function getSentenceInitialWordNumberSequenceSpan(
  text: string,
  previousText?: string
): { start: number; end: number } | null {
  if (continuesPreviousSentence(previousText)) return null

  const sequenceRe = new RegExp(
    `^\\s*(?:["'([{]\\s*)?(${WORD_NUMBER_TOKEN_RE_SOURCE})(?:\\s*(?:,|to\\b|and\\b|or\\b|[-–—])\\s*(?:${WORD_NUMBER_TOKEN_RE_SOURCE}|${DIGIT_TOKEN_RE_SOURCE}))+`,
    'i'
  )
  const match = text.match(sequenceRe)
  if (!match || match.index == null) return null
  return { start: match.index, end: match.index + match[0].length }
}

function isSplitCoordinatedAmPmToken(
  text: string,
  index: number,
  length: number,
  nextText?: string
) {
  if (!nextText) return false

  const prefix = text.slice(0, index)
  const suffix = text.slice(index + length)

  if (!/\b(?:between|from)\s+$/i.test(prefix)) return false
  if (!/^\s*(?:and|or)\s*$/i.test(suffix)) return false

  return startsWithAmPmTime(nextText)
}

function getNextBlockTranslationText(
  ctx: RuleCtx,
  options: ParseBlockOptions
) {
  const src: LineSource = {
    lineCount: ctx.lines.length,
    getLine: (i) => ctx.lines[i] ?? '',
  }

  for (let i = ctx.lineIndex + 1; i < ctx.lines.length; i += 1) {
    const block = parseBlockAt(src, i, options)
    if (!block) continue
    return block.translationLines[0] ?? ''
  }

  return undefined
}

function getPreviousBlockTranslationText(
  ctx: RuleCtx,
  options: ParseBlockOptions
) {
  const src: LineSource = {
    lineCount: ctx.lines.length,
    getLine: (i) => ctx.lines[i] ?? '',
  }

  for (let i = ctx.lineIndex - 1; i >= 0; i -= 1) {
    const block = parseBlockAt(src, i, options)
    if (!block) continue
    return block.translationLines[block.translationLines.length - 1] ?? ''
  }

  return undefined
}

type NumberStyleRule = Rule & SegmentRule

function getTextAndAnchor(
  ctx: RuleCtx | SegmentCtx,
  options: ParseBlockOptions = {}
): { text: string; anchorIndex: number } | null {
  if ('segment' in ctx) {
    const text = ctx.segment.translation
    if (text.trim() === '') return null
    return { text, anchorIndex: ctx.segment.lineIndex }
  }

  const src: LineSource = {
    lineCount: ctx.lines.length,
    getLine: (i) => ctx.lines[i] ?? '',
  }

  const block = parseBlockAt(src, ctx.lineIndex, options)
  if (!block) return null

  const text = block.translation
  if (text.trim() === '') return null

  const anchorIndex = block.translationIndex ?? block.tsIndex
  return { text, anchorIndex }
}

function getPreviousDistinctTargetText(
  ctx: SegmentCtx,
  candidateIndex: number,
  currentText: string
): string | undefined {
  const normalizedCurrent = currentText.trim()
  const currentTargetLines = ctx.segment.targetLines ?? []

  for (let i = candidateIndex - 1; i >= 0; i -= 1) {
    const text = currentTargetLines[i]?.lineText
    if (text != null && text.trim() !== normalizedCurrent) return text
  }

  for (let segmentIndex = ctx.segmentIndex - 1; segmentIndex >= 0; segmentIndex -= 1) {
    const segment = ctx.segments[segmentIndex]
    const targetLines = segment?.targetLines ?? []
    for (let lineIndex = targetLines.length - 1; lineIndex >= 0; lineIndex -= 1) {
      const text = targetLines[lineIndex]?.lineText
      if (text != null && text.trim() !== normalizedCurrent) return text
    }
  }

  return undefined
}

function collectMetrics(
  text: string,
  anchorIndex: number,
  fullText?: string,
  allowLeadingDoubleQuote = true,
  nextText?: string,
  previousText?: string
): NumberStyleMetric[] {
  const metrics: NumberStyleMetric[] = []
  const coordinatedListSpans = getCoordinatedNumberListSpans(text)
  const hyphenatedDimensionSpans = getHyphenatedDimensionSpans(text)
  const sentenceInitialWordSequence =
    getSentenceInitialWordNumberSequenceSpan(text, previousText)

  const digitsRe = new RegExp(DIGIT_TOKEN_RE_SOURCE, 'g')
  let match: RegExpExecArray | null = null

  while ((match = digitsRe.exec(text))) {
    const rawToken = match[0]
    if (rawToken.includes('.')) continue
    const normalized = rawToken.replace(/,/g, '')
    const value = Number.parseInt(normalized, 10)
    if (!Number.isFinite(value)) continue
    if (
      sentenceInitialWordSequence &&
      match.index >= sentenceInitialWordSequence.start &&
      match.index + rawToken.length <= sentenceInitialWordSequence.end
    ) {
      metrics.push({
        type: 'NUMBER_STYLE',
        ruleCode: 'SMALL_NUMBER_AS_DIGITS',
        lineIndex: anchorIndex,
        index: match.index,
        value,
        found: 'digits',
        expected: 'words',
        token: rawToken,
        text: fullText,
      })
      continue
    }
    if (isCalendarYearToken(rawToken, value)) continue
    if (isCalendarDayToken(text, match.index, value)) continue
    if (isTimeToken(text, match.index, rawToken.length)) continue
    if (isSlashLinkedNumericToken(text, match.index, rawToken.length)) continue
    if (isAmPmToken(text, match.index, rawToken.length)) continue
    if (
      isSplitCoordinatedAmPmToken(
        text,
        match.index,
        rawToken.length,
        nextText
      )
    ) {
      continue
    }
    if (isAgeAdjective(text, match.index, rawToken.length)) continue
    if (
      isWithinAnySpan(
        hyphenatedDimensionSpans,
        match.index,
        rawToken.length
      )
    ) {
      continue
    }
    if (
      isHyphenatedMeasurementAdjective(
        text,
        match.index,
        rawToken.length
      )
    ) {
      continue
    }
    if (isDigitRangeToken(text, match.index, rawToken.length)) continue
    if (isWithinAnySpan(coordinatedListSpans, match.index, rawToken.length)) continue
    if (isStatisticalRatioToken(text, match.index, rawToken.length)) continue
    if (isPercentToken(text, match.index, rawToken.length)) continue
    if (isLargeScaleQuantityToken(text, match.index, rawToken.length)) continue
    if (isTemperatureUnitToken(text, match.index, rawToken.length)) continue
    if (isCurrencyToken(text, match.index)) continue
    if (isLabeledNumberToken(text, match.index)) continue
    if (isEarthquakeMagnitudeToken(text, match.index)) continue

    const sentenceStart = isSentenceStart(
      text,
      match.index,
      allowLeadingDoubleQuote
    )
    const continuedFromPreviousLine = sentenceStart && continuesPreviousSentence(previousText)

    if (
      isNonRoundCommaNumberAtSentenceStart(
        text,
        match.index,
        rawToken,
        allowLeadingDoubleQuote
      )
    ) {
      continue
    }

    if (value <= 10 || (sentenceStart && !continuedFromPreviousLine)) {
      metrics.push({
        type: 'NUMBER_STYLE',
        ruleCode: 'SMALL_NUMBER_AS_DIGITS',
        lineIndex: anchorIndex,
        index: match.index,
        value,
        found: 'digits',
        expected: 'words',
        token: rawToken,
        text: fullText,
      })
    }
  }

  while ((match = DECADE_WORD_RE.exec(text))) {
    const decadeWord = match[0].toLowerCase()
    const value = DECADE_WORDS[decadeWord]
    if (value == null) continue

    metrics.push({
      type: 'NUMBER_STYLE',
      ruleCode: 'DECADE_WORD_AS_TEXT',
      lineIndex: anchorIndex,
      index: match.index,
      value,
      found: 'words',
      expected: 'digits',
      token: match[0],
      text: fullText,
    })
  }

  const wordNumberRe = new RegExp(WORD_NUMBER_TOKEN_RE_SOURCE, 'gi')
  while ((match = wordNumberRe.exec(text))) {
    const rawToken = match[0]
    const value = parseNumberWords(rawToken)
    if (value == null || value <= 10) continue
    if (
      sentenceInitialWordSequence &&
      match.index >= sentenceInitialWordSequence.start &&
      match.index + rawToken.length <= sentenceInitialWordSequence.end
    ) {
      continue
    }
    if (isAgeAdjective(text, match.index, rawToken.length)) continue
    if (isWithinAnySpan(coordinatedListSpans, match.index, rawToken.length)) continue
    if (isStatisticalRatioToken(text, match.index, rawToken.length)) continue
    if (isPercentToken(text, match.index, rawToken.length)) continue
    if (isTemperatureUnitToken(text, match.index, rawToken.length)) continue
    if (isSentenceStart(text, match.index, allowLeadingDoubleQuote)) continue

    metrics.push({
      type: 'NUMBER_STYLE',
      ruleCode: 'LARGE_NUMBER_AS_WORDS',
      lineIndex: anchorIndex,
      index: match.index,
      value,
      found: 'words',
      expected: 'digits',
      token: rawToken,
      text: fullText,
    })
  }

  return metrics
}

export function numberStyleRule(
  options: ParseBlockOptions = {}
): NumberStyleRule {
  const quoteTracker = createDoubleQuoteSpanTracker()

  return ((ctx: RuleCtx | SegmentCtx) => {
    if ('segment' in ctx && ctx.segment.targetLines) {
      if (ctx.segment.suppressSuggestions) return []
      const candidates = ctx.segment.targetLines
      if (candidates.length === 0) return []
      return candidates.flatMap((candidate, candidateIndex) => {
        if (ctx.segment.blockType === 'people' && candidate.lineIndex === ctx.segment.lineIndex) {
          return []
        }
        const quoteInfo = quoteTracker.inspect(candidate.lineText)
        const previousCandidateText = getPreviousDistinctTargetText(
          ctx,
          candidateIndex,
          candidate.lineText
        )
        const nextCandidateText =
          candidates[candidateIndex + 1]?.lineText ??
          ctx.segments[ctx.segmentIndex + 1]?.targetLines?.[0]?.lineText
        return collectMetrics(
          candidate.lineText,
          candidate.lineIndex,
          candidate.lineText,
          !quoteInfo.leadingQuoteIsContinuation,
          nextCandidateText,
          previousCandidateText
        )
      })
    }

    const extracted = getTextAndAnchor(ctx, options)
    if (!extracted) return []

    const quoteInfo = quoteTracker.inspect(extracted.text)
    const nextText = 'segment' in ctx ? undefined : getNextBlockTranslationText(ctx, options)
    const previousText =
      'segment' in ctx ? undefined : getPreviousBlockTranslationText(ctx, options)
    return collectMetrics(
      extracted.text,
      extracted.anchorIndex,
      extracted.text,
      !quoteInfo.leadingQuoteIsContinuation,
      nextText,
      previousText
    )
  }) as NumberStyleRule
}
