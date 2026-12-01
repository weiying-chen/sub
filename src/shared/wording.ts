import type { Finding } from "../analysis/types"

export const TIMESTAMP_FORMAT_ROW_FORMAT =
  "HH:MM:SS:FF<TAB>HH:MM:SS:FF, optionally followed by <TAB>original text"

export const TIMESTAMP_FORMAT_FINDING_INSTRUCTION =
  `Use a row with timestamps in this format: ${TIMESTAMP_FORMAT_ROW_FORMAT}. You can optionally add XXX before the first timestamp.`

export const TIMESTAMP_FORMAT_MODAL_EXPLANATION =
  "Flags a timestamp that does not match the allowed format. You can optionally add XXX before the first timestamp."

export const RULE_MODAL_EXPLANATIONS: Partial<Record<Finding["type"], string>> = {
  BLOCK_STRUCTURE: "Flags a timestamp that is missing a translation line.",
  TIMESTAMP_FORMAT: TIMESTAMP_FORMAT_MODAL_EXPLANATION,
  MAX_CPS:
    "Flags a translation line with reading speed above the maximum CPS limit. You can edit it in the input below.",
  MAX_CHARS:
    "Flags a translation line with more than the maximum character limit. You can edit it in the input below.",
  MISSING_TRANSLATION: "Flags a news source block that is missing its English translation.",
  NEWS_MARKER: "Checks news marker order and formatting.",
  PEOPLE: "Checks names and titles in PEOPLE entries.",
  LEADING_WHITESPACE: "Flags translation lines that begin with extra spaces.",
  CAPITALIZATION: "Checks configured capitalization conventions.",
  PUNCTUATION:
    "Checks sentence-ending punctuation, punctuation continuity between adjacent translation lines, and quote matching.",
  TERM_VARIANT:
    "Checks configured term variants and enforces the preferred canonical spelling.",
  NUMBER_STYLE: "Checks number formatting and spelling style conventions.",
  PERCENT_STYLE: "Checks percent style. Use % instead of the word \"percent\".",
  DASH_STYLE: "Checks dash style for this text type. Use --- or — as required by the text type.",
  QUOTE_STYLE: "Checks quote style. Use straight quotes (' or \") instead of curly quotes (’, ‘, “, ”).",
  REPEATED_WORD: "Checks repeated adjacent words like \"with with\".",
  REPEATED_PUNCTUATION:
    "Checks repeated punctuation like \",,\" while ignoring valid ellipses like \"...\".",
  PERIOD_IN_CAPTION: "Checks whether the last line of a caption ends with a period.",
  MIN_CPS:
    "Warns when a translation line has reading speed below the minimum CPS limit. You can edit it in the input below.",
  SPAN_GAP: "Warns when a translation line spans across a timing gap.",
  MERGE_CANDIDATE:
    "Warns when neighboring lines are very similar and may be the same translation with minor typos.",
  JOINABLE_BREAK:
    "Warns when neighboring translation lines can be joined and still stay within the max character limit. You can ignore pairs of complete sentences using the switch below.",
}
