import type { SegmentCtx, SegmentRule } from './segments'
import type { Metric } from './types'

export type SuperPeopleRuleCode =
  | 'NAME_TITLE_ORDER'
  | 'TITLE_CAPITALIZATION_INCONSISTENT'
  | 'MISSING_EN_NAME'
  | 'MISSING_EN_TITLE'

export type SuperPeopleMetric = {
  type: 'PEOPLE'
  lineIndex: number
  ruleCode: SuperPeopleRuleCode
  text: string
  severity?: 'error' | 'warn'
}

function getWordTokens(text: string): string[] {
  return text.match(/[A-Za-z][A-Za-z.'-]*/g) ?? []
}

const TITLE_CASE_MINOR_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
])

function looksLikeName(text: string): boolean {
  const words = getWordTokens(text)
  if (words.length < 2 || words.length > 4) return false

  return words.every(
    (word) =>
      /^[A-Z][a-z.'-]*$/.test(word) ||
      /^[A-Z][a-z.'’]*(?:-[A-Z][a-z.'’]*)+$/.test(word) ||
      /^[A-Z]{2,}$/.test(word) ||
      /^(?:Dr|Mr|Mrs|Ms)\.?$/.test(word)
  )
}

function isSentenceCase(text: string): boolean {
  const normalizedText = text.trim().replace(/\s+/g, ' ')
  // A named village can retain its capitalization in a sentence-case role.
  const roleText = normalizedText.replace(
    /\bfrom (?:\p{Lu}[\p{L}'’-]* )+Village$/u,
    'from'
  )
  const words = getWordTokens(roleText)
  if (words.length === 0) return true
  if (!/^[A-Z]/.test(words[0]!)) return false

  let reachedLowercaseRole = false
  for (const word of words.slice(1)) {
    const startsUppercase = /^[A-Z]/.test(word)
    if (startsUppercase && reachedLowercaseRole) return false
    if (!startsUppercase) reachedLowercaseRole = true
  }
  return true
}

function isTitleCase(text: string): boolean {
  const words = getWordTokens(text.trim().replace(/\s+/g, ' '))
  if (words.length === 0) return true

  return words.every((word, index) => {
    if (index > 0 && TITLE_CASE_MINOR_WORDS.has(word)) return true
    return /^[A-Z](?:[A-Za-z.'-]*)$/.test(word)
  })
}

export function superPeopleRule(): SegmentRule {
  return ((ctx: SegmentCtx) => {
    const { segment } = ctx
    if (segment.blockType !== 'people' || !segment.superPerson) return []

    const metrics: Metric[] = []
    const { enName, enTitle } = segment.superPerson
    const entryLines = segment.targetLines ?? []
    const enNameLineIndex = entryLines[1]?.lineIndex ?? segment.lineIndex
    const enTitleLineIndex = entryLines[2]?.lineIndex ?? enNameLineIndex

    if (!enName) {
      metrics.push({
        type: 'PEOPLE',
        lineIndex: enNameLineIndex,
        ruleCode: 'MISSING_EN_NAME',
        text: '',
      } satisfies SuperPeopleMetric)
    }

    if (!enTitle) {
      metrics.push({
        type: 'PEOPLE',
        lineIndex: enTitleLineIndex,
        ruleCode: 'MISSING_EN_TITLE',
        text: '',
      } satisfies SuperPeopleMetric)
    }

    if (!enName || !enTitle) return metrics

    const hasSwappedNameTitle = !looksLikeName(enName) && looksLikeName(enTitle)

    if (hasSwappedNameTitle) {
      metrics.push({
        type: 'PEOPLE',
        lineIndex: enNameLineIndex,
        ruleCode: 'NAME_TITLE_ORDER',
        text: enName,
      } satisfies SuperPeopleMetric)
    }

    if (
      !hasSwappedNameTitle &&
      enTitle &&
      !isSentenceCase(enTitle) &&
      !isTitleCase(enTitle)
    ) {
      metrics.push({
        type: 'PEOPLE',
        lineIndex: enTitleLineIndex,
        ruleCode: 'TITLE_CAPITALIZATION_INCONSISTENT',
        text: enTitle,
      } satisfies SuperPeopleMetric)
    }

    return metrics
  }) as SegmentRule
}
