import { describe, it, expect } from "vitest"

import { analyzeTextByType } from "../src/analysis/analyzeTextByType"
import { analyzeSegments, parseSubs } from "../src/analysis/segments"
import { punctuationRule } from "../src/analysis/punctuationRule"

describe("punctuationRule (segments)", () => {
  it("does not require capitalization after a sentence before numeric-leading text", () => {
    const text = [
      "00:16:29:12\t00:16:30:19\tMarker",
      "Just a moment.",
      "00:16:32:00\t00:16:33:21\tMarker",
      "70.5 kg.",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })

    expect(
      metrics.some(
        (metric) =>
          metric.type === "PUNCTUATION" &&
          metric.ruleCode === "LOWERCASE_AFTER_PERIOD"
      )
    ).toBe(false)
  })

  it("does not flag comma continuations starting with I", () => {
    const text = [
      "00:07:27:21\t00:07:29:08\t那跟記者不太像",
      "Unlike journalism, people tell me their real problems,",
      "00:07:29:08\t00:07:30:16\t他要告訴我真的問題",
      "Unlike journalism, people tell me their real problems,",
      "00:07:30:16\t00:07:31:29\t我才知道怎麼解決",
      "Unlike journalism, people tell me their real problems,",
      "00:07:31:29\t00:07:32:22\t我就發現",
      "I realized my experience in",
      "00:07:32:22\t00:07:34:07\t經歷過企業的訓練",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })

    expect(
      metrics.some(
        (metric) =>
          metric.type === "PUNCTUATION" &&
          metric.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          metric.text === "Unlike journalism, people tell me their real problems,"
      )
    ).toBe(false)
  })

  it("flags punctuation/capitalization issues across parsed cues", () => {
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    const ruleCodes = findings.map((f) => f.ruleCode).sort()
    expect(ruleCodes).toEqual([
      "COMMA_BEFORE_QUOTE",
      "LOWERCASE_AFTER_PERIOD",
      "MISSING_CLOSING_QUOTE",
      "MISSING_END_PUNCTUATION",
      "MISSING_PUNCTUATION_BEFORE_CAPITAL",
    ])
  })

  it("ignores punctuation checks for parenthetical timestamp blocks", () => {
    const text = [
      "00:00:20:00\t00:00:25:14\t家庭影響",
      "(Family influence",
      "and upbringing)",
      "00:00:25:14\t00:00:27:00\t下一句",
      "still lowercase after period",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.text.includes("Family influence"))
    ).toBe(false)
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule({ abbreviations: ["a.m.", "p.m."] })], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "LOWERCASE_AFTER_PERIOD")
    ).toBe(false)
  })

  it("does not treat a configured title abbreviation as an internal sentence", () => {
    const text = [
      "00:00:05:16\t00:00:07:17\tMarker",
      "Ven. Cheng Yen explained why those who are right.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [
      punctuationRule({ abbreviations: ["Ven."] }),
    ])

    expect(
      metrics.some(
        (metric) =>
          metric.type === "PUNCTUATION" &&
          metric.ruleCode === "MISSING_END_PUNCTUATION"
      )
    ).toBe(false)
  })

  it("finalizes bare cues without comparing across blank separators", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "continues here",
      "",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Next Sentence Starts.",
      "",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toEqual([
      expect.objectContaining({
        ruleCode: "MISSING_END_PUNCTUATION",
        text: "continues here",
      }),
    ])
  })

  it("does not compare across non-empty metadata lines between cues", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "continues here",
      "https://example.com/source",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Next Sentence Starts.",
      "",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "continues here"
      )
    ).toBe(false)
  })

  it("flags missing end punctuation before a metadata break", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "I love you, sorry, and goodbye",
      "https://example.com/source",
      "00:00:02:00\t00:00:03:00\tMarker",
      "This starts a new sentence.",
      "",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_END_PUNCTUATION" &&
          f.text === "I love you, sorry, and goodbye"
      )
    ).toBe(true)
  })

  it("ignores comment lines between cues", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "continues here",
      "// translator note",
      "00:00:02:00\t00:00:03:00\tMarker",
      "continues here too.",
      "",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("ignores standalone subtitle comment markers without timestamps", () => {
    const text = [
      "YT_TITLE_SUGGESTED:",
      "",
      "BODY:",
      "",
      "// speaker",
      "00:01:35:18 00:01:38:11 我現在做質地花生",
      "",
      "// narrator",
      "00:02:07:10 00:02:11:07 葛童成將燉熟的花生仁搗成泥狀",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_END_PUNCTUATION" &&
          (f.text === "// speaker" || f.text === "// narrator")
      )
    ).toBe(false)
  })

  it("flags dangling closing quote", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "This ends with a dangling quote.\"",
      "",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings.some((f) => f.ruleCode === "MISSING_OPENING_QUOTE")).toBe(
      true
    )
  })

  it("treats em dash and triple hyphen as terminal punctuation", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Isn't there a saying---",
      "00:00:02:00\t00:00:03:00\tMarker",
      "When you've been doing something long enough,",
      "00:00:03:00\t00:00:04:00\tMarker",
      "He paused —",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    const missingBeforeCapital = findings.filter(
      (f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL"
    )
    const missingEnd = findings.filter(
      (f) => f.ruleCode === "MISSING_END_PUNCTUATION"
    )
    expect(
      missingEnd.some((f) => f.text === "He paused —")
    ).toBe(false)
  })

  it("flags uppercase continuation after triple hyphen", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "But it only pushed him farther and farther away---",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Until we ended up completely apart.",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "But it only pushed him farther and farther away—"
      )
    ).toBe(true)
  })

  it("does not flag missing punctuation before capital for A-prefix romanized names", () => {
    const text = [
      "00:09:37:09\t00:09:39:22\t因為緣分不足",
      "But unfortunately, it just wasn't meant to be---",
      "00:09:39:22\t00:09:42:11\t婆婆就是不喜歡阿布",
      "A Guang's mother didn't like A Bu,",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) => f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL"
      )
    ).toBe(false)
  })

  it("does not require ':' when the next quoted line is a continuation", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "\"it makes me feel like not knowing my way\"",
      "00:00:02:00\t00:00:03:00\tMarker",
      "\"means there's something wrong with me.\"",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "COMMA_BEFORE_QUOTE")
    ).toBe(false)
  })

  it("does not require ':' before continuation quoted cues across timestamps", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "\"This quote starts here",
      "00:00:02:00\t00:00:03:00\tMarker",
      "\"and continues to here.\"",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "COMMA_BEFORE_QUOTE")
    ).toBe(false)
  })

  it("flags missing punctuation before capital for consecutive standalone quoted cues", () => {
    const text = [
      "00:16:43:09\t00:16:44:09\tMarker",
      "\"One time,\"",
      "00:16:44:09\t00:16:45:15\tMarker",
      "\"A friend called to ask if I wanted tea.\"",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "\"One time,\""
      )
    ).toBe(true)
  })

  it("does not flag missing punctuation before capital when quoted next cue starts with I pronoun", () => {
    const text = [
      "00:06:32:16\t00:06:34:13\tMarker",
      "\"But not too much---\"",
      "00:06:34:13\t00:06:36:28\tMarker",
      "\"I don't want us to start fighting again.\"",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "\"But not too much---\""
      )
    ).toBe(false)
  })

  it("does not require ':' for non-comma lead-ins before quoted cues across timestamps", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "This phrase introduces",
      "00:00:02:00\t00:00:03:00\tMarker",
      "\"a quoted term.\"",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some((f) => f.ruleCode === "COMMA_BEFORE_QUOTE")
    ).toBe(false)
  })

  it('flags unclosed opening quote even when it is mid-line', () => {
    const text = [
      '00:00:01:00\t00:00:02:00\tMarker',
      'He said, "hello.',
      '',
    ].join('\n')

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split('\n'),
      sourceText: text,
    })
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

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split('\n'),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === 'PUNCTUATION')

    expect(findings.some((f) => f.ruleCode === 'MISSING_OPENING_QUOTE')).toBe(
      true
    )
  })

  it("does not analyze timestamp-row source text", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tThis source line lacks punctuation",
      "This translation is clean.",
      "00:00:02:00\t00:00:03:00\tAnother Source Starts Capital",
      "This translation is also clean.",
    ].join("\n")

    const segments = parseSubs(text)
    const metrics = analyzeSegments(segments, [punctuationRule()], {
      lines: text.split("\n"),
      sourceText: text,
    })
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("checks punctuation continuity in text mode without timestamps", () => {
    const text = [
      "First sentence without ending",
      "Second Sentence starts with capital.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "text", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "First sentence without ending"
      )
    ).toBe(true)
  })

  it("checks punctuation continuity in text mode across source lines", () => {
    const text = [
      "慈濟提醒我們行善要及時",
      "At Tzu Chi, volunteers walk together with compassion and care.",
      "志工持續陪伴有需要的家庭",
      "Our volunteers keep showing up for families in need",
      "志工持續陪伴有需要的家庭",
      "Our volunteer keeps showing up for families in need.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "text", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          f.text === "Our volunteers keep showing up for families in need"
      )
    ).toBe(true)
  })

  it("treats alternating Han source lines as transparent in text mode", () => {
    const text = [
      "大家既是發願要當醫師",
      "Since you have all vowed to become doctors,",
      "不是職業而已 是志業",
      "this is your calling, not just a profession.",
      "現在各位醫王菩薩",
      "Everyone,",
      "你們現在已經希望在你的面前",
      "your aspirations are beginning to take shape.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "text", [punctuationRule()])
    const findings = metrics.filter((metric) => metric.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("allows lowercase continuation across a Han source line in text mode", () => {
    const text = [
      "在我二十三歲那一年",
      "When I was 23, my dad was diagntttt.",
      "我父親因為罹患了肺腺癌",
      "When I was 23, my dad was ancertttt.",
      "我父親因為罹患了肺腺癌",
      "When I was 23, my dad was ancertttt",
      "前後不超過一個月",
      "and passed away within a month.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "text", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_END_PUNCTUATION" &&
          f.text === "When I was 23, my dad was ancertttt"
      )
    ).toBe(false)
  })

  it("flags missing end punctuation when the next cue repeats the same text with a period", () => {
    const text = [
      "00:16:33:21\t00:16:35:22\t過去我曾經服務過一個個案",
      "I once worked with a couple",
      "00:16:35:22\t00:16:37:06\t夫妻他們當初認為",
      "who thought love didn't need a legal contract",
      "00:16:37:06\t00:16:38:19\t情感不需要法律的",
      "who thought love didn't need a legal contract.",
      "00:16:38:19\t00:16:40:03\t一份合約來約束",
      "who thought love didn't need a legal contract.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_END_PUNCTUATION" &&
          f.text === "who thought love didn't need a legal contract"
      )
    ).toBe(true)
  })

  it("flags an unfinished sentence after a complete sentence in a duplicate span", () => {
    const text = [
      "00:00:04:18\t00:00:05:20\t大家好",
      "Hello, everyone. Eating slowly and chewing thoroughly",
      "00:00:05:20\t00:00:06:27\t進餐的時候",
      "Hello, everyone. Eating slowly and chewing thoroughly",
      "00:00:06:27\t00:00:08:00\t細嚼慢嚥",
      "Hello, everyone. Eating slowly and chewing thoroughly",
      "00:00:08:00\t00:00:10:18\t對健康有許多好處",
      "has many health benefits.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_END_PUNCTUATION" &&
          f.text === "Hello, everyone. Eating slowly and chewing thoroughly"
      )
    ).toBe(true)
  })

  it("does not check punctuation across an empty-line boundary", () => {
    const text = [
      "00:13:10:26\t00:13:12:15\t那假設他現在餐吃得不夠",
      "If older adults aren't eating enough,",
      "00:13:12:15\t00:13:13:25\t甚至體重下降",
      "If older adults aren't eating enough,",
      "00:13:13:25\t00:13:15:23\t或是咳得頻繁的時候",
      "lose weight, or cough frequently,",
      "00:13:15:23\t00:13:18:08\t那就應該要趕快去就醫",
      "lose weight, or cough frequently,",
      "",
      "// narrator",
      "00:13:18:29\t00:13:22:19\t王雪珮走出診間 走進社區",
      "Wang Hsueh-pei extends her work beyond the clinic to",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      ruleCode: "MISSING_END_PUNCTUATION",
      text: "Wang Hsueh-pei extends her work beyond the clinic to",
    })
  })

  it.each([
    ["00:00:02:00", 1],
    ["00:00:02:01", 0],
  ])("checks lowercase across a blank only when cues touch (%s)", (start, count) => {
    const text = [
      "00:00:01:00\t00:00:02:00\t第一段",
      "This sentence ends.",
      "",
      `${start}\t00:00:03:00\t第二段`,
      "lowercase text in a separate block.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(count)
    if (count) expect(findings[0]).toMatchObject({ ruleCode: "LOWERCASE_AFTER_PERIOD" })
  })

  it("flags bare missing punctuation before a plain empty line", () => {
    const text = [
      "00:03:00:00\t00:03:01:15\t就在那一刻開始",
      "From that moment on,",
      "00:03:01:15\t00:03:03:15\t我願意接納很多身邊的人",
      "I began accepting those around me,",
      "00:03:03:15\t00:03:05:15\t我的生命就開始有改變",
      "and my life began to change",
      "",
      "00:03:05:15\t00:03:08:00\t在那之後我開始拿著麥克風",
      "After that, I began sharing my story.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])

    expect(metrics).toContainEqual(
      expect.objectContaining({
        type: "PUNCTUATION",
        ruleCode: "MISSING_END_PUNCTUATION",
        text: "and my life began to change",
      })
    )
  })

  it("flags a bare unpunctuated duplicate span before a section break", () => {
    const text = [
      "00:18:06:24\t00:18:08:04\t對他來說",
      "To him, getting old has never been a reason to stop",
      "00:18:08:04\t00:18:11:15\t老 從來不是停下來的理由",
      "To him, getting old has never been a reason to stop",
      "",
      "// main",
      "00:18:14:03\t00:18:15:27\t風雨無阻",
      "It doesn't matter if it rains or shines.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((metric) => metric.type === "PUNCTUATION")

    expect(findings).toContainEqual(
      expect.objectContaining({
        ruleCode: "MISSING_END_PUNCTUATION",
        text: "To him, getting old has never been a reason to stop",
      })
    )
  })

  it("ignores trailing CPS suppression markers for punctuation checks", () => {
    const text = [
      "00:00:37:14\t00:00:42:00\t提起了這一位李實先",
      "Lee Shih-hsien shared a deep affinity with me. #",
      "00:00:42:00\t00:00:47:24\t對師父是情長緣深",
      "Lee Shih-hsien shared a deep affinity with me. #",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("suppresses cross-cue punctuation findings for marked translations", () => {
    const text = [
      "00:01:23:14\t00:01:25:04\t出生於獅子山",
      "Born in Sierra Leone and now living in the U.S., #",
      "00:01:25:04\t00:01:26:20\t已經移居美國",
      "Born in Sierra Leone and now living in the U.S., #",
      "00:01:26:20\t00:01:30:00\t而且服務於非政府組織的豐巴",
      "Stephen T. Fomba worked for an NGO. #",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((metric) => metric.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("does not flag single-line parenthetical on-screen text in subs mode", () => {
    const text = [
      "00:04:28:17\t00:04:31:25\t清熱燥濕 瀉火解毒",
      "(Clearing Heat and dampness to reduce inflammation)",
      "00:04:31:25\t00:04:34:00\t續行",
      "Next sentence starts here.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.text === "(Clearing Heat and dampness to reduce inflammation)"
      )
    ).toBe(false)
  })

  it("allows a capitalized standalone parenthetical after a continuation", () => {
    const text = [
      "00:06:43:16\t00:06:46:00\t出版商業書籍",
      "The next year, I published my first business book,",
      "00:06:46:00\t00:06:47:26\t書名",
      "(The Art of Taking the Stage).",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (finding) =>
          finding.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL" &&
          finding.text === "The next year, I published my first business book,"
      )
    ).toBe(false)
  })

  it("allows a balanced parenthetical appositive ending with a comma", () => {
    const text = [
      "00:13:38:17\t00:13:40:00\t可能是覺得",
      "but the director may have seen my book,",
      "00:13:40:00\t00:13:44:07\t我當時出版的書籍叫全民搭訕運動",
      "(The Art of Approaching Strangers),",
      "00:13:44:07\t00:13:47:21\t心裡覺得這傢伙可能是個妖魔鬼怪",
      "and thought I was some kind of weirdo.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((metric) => metric.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("does not flag balanced inline parentheses across normal subtitle cues", () => {
    const text = [
      "00:00:31:23\t00:00:34:28\t那像這種就是說不出來的困擾",
      "Problems like this can be hard to talk about.",
      "00:00:34:28\t00:00:37:19\t那其實就會變成一種社交障礙",
      "Find out how traditional Chinese medicine (TCM)",
      "00:00:37:19\t00:00:39:05\t中醫有辦法可以解決嗎",
      "Find out how traditional Chinese medicine (TCM)",
      "00:00:39:05\t00:00:40:07\t我們來看一下這一集",
      "can help.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_OPENING_PAREN" &&
          f.text === "Find out how traditional Chinese medicine (TCM)"
      )
    ).toBe(false)
  })

  it("does not flag complete multi-line parenthetical timestamp blocks", () => {
    const text = [
      "00:01:40:08\t00:01:43:21\t鬱在腸者 下矢氣也",
      "(When Stagnation Is in the Intestines,",
      "Gas Is Expelled Downward)",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings).toHaveLength(0)
  })

  it("flags wrapped parenthetical on-screen text when each line is not self-balanced", () => {
    const text = [
      "00:04:28:17\t00:04:31:25\t清熱燥濕 瀉火解毒",
      "(Clear Heat and dampness to",
      "00:04:31:25\t00:04:34:00\t續行",
      "reduce inflammation)",
      "00:04:34:00\t00:04:36:00\t續行",
      "Next sentence starts here.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_CLOSING_PAREN" &&
          f.text === "(Clear Heat and dampness to"
      )
    ).toBe(true)
    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_OPENING_PAREN" &&
          f.text === "reduce inflammation)"
      )
    ).toBe(true)
  })

  it("still flags unbalanced wrapped parenthetical text in subs mode", () => {
    const text = [
      "00:04:28:17\t00:04:31:25\t清熱燥濕 瀉火解毒",
      "(Clear Heat and dampness to",
      "00:04:31:25\t00:04:34:00\t續行",
      "reduce inflammation",
      "00:04:34:00\t00:04:36:00\t續行",
      "Next sentence starts here.",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(findings.some((f) => f.text === "reduce inflammation")).toBe(true)
  })

  it("flags parenthetical subtitle lines missing a closing parenthesis", () => {
    const text = [
      "00:00:20:00\t00:00:26:00\t黃崑祥72歲 許小鳳66歲 x 9歲黃靖媗",
      "(Huang Kun-xiang and Xu Xiao-feng and",
      "00:00:26:00\t00:00:28:00\t續行",
      "(their granddaughter.)",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_CLOSING_PAREN" &&
          f.text === "(Huang Kun-xiang and Xu Xiao-feng and"
      )
    ).toBe(true)
  })

  it("flags parenthetical subtitle lines missing an opening parenthesis", () => {
    const text = [
      "00:00:20:00\t00:00:26:00\t黃崑祥72歲 許小鳳66歲 x 9歲黃靖媗",
      "(Huang Kun-xiang and Xu Xiao-feng and)",
      "00:00:26:00\t00:00:28:00\t續行",
      "their granddaughter.)",
    ].join("\n")

    const metrics = analyzeTextByType(text, "subs", [punctuationRule()])
    const findings = metrics.filter((m) => m.type === "PUNCTUATION")

    expect(
      findings.some(
        (f) =>
          f.ruleCode === "MISSING_OPENING_PAREN" &&
          f.text === "their granddaughter.)"
      )
    ).toBe(true)
  })
})
