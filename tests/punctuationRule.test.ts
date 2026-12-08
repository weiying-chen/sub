import { describe, it, expect } from "vitest"

import { analyzeLines } from "../src/analysis/analyzeLines"
import { punctuationRule } from "../src/analysis/punctuationRule"

describe("punctuationRule", () => {
  it.each([
    "Why not remove it while it is still small?",
    "Watch out!",
    'He said, "It is finished."',
  ])("flags lowercase text after completed sentence %s", (previous) => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      previous,
      "00:00:02:00\t00:00:03:00\tMarker",
      "a new sentence starts here.",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])

    expect(metrics).toMatchObject([
      {
        type: "PUNCTUATION",
        ruleCode: "LOWERCASE_AFTER_PERIOD",
        text: "a new sentence starts here.",
      },
    ])
  })

  it("flags punctuation/capitalization issues between subtitle cues", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Hello.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "this should be capitalized.",
      "00:00:03:00\t00:00:04:00\tMarker",
      "This continues",
      "00:00:04:00\t00:00:05:00\tMarker",
      "Next Starts Capital.",
      "00:00:05:00\t00:00:06:00\tMarker",
      "He said,",
      "00:00:06:00\t00:00:07:00\tMarker",
      "\"Hello there.\"",
      "00:00:07:00\t00:00:08:00\tMarker",
      "\"Unclosed.",
      "00:00:08:00\t00:00:09:00\tMarker",
      "This line lacks terminal",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    const ruleCodes = findings.map((f) => f.ruleCode).sort()
    expect(ruleCodes).toEqual([
      "COMMA_BEFORE_QUOTE",
      "LOWERCASE_AFTER_PERIOD",
      "MISSING_CLOSING_QUOTE",
      "MISSING_END_PUNCTUATION",
      "MISSING_PUNCTUATION_BEFORE_CAPITAL",
    ])

    const byRuleCode = new Map(findings.map((f) => [f.ruleCode, f]))
    expect(byRuleCode.get("LOWERCASE_AFTER_PERIOD")?.text).toBe(
      "this should be capitalized."
    )
    expect(byRuleCode.get("MISSING_PUNCTUATION_BEFORE_CAPITAL")?.text).toBe(
      "This continues"
    )
    expect(byRuleCode.get("COMMA_BEFORE_QUOTE")?.text).toBe("He said,")
    expect(byRuleCode.get("MISSING_END_PUNCTUATION")?.text).toBe(
      "This line lacks terminal"
    )
    expect(byRuleCode.get("MISSING_CLOSING_QUOTE")?.text).toBe("\"Unclosed.")
  })

  it("ignores acronyms starting the next cue", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "He missed his first choice,",
      "",
      "00:00:02:00\t00:00:03:00\tMarker",
      "NTU's Department of Economics.",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("ignores acronym plurals starting the next cue", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "According to U.S. statistics,",
      "",
      "00:00:02:00\t00:00:03:00\tMarker",
      "NDDs and cognitive disabilities.",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("ignores lowercase continuation after abbreviation-ending cue text", () => {
    const text = [
      "00:18:51:00\t00:18:52:04\tMarker",
      "A top expert in developmental delays in the U.S.",
      "00:18:52:04\t00:18:54:25\tMarker",
      "A top expert in developmental delays in the U.S.",
      "00:18:54:25\t00:18:56:15\tMarker",
      "once said the real therapy happens between visits,",
      "00:18:56:15\t00:18:59:00\tMarker",
      "once said the real therapy happens between visits,",
      "00:18:59:00\t00:18:59:20\tMarker",
      "not in squeezing in five sessions a week.",
      "00:18:59:20\t00:19:01:27\tMarker",
      "not in squeezing in five sessions a week.",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("ignores lowercase continuation after configured a.m. abbreviation", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Work started at 9 a.m.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "and we often brought breakfast to the office.",
    ].join("\n")

    const metrics = analyzeLines(text, [
      punctuationRule({ abbreviations: ["a.m.", "p.m."] }),
    ])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "LOWERCASE_AFTER_PERIOD")
    ).toBe(false)
  })

  it("ignores configured title abbreviations ending the previous cue", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Vice Supt.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Tu Shih-mien arrived with Vice Supt. Wang Yu-ming.",
    ].join("\n")

    const metrics = analyzeLines(text, [
      punctuationRule({ abbreviations: ["Supt."] }),
    ])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL")
    ).toBe(false)
  })

  it("ignores configured abbreviated titles starting the next cue", () => {
    const text = [
      "00:00:00:00\t00:00:05:28\tMarker",
      "As plans to build the hospital moved forward,",
      "00:00:05:28\t00:00:10:10\tMarker",
      "Vice Supt. Tu Shih-mien, Vice Supt. Tseng Wen-ping,",
      "00:00:10:10\t00:00:13:23\tMarker",
      "Vice Supt. Wang Yu-ming,",
    ].join("\n")

    const metrics = analyzeLines(text, [
      punctuationRule({ properNouns: ["Vice Supt."] }),
    ])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL")
    ).toBe(false)
  })

  it("ignores configured proper nouns starting the next cue", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "He was always listening to",
      "00:00:02:00\t00:00:03:00\tMarker",
      "English stories or songs.",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [
      punctuationRule({ properNouns: ["English"] }),
    ])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("ignores kinship titles starting the next cue", () => {
    const text = [
      "00:01:48:00\t00:01:52:00\t2021年新冠肺炎期間",
      "During the COVID-19 pandemic in 2021,",
      "00:01:52:00\t00:01:57:00\t阿嬤還一度住進重症病房",
      "Grandma was admitted to the ICU.",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("ignores configured proper nouns that end with punctuation", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "He was speaking to",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Mr. Chen at the gate.",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [
      punctuationRule({ properNouns: ["Mr."] }),
    ])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("does not flag missing punctuation before capital for hyphenated romanized Chinese names", () => {
    const text = [
      "00:08:09:12\t00:08:12:22\t第二次見面華萱告訴我",
      "The second time we met,",
      "00:08:12:22\t00:08:15:05\t其實我是不怕死的",
      "Hua-xuan said she wasn't afraid of dying---",
      "00:08:15:05\t00:08:17:16\t比較擔心的是我的家人",
      "Hua-xuan said she wasn't afraid of dying---",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL"
      )
    ).toBe(false)
  })

  it("does not flag missing punctuation before capital for surname-first hyphenated Chinese names", () => {
    const text = [
      "00:06:04:11\t00:06:07:04\t應該開車比他還早的",
      "Before Layman Li,",
      "00:06:07:04\t00:06:08:24\t是老三(胡玉珠)",
      "Hu Yu-zhu was the one who first drove me around.",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL"
      )
    ).toBe(false)
  })

  it("does not flag missing punctuation before capital for A-prefix romanized names", () => {
    const text = [
      "00:09:37:09\t00:09:39:22\t因為緣分不足",
      "But unfortunately, it just wasn't meant to be---",
      "00:09:39:22\t00:09:42:11\t婆婆就是不喜歡阿布",
      "A Guang's mother didn't like A Bu,",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL"
      )
    ).toBe(false)
  })

  it("does not check across empty lines between cues", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Hello.",
      "",
      "00:00:02:01\t00:00:03:00\tMarker",
      "this starts after a timing gap.",
      "",
      "00:00:03:00\t00:00:04:00\tMarker",
      "He said,",
      "",
      "00:00:04:00\t00:00:05:00\tMarker",
      "\"Hello there.\"",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("flags uppercase continuation after triple hyphen", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "But it only pushed him farther and farther away---",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Until we ended up completely apart.",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "But it only pushed him farther and farther away---"
        )
    ).toBe(true)
  })

  it("flags uppercase continuation after em dash", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "But it only pushed him farther and farther away—",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Until we ended up completely apart.",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "But it only pushed him farther and farther away—"
      )
    ).toBe(true)
  })

  it("does not compare across non-empty metadata lines between cues", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Hello",
      "https://example.com/source",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Next Starts Capital.",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL")
    ).toBe(false)
  })

  it("flags dangling closing quote", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "This ends with a dangling quote.\"",
      "",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings.some((f) => f.ruleCode === "MISSING_OPENING_QUOTE")).toBe(
      true
    )
  })

  it("flags subtitle lines missing a closing parenthesis", () => {
    const text = [
      "00:00:20:00\t00:00:26:00\t黃崑祥72歲 許小鳳66歲 x 9歲黃靖媗",
      "(Huang Kun-xiang and Xu Xiao-feng and",
      "00:00:26:00\t00:00:28:00\t續行",
      "(their granddaughter.)",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_CLOSING_PAREN" &&
          f.text === "(Huang Kun-xiang and Xu Xiao-feng and"
      )
    ).toBe(true)
  })

  it("does not flag complete multi-line parenthetical timestamp blocks", () => {
    const text = [
      "00:01:40:08\t00:01:43:21\t鬱在腸者 下矢氣也",
      "(When Stagnation Is in the Intestines,",
      "Gas Is Expelled Downward)",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("flags subtitle lines missing an opening parenthesis", () => {
    const text = [
      "00:00:20:00\t00:00:26:00\t黃崑祥72歲 許小鳳66歲 x 9歲黃靖媗",
      "(Huang Kun-xiang and Xu Xiao-feng and)",
      "00:00:26:00\t00:00:28:00\t續行",
      "their granddaughter.)",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_OPENING_PAREN" &&
          f.text === "their granddaughter.)"
      )
    ).toBe(true)
  })

  it("does not require ':' when the next quoted line is a continuation", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "\"it makes me feel like not knowing my way\"",
      "00:00:02:00\t00:00:03:00\tMarker",
      "\"means there's something wrong with me.\"",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "COMMA_BEFORE_QUOTE")
    ).toBe(false)
  })

  it("does not require ':' before a quoted line when the previous line has no comma", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "This phrase introduces",
      "00:00:02:00\t00:00:03:00\tMarker",
      "\"a quoted term.\"",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "COMMA_BEFORE_QUOTE")
    ).toBe(false)
  })

  it("requires ':' only when a comma introduces the next quoted line", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "He said,",
      "00:00:02:00\t00:00:03:00\tMarker",
      "\"Hello there.\"",
    ].join("\n")

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "COMMA_BEFORE_QUOTE")
    ).toBe(true)
  })

  it('flags unclosed opening quote even when it is mid-line', () => {
    const text = [
      '00:00:01:00\t00:00:02:00\tMarker',
      'He said, "hello.',
      '',
    ].join('\n')

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === 'PUNCTUATION')

    expect(findings.some((f) => f.ruleCode === 'MISSING_CLOSING_QUOTE')).toBe(
      true
    )
  })

  it('flags dangling closing quote even when it is mid-line', () => {
    const text = [
      '00:00:01:00\t00:00:02:00\tMarker',
      'He said hello".',
      '',
    ].join('\n')

    const metrics = analyzeLines(text, [punctuationRule()])
    const findings = metrics.filter((m) => m.type === 'PUNCTUATION')

    expect(findings.some((f) => f.ruleCode === 'MISSING_OPENING_QUOTE')).toBe(
      true
    )
  })
})
