export type DialogueBoundaryOptions = {
  nextIsQuoteContinuation?: boolean
  previousQuoteOpen?: boolean
}

export function hasCommaBeforeNewQuotedDialogue(
  previousText: string,
  nextText: string,
  options: DialogueBoundaryOptions = {}
): boolean {
  return (
    previousText.trimEnd().endsWith(',') &&
    /^\s*"/.test(nextText) &&
    options.nextIsQuoteContinuation !== true &&
    options.previousQuoteOpen !== true
  )
}
