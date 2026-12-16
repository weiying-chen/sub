import { describe, it, expect } from "vitest"

import type { Metric } from "../src/analysis/types"
import { runAnalysis } from "../src/cli/runAnalysis"

function expectNoStyleRuleFindings(metrics: Metric[]) {
  expect(metrics.some((metric) => metric.type === "PERCENT_STYLE")).toBe(false)
  expect(metrics.some((metric) => metric.type === "DASH_STYLE")).toBe(false)
  expect(metrics.some((metric) => metric.type === "QUOTE_STYLE")).toBe(false)
}

describe("runAnalysis output", () => {
  it("keeps docs continuations that share an end time", async () => {
    const baseline = [
      "00:01:14:18\t00:01:18:29",
      "第一段",
      "",
      "00:01:15:21\t00:01:18:29",
      "第二段",
      "",
      "00:01:20:01\t00:01:27:19",
      "第三段",
    ].join("\n")
    const text = [
      "00:01:14:18\t00:01:18:29",
      "第一段",
      "The spirit behind every free clinic",
      "",
      "00:01:15:21\t00:01:18:29",
      "第二段",
      "is respect for life.",
      "",
      "00:01:20:01\t00:01:27:19",
      "第三段",
      "Every life is precious.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toEqual([])
  })

  it("checks docs punctuation across blank lines and overlapping metadata", async () => {
    const baseline = [
      "00:00:03:01\t00:00:06:14",
      "第一段",
      "",
      "00:00:03:16\t00:00:22:24",
      "聲音來源：",
      "受訪者姓名",
      "",
      "00:00:06:14\t00:00:09:21",
      "第二段",
      "",
      "00:00:10:07\t00:00:12:25",
      "第三段",
      "",
      "00:00:12:25\t00:00:16:21",
      "第四段",
    ].join("\n")
    const text = [
      "00:00:03:01\t00:00:06:14",
      "第一段",
      "A vehicle",
      "",
      "00:00:03:16\t00:00:22:24",
      "聲音來源：",
      "受訪者姓名",
      "Voice of Alex Chen",
      "Community volunteer",
      "",
      "00:00:06:14\t00:00:09:21",
      "第二段",
      "entered the site.",
      "",
      "00:00:10:07\t00:00:12:25",
      "第三段",
      "The moment it unloaded,",
      "",
      "00:00:12:25\t00:00:16:21",
      "第四段",
      "Many children ran over.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "PUNCTUATION",
        ruleCode: "MISSING_PUNCTUATION_BEFORE_CAPITAL",
        text: "The moment it unloaded,",
        nextText: "Many children ran over.",
      })
    )
    expect(output).not.toContainEqual(
      expect.objectContaining({ text: "Voice of Alex Chen Community volunteer" })
    )
  })

  it("ignores docs title cards and production credits in punctuation checks", async () => {
    const baseline = [
      "00:00:01:00\t00:00:04:00",
      "機構職稱",
      "",
      "00:00:05:00\t00:00:08:00",
      "畫面來源",
      "",
      "00:00:09:00\t00:00:12:00",
      "製作名單",
    ].join("\n")
    const text = [
      "00:00:01:00\t00:00:04:00",
      "機構職稱",
      "Head of Tzu Chi Guatemala",
      "Liaison Office",
      "",
      "00:00:05:00\t00:00:08:00",
      "畫面來源",
      "Video Source: RTV",
      "",
      "00:00:09:00\t00:00:12:00",
      "製作名單",
      "Executive Producers: Alex Chen, Bailey Lin",
      "Production Team:",
      "Casey Wang, Dana Liu",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toEqual([])
  })

  it("ignores docs names with separate roles and produced-by credits", async () => {
    const baseline = [
      "00:00:01:00\t00:00:04:00",
      "姓名職稱",
      "",
      "00:00:05:00\t00:00:08:00",
      "製作單位",
    ].join("\n")
    const text = [
      "00:00:01:00\t00:00:04:00",
      "姓名職稱",
      "Chen Zhu-qi",
      "Presenter",
      "",
      "00:00:05:00\t00:00:08:00",
      "製作單位",
      "Produced by Tzu Chi Culture and Communication Foundation",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toEqual([])
  })

  it("ignores docs identity cards with sentence-case roles", async () => {
    const baseline = [
      "00:00:01:00\t00:00:04:00",
      "第一個姓名職稱",
      "",
      "00:00:05:00\t00:00:08:00",
      "第二個姓名職稱",
    ].join("\n")
    const text = [
      "00:00:01:00\t00:00:04:00",
      "第一個姓名職稱",
      "Kais",
      "Syrian refugee",
      "",
      "00:00:05:00\t00:00:08:00",
      "第二個姓名職稱",
      "Chen Shuwei",
      "Tzu Chi Germany volunteer",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toEqual([])
  })

  it("ignores standalone docs roles and colonless credit cards", async () => {
    const baseline = [
      "00:00:01:00\t00:00:04:00",
      "工程人員",
      "",
      "00:00:05:00\t00:00:08:00",
      "片尾感謝",
    ].join("\n")
    const text = [
      "00:00:01:00\t00:00:04:00",
      "工程人員",
      "Reconstruction worker",
      "",
      "00:00:05:00\t00:00:08:00",
      "片尾感謝",
      "Special Thanks to",
      "Tzu Chi Germany",
      "Video Support",
      "Alex Chen",
      "Music Provided by",
      "SONY Music Publishing",
      "Asia Records / Pure Mind Co.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toEqual([])
  })

  it("ignores multiline docs display copy in punctuation checks", async () => {
    const baseline = [
      "00:00:01:00\t00:00:04:00",
      "第一段畫面文字",
      "",
      "00:00:05:00\t00:00:08:00",
      "第二段畫面文字",
    ].join("\n")
    const text = [
      "00:00:01:00\t00:00:04:00",
      "第一段畫面文字",
      "A city name,",
      "life has been difficult",
      "since the beginning",
      "",
      "00:00:05:00\t00:00:08:00",
      "第二段畫面文字",
      "An organization rebuilt the community center",
      "Residents repaired its exterior walls",
      "October 2014",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(output).toEqual([])
  })

  it("reports missing translations in untimed docs using baseline blocks", async () => {
    const baseline = [
      "片名：測試節目",
      "",
      "第一行中文",
      "第二行中文",
      "",
      "新索SONY Music Publishing",
    ].join("\n")
    const text = [
      "片名：測試節目",
      "Test Program",
      "",
      "第一行中文",
      "第二行中文",
      "First translated block.",
      "",
      "新索SONY Music Publishing",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
    })) as Metric[]

    expect(output).toEqual([
      expect.objectContaining({
        type: "MISSING_TRANSLATION",
        text: "新索SONY Music Publishing",
      }),
    ])
  })

  it("reports removed Latin-script docs baseline text", async () => {
    const baseline = [
      "00:02:09:10\t00:02:16:14 *",
      "“Q’ij k’o chi re, k’aslemal k’o chi re.”",
      "00:02:16:14\t00:02:17:00 *",
      "結束",
    ].join("\n")
    const text = [
      "00:02:09:10\t00:02:16:14 *",
      "",
      "00:02:16:14\t00:02:17:00 *",
      "結束",
      "End.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["BASELINE"],
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "BASELINE",
        ruleCode: "SOURCE_TEXT_MISMATCH",
        expected: "“Q’ij k’o chi re, k’aslemal k’o chi re.”",
        actual: "(empty)",
      })
    )
  })

  it("checks docs translations inside a double-asterisk timestamp block", async () => {
    const text = [
      "00:01:19:25\t00:01:26:07 **",
      "主持人",
      "陳竹琪",
      "Chen Zhu-qi",
      "Presenter",
    ].join("\n")
    const baseline = [
      "00:01:19:25\t00:01:26:07",
      "主持人",
      "陳竹琪",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
    })) as Metric[]

    expect(output).not.toContainEqual(
      expect.objectContaining({ type: "TRANSLATION_OUTSIDE_RANGE" })
    )
    expect(output).not.toContainEqual(
      expect.objectContaining({ type: "MISSING_TRANSLATION" })
    )
  })

  it("accepts numeric-only docs translations matching the source", async () => {
    const baselineText = [
      "00:01:08:21\t00:01:19:29 **",
      "1993年",
    ].join("\n")
    const text = [baselineText, "1993"].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      ruleFilters: ["MISSING_TRANSLATION"],
      baselineText,
    })) as Metric[]

    expect(output.some((metric) => metric.type === "MISSING_TRANSLATION")).toBe(false)
  })

  it("recognizes a space-separated docs timestamp as a range boundary", async () => {
    const text = [
      "00:00:00:00\t00:00:01:00 *",
      "第一段",
      "First translation.",
      "00:00:01:00   00:00:02:00 *",
      "第二段",
      "Second translation.",
    ].join("\n")
    const baseline = [
      "00:00:00:00\t00:00:01:00",
      "第一段",
      "00:00:01:00   00:00:02:00",
      "第二段",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
    })) as Metric[]

    expect(output).not.toContainEqual(
      expect.objectContaining({ type: "TRANSLATION_OUTSIDE_RANGE" })
    )
  })

  it("checks missing English only inside paired docs markers", async () => {
    const text = [
      "00:00:00:00\t00:00:01:00 *",
      "第一段中文",
      "First translated line.",
      "00:00:01:00\t00:00:02:00\t第二段中文",
      "Second translated line.",
      "00:00:02:00\t00:00:03:00 *",
      "區段結尾",
      "End of the section.",
      "00:00:03:00\t00:00:04:00\t範圍外中文",
      "Outside translation.",
      "",
      "00:00:04:00\t00:00:05:00 *",
      "來源｜AP",
      "AP",
      "00:00:05:00\t00:00:06:00\t已有翻譯",
      "SMILE WITH US PRIMARY SCHOOL",
      "Translated.",
      "00:00:06:00\t00:00:07:00 *",
      "最後一段",
      "Last line.",
    ].join("\n")
    const baseline = [
      "00:00:00:00\t00:00:01:00",
      "第一段中文",
      "00:00:01:00\t00:00:02:00\t第二段中文",
      "00:00:02:00\t00:00:03:00",
      "區段結尾",
      "00:00:03:00\t00:00:04:00\t範圍外中文",
      "00:00:04:00\t00:00:05:00",
      "來源｜AP",
      "AP",
      "00:00:05:00\t00:00:06:00\t已有翻譯",
      "SMILE WITH US PRIMARY SCHOOL",
      "00:00:06:00\t00:00:07:00",
      "最後一段",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
    })) as Metric[]

    expect(output).toEqual([
      expect.objectContaining({
        type: "TRANSLATION_OUTSIDE_RANGE",
        lineIndex: 9,
        text: "Outside translation.",
        severity: "warn",
        instruction: "Move this translation inside a paired * range, or adjust the * markers.",
      }),
      expect.objectContaining({
        type: "MISSING_TRANSLATION",
        lineIndex: 12,
        text: "來源｜AP",
      }),
    ])
  })

  it("reports timestamp lines missing from docs baselines", async () => {
    const baseline = [
      "00:00:00:00\t00:00:01:00\t第一段",
      "00:00:01:00\t00:00:02:00\t第二段",
      "00:00:02:00\t00:00:03:00\t第三段",
    ].join("\n")
    const text = [
      "00:00:00:00\t00:00:01:00\t第一段",
      "00:00:02:00\t00:00:03:00\t第三段",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["BASELINE"],
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "BASELINE",
        ruleCode: "MISSING_TIMESTAMP_LINE",
        timestamp: "00:00:01:00 -> 00:00:02:00",
      })
    )
  })

  it("reports Chinese source lines removed from docs blocks", async () => {
    const baseline = [
      "00:11:09:17\t00:11:21:17",
      "2014年",
      "當地人露西母女",
      "投入照顧產婦",
    ].join("\n")
    const text = "00:11:09:17\t00:11:21:17"

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["BASELINE"],
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "BASELINE",
        ruleCode: "SOURCE_TEXT_MISMATCH",
        timestamp: "00:11:09:17 -> 00:11:21:17",
        expected: "2014年 當地人露西母女 投入照顧產婦",
        actual: "(empty)",
      })
    )
  })

  it("ignores double-slash comments in docs checks", async () => {
    const baseline = [
      "00:00:00:00\t00:00:01:00 *",
      "第一段中文",
      "// 基準備註",
      "00:00:01:00\t00:00:02:00 *",
      "區段結尾",
    ].join("\n")
    const text = [
      "00:00:00:00\t00:00:01:00 *",
      "第一段中文",
      "// English production note",
      "00:00:01:00\t00:00:02:00 *",
      "區段結尾",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "docs",
      mode: "findings",
      baselineText: baseline,
    })) as Metric[]

    expect(output.some((metric) => metric.type === "BASELINE")).toBe(false)
    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MISSING_TRANSLATION",
        text: "第一段中文",
      })
    )
  })

  it("applies a subtitle max-character override", async () => {
    const text = [
      "00:00:01:00\t00:00:05:00\t來源",
      "A".repeat(51),
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
      ruleFilters: ["MAX_CHARS"],
      maxChars: 50,
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MAX_CHARS",
        actual: 51,
        maxAllowed: 50,
      })
    )
  })

  it("returns MAX_CHARS metrics for news SUPER lines", async () => {
    const text = [
      "Intro line.",
      "/*SUPER:",
      "super meta line",
      "*/",
      "Short line.",
      "Another line.",
      "",
      "VO line.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
    })) as Metric[]

    const maxChars = output.filter((metric) => metric.type === "MAX_CHARS")
    expect(maxChars.map((metric) => metric.lineIndex)).toEqual([4, 5])
    expect(maxChars.every((metric) => metric.maxAllowed === 45)).toBe(true)
  })

  it("checks news SUPER CPS using seconds before or after the block", async () => {
    const text = [
      "(2，Lana Mahmoud Haidar AISwaferi)",
      "/*SUPER:",
      "第一個字卡//",
      "*/",
      "This first translated SUPER is deliberately long.",
      "",
      "/*SUPER:",
      "第二個字卡//",
      "*/",
      "This second translated SUPER is deliberately long.",
      "(2s)",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MAX_CPS", "NUMBER_STYLE"],
      maxCps: 10,
    })) as Metric[]

    expect(output).toEqual([
      expect.objectContaining({
        type: "MAX_CPS",
        durationFrames: 60,
        text: "This first translated SUPER is deliberately long.",
      }),
      expect.objectContaining({
        type: "MAX_CPS",
        durationFrames: 60,
        text: "This second translated SUPER is deliberately long.",
      }),
    ])
    expect(output.some((metric) => metric.type === "NUMBER_STYLE")).toBe(false)
  })

  it("checks news VO CPS using a marker time range", async () => {
    const text = [
      "0130-0142",
      "這是一段旁白。",
      "This translated narration is deliberately long enough for a CPS check.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MAX_CPS"],
      maxCps: 1,
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MAX_CPS",
        durationFrames: 360,
      })
    )
  })

  it("warns when timed news VO is below 14 CPS", async () => {
    const text = [
      "0130-0142",
      "這是一段旁白。",
      "This narration is short.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MIN_CPS"],
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MIN_CPS",
        minCps: 14,
        durationFrames: 360,
      })
    )
  })

  it("accepts an en dash in a timed news VO range", async () => {
    const text = [
      "0130–0142",
      "這是一段旁白。",
      "This narration is short.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MIN_CPS"],
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MIN_CPS",
        durationFrames: 360,
      })
    )
  })

  it("reads a SUPER duration followed by a speaker name", async () => {
    const text = [
      "(2)Mom Yorn",
      "/*SUPER:",
      "居民｜孟元//",
      "慈濟的一切 都讓人深感溫暖",
      "*/",
      "Everything Tzu Chi does is so heartwarming.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MAX_CPS"],
      maxCps: 10,
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MAX_CPS",
        durationFrames: 60,
      })
    )
  })

  it("reads a whitespace-separated SUPER duration and speaker name", async () => {
    const text = [
      "(  9   Lyne Yap)",
      "/*SUPER:",
      "壽星｜廖愛麗//",
      "感謝慈濟給予我這個機會//",
      "*/",
      "I'm grateful to Tzu Chi for giving me this opportunity.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MAX_CPS"],
      maxCps: 1,
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MAX_CPS",
        durationFrames: 270,
      })
    )
  })

  it("reads a Chinese-second SUPER duration followed by a speaker name", async () => {
    const text = [
      "(12秒 Marnel Cuesta)",
      "/*SUPER:",
      "受訪者｜人物//",
      "這是一段訪談內容//",
      "*/",
      "This translated SUPER is deliberately long enough for a CPS check.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["MAX_CPS"],
      maxCps: 1,
    })) as Metric[]

    expect(output).toContainEqual(
      expect.objectContaining({
        type: "MAX_CPS",
        durationFrames: 360,
      })
    )
  })

  it("returns missing-translation findings for untranslated news blocks", async () => {
    const text = [
      "1_0001",
      "這是一段旁白",
      "",
      "/*SUPER:",
      "人物名稱//",
      "這是一段字卡",
      "*/",
      "",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toMatchObject([
      {
        type: "MISSING_TRANSLATION",
        lineIndex: 1,
        blockType: "vo",
        text: "這是一段旁白",
      },
      {
        type: "MISSING_TRANSLATION",
        lineIndex: 4,
        blockType: "super",
        text: "人物名稱// 這是一段字卡",
      },
    ])
  })

  it("does not flag missing translation when VO translation comes after blank spacer lines", async () => {
    const text = [
      "2_0059",
      "賴斯教授，在1996年對C型肝炎病毒的關鍵性發現，推動了藥物研發，讓C型肝炎從不治之症，轉變為可治療的疾病，全球有超過數百萬患者，都因此受惠。",
      "",
      "Back in 1996, Charles Rice made a key breakthrough in hepatitis C research.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some((metric) => metric.type === "MISSING_TRANSLATION")
    ).toBe(false)
  })

  it("does not treat full-width parenthetical notes as VO blocks", async () => {
    const text = [
      "（字：規畫五層樓建築，預計兩年後完工，服務大馬尼拉南部一千萬人口。）",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some((metric) => metric.type === "MISSING_TRANSLATION")
    ).toBe(false)
  })

  it("does not flag missing translation when NS marker appears between source and translation", async () => {
    const text = [
      "5_0203",
      "不只如此，志工還為阿媽換上了新裝，慎重打扮，滿屋子充滿歡樂的歌聲，是阿媽送給志工們的回禮",
      "NS",
      "Volunteers helped dress her up, and she filled the home with song in return.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some((metric) => metric.type === "MISSING_TRANSLATION")
    ).toBe(false)
  })

  it("does not flag missing translation when multiple VO source paragraphs map to one translation", async () => {
    const text = [
      "2_0059",
      "賴斯教授，在1996年對C型肝炎病毒的關鍵性發現，推動了藥物研發，讓C型肝炎從不治之症，轉變為可治療的疾病，全球有超過數百萬患者，都因此受惠。",
      "",
      "雖然不是第一次造訪台灣，但是對於台灣的肝炎防治成果，與未來的相關研究，他也給予肯定。",
      "",
      "Back in 1996, Charles Rice made a key breakthrough in hepatitis C research that helped drive new treatments, turning it from an incurable disease into one that can be treated and benefiting millions worldwide. Even though this isn't his first time in Taiwan, he also praised its progress in hepatitis prevention and future research.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some((metric) => metric.type === "MISSING_TRANSLATION")
    ).toBe(false)
  })

  it("honors a skip marker after a closing marker without a SUPER opener", async () => {
    const output = await runAnalysis("拉一把 苦難化為成長養分\n*/\n~", {
      type: "news",
      mode: "findings",
      ruleFilters: ["MISSING_TRANSLATION"],
    })
    expect(output).toEqual([])
  })

  it("skips SUPER missing-translation when a tilde placeholder is present", async () => {
    const text = [
      "1_0001",
      "這是一段旁白",
      "",
      "/*SUPER:",
      "人物名稱//",
      "這是一段字卡",
      "*/",
      "~",
      "",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toMatchObject([
      {
        type: "MISSING_TRANSLATION",
        lineIndex: 1,
        blockType: "vo",
        text: "這是一段旁白",
      },
    ])
    expect(
      output.some(
        (metric) =>
          metric.type === "MISSING_TRANSLATION" &&
          metric.blockType === "super"
      )
    ).toBe(false)
  })

  it("skips VO missing-translation when a tilde placeholder is present", async () => {
    const text = ["老師NS+小孩重複NS", "~", ""].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some((metric) => metric.type === "MISSING_TRANSLATION")
    ).toBe(false)
  })

  it("returns news marker findings for bad format, order, and backward time", async () => {
    const text = [
      "1_0010",
      "First sentence.",
      "",
      "3_0008",
      "Second sentence.",
      "",
      "bad_marker",
      "Third sentence.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "NEWS_MARKER",
          lineIndex: 3,
          markerRaw: "3_0008",
          ruleCode: "NON_SEQUENTIAL_INDEX",
        }),
        expect.objectContaining({
          type: "NEWS_MARKER",
          lineIndex: 3,
          markerRaw: "3_0008",
          ruleCode: "NON_INCREASING_TIME",
        }),
        expect.objectContaining({
          type: "NEWS_MARKER",
          lineIndex: 6,
          markerRaw: "bad_marker",
          ruleCode: "INVALID_FORMAT",
        }),
      ])
    )
  })

  it("does not return news marker findings for markers before SUPER blocks", async () => {
    const text = [
      "1_0001",
      "/*SUPER:",
      "人物名稱//",
      "*/",
      "Super line.",
      "",
      "VO line.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output.some((metric) => metric.type === "NEWS_MARKER")).toBe(false)
  })

  it("returns PEOPLE findings for swapped order and inconsistent title casing", async () => {
    const text = [
      "PEOPLE:",
      "病患 | 王大明",
      "Patient care coordinator",
      "Alex Wang",
      "",
      "醫師 | 陳醫師",
      "Dr. Chen",
      "Chief physician Director",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toMatchObject([
      {
        type: "PEOPLE",
        lineIndex: 2,
        ruleCode: "NAME_TITLE_ORDER",
      },
      {
        type: "PEOPLE",
        lineIndex: 7,
        ruleCode: "TITLE_CAPITALIZATION_INCONSISTENT",
      },
    ])
  })

  it("allows proper-noun phrase casing in PEOPLE titles", async () => {
    const text = [
      "PEOPLE:",
      "慈濟志工 | 伊莉莎白",
      "Elizabeth DuPont",
      "Tzu Chi volunteer",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some(
        (metric) =>
          metric.type === "PEOPLE" &&
          metric.ruleCode === "TITLE_CAPITALIZATION_INCONSISTENT"
      )
    ).toBe(false)
  })

  it("checks number style in English PEOPLE lines but not the source label", async () => {
    const text = [
      "PEOPLE:",
      "第6里里長｜人物",
      "Alex Wang",
      "Coordinator for 3 teams",
    ].join("\n")

    const output = await runAnalysis(text, {
      type: "news",
      mode: "findings",
      ruleFilters: ["NUMBER_STYLE"],
    })

    expect(output).toMatchObject([{ type: "NUMBER_STYLE", token: "3", lineIndex: 3 }])
  })

  it("allows official PEOPLE titles in title case", async () => {
    const text = [
      "PEOPLE:",
      "慈濟北加州分會副執行長 | 段岱佳",
      "Tina Tuan",
      "Deputy Executive Director",
      "Tzu Chi USA Northwest Region",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some(
        (metric) =>
          metric.type === "PEOPLE" &&
          metric.ruleCode === "TITLE_CAPITALIZATION_INCONSISTENT"
      )
    ).toBe(false)
  })

  it.each([
    ["Lyne Yap", "Lyne Yap's daughter"],
    ["Leanne Yap-Li", "Leanne Yap-Li's daughter"],
    ["Alex Wang", "Sewing student from Sunbarsi Village"],
    ["Jamie Chen", "Sewing student from Mahilwa Village"],
  ])("allows proper names in sentence-case PEOPLE titles", async (name, title) => {
    const text = [
      "PEOPLE:",
      "受訪者 | 人物",
      name,
      title,
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some(
        (metric) =>
          metric.type === "PEOPLE" &&
          metric.ruleCode === "TITLE_CAPITALIZATION_INCONSISTENT"
      )
    ).toBe(false)
  })

  it("recognizes capitalized hyphenated surnames in PEOPLE names", async () => {
    const text = [
      "PEOPLE:",
      "GMA卡普索基金會執行副總裁 | 瑞姬",
      "Rikki Escudero-Catibog",
      "Executive Vice President",
      "GMA Kapuso Foundation",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(
      output.some(
        (metric) =>
          metric.type === "PEOPLE" && metric.ruleCode === "NAME_TITLE_ORDER"
      )
    ).toBe(false)
  })

  it("still flags inconsistent casing in PEOPLE titles", async () => {
    const text = [
      "PEOPLE:",
      "行政主管 | 王大明",
      "Alex Wang",
      "Deputy executive Director",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toMatchObject([
      {
        type: "PEOPLE",
        lineIndex: 3,
        ruleCode: "TITLE_CAPITALIZATION_INCONSISTENT",
      },
    ])
  })

  it("returns PEOPLE findings for missing English name and title", async () => {
    const text = [
      "PEOPLE:",
      "病患 | 羅伯托",
      "Patient coordinator",
      "",
      "醫師 | 林醫師",
      "Dr. Lin",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toMatchObject([
      {
        type: "PEOPLE",
        lineIndex: 2,
        ruleCode: "MISSING_EN_NAME",
      },
      {
        type: "PEOPLE",
        lineIndex: 5,
        ruleCode: "MISSING_EN_TITLE",
      },
    ])
  })

  it("treats single-word role labels as titles, not names", async () => {
    const text = [
      "PEOPLE:",
      "學員 | 納吉",
      "Teacher",
      "Islam Naji",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expect(output).toMatchObject([
      {
        type: "PEOPLE",
        lineIndex: 2,
        ruleCode: "NAME_TITLE_ORDER",
      },
    ])
    expect(
      output.some(
        (metric) =>
          metric.type === "PEOPLE" &&
          metric.ruleCode === "TITLE_CAPITALIZATION_INCONSISTENT"
      )
    ).toBe(false)
  })

  it("returns only CPS metrics for subs metrics mode", async () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Short line.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Another line.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
    })) as Metric[]

    expect(output).toHaveLength(2)
    expect(output.map((metric) => metric.type)).toEqual(["CPS", "CPS"])
    expect(output.map((metric) => metric.lineIndex)).toEqual([1, 3])
  })

  it("can filter subs metrics by CPS family rule filter", async () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Short line.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Another line.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      ruleFilters: ["MAX_CPS"],
    })) as Metric[]

    expect(output).toHaveLength(2)
    expect(output.map((metric) => metric.type)).toEqual(["CPS", "CPS"])
    expect(output.map((metric) => metric.lineIndex)).toEqual([1, 3])
  })

  it("returns findings in findings mode", async () => {
    const text = [
      "00:00:01:00\t00:00:03:00\tMarker",
      "Hi",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
    })) as Metric[]

    expect(output.some((metric) => metric.type === "CPS")).toBe(false)
    expect(output.some((metric) => metric.type === "MIN_CPS")).toBe(true)
  })

  it("respects custom minCps in findings mode", async () => {
    const text = [
      "00:00:01:00\t00:00:03:00\tMarker",
      "Hi",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
      minCps: 1,
    })) as Metric[]

    expect(output.some((metric) => metric.type === "MIN_CPS")).toBe(false)
  })

  it("uses full default subs findings set in findings mode", async () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "  This should drift—apart and I can’t ignore it.",
      "00:00:03:00\t00:00:04:00\tMarker",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
    })) as Metric[]

    expect(output.some((metric) => metric.type === "LEADING_WHITESPACE")).toBe(true)
    expect(output.some((metric) => metric.type === "DASH_STYLE")).toBe(true)
    expect(output.some((metric) => metric.type === "QUOTE_STYLE")).toBe(true)
    expect(output.some((metric) => metric.type === "BLOCK_STRUCTURE")).toBe(true)
  })

  it("includes merge-candidate findings for near-identical close cues", async () => {
    const text = [
      "00:00:08:00\t00:00:09:00\tMarker",
      "Gap text",
      "00:00:10:00\t00:00:11:00\tMarker",
      "Gap text.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
    })) as Metric[]

    expect(output.some((metric) => metric.type === "MERGE_CANDIDATE")).toBe(true)
  })

  it("includes baseline findings in subs findings mode when baseline text is provided", async () => {
    const baseline = [
      "00:00:01:00\t00:00:02:00\tSRC1",
      "First line.",
    ].join("\n")

    const current = [
      "00:00:01:00\t00:00:02:00\tSRC1 changed",
      "First line.",
    ].join("\n")

    const output = (await runAnalysis(current, {
      type: "subs",
      mode: "findings",
      baselineText: baseline,
      ruleFilters: ["BASELINE"],
    })) as Metric[]

    expect(output.some((metric) => metric.type === "BASELINE")).toBe(true)
  })

  it("supports text findings mode on English-only lines without timestamps", async () => {
    const text = [
      "這一行中文應該被忽略 123",
      "This line is definitely longer than the configured maximum character count for one subtitle row.",
      "  Another English line with leading spaces.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "text" as any,
      mode: "findings",
    } as any)) as Metric[]

    expect(output.some((metric) => metric.type === "MAX_CHARS")).toBe(true)
    expect(output.some((metric) => metric.type === "LEADING_WHITESPACE")).toBe(true)
    expect(
      output.some(
        (metric) =>
          "text" in metric &&
          typeof metric.text === "string" &&
          metric.text.includes("中文")
      )
    ).toBe(false)
  })

  it("includes punctuation findings in text mode defaults", async () => {
    const text = [
      "First sentence without ending",
      "Second Sentence starts with capital",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "text" as any,
      mode: "findings",
    } as any)) as Metric[]

    expect(output.some((metric) => metric.type === "PUNCTUATION")).toBe(true)
  })

  it("does not apply style rules to timestamp-row source text", async () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tthis source has 5 percent and can’t use em—dash",
      "Clean translation line.",
      "00:00:02:00\t00:00:03:00\tanother source line with 7 percent",
      "Another clean translation line.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
    })) as Metric[]

    expect(output.some((metric) => metric.type === "NUMBER_STYLE")).toBe(false)
    expect(output.some((metric) => metric.type === "PERCENT_STYLE")).toBe(false)
    expect(output.some((metric) => metric.type === "DASH_STYLE")).toBe(false)
    expect(output.some((metric) => metric.type === "QUOTE_STYLE")).toBe(false)
  })

  it("ignores multi-line reference URL blocks in text mode", async () => {
    const text = [
      "https://example.com/source/with-5-percent-and—dash",
      "訪趙可式博士談安寧療護",
      "An Interview with Dr. Chao Co-shi: Hospice and Palliative Nursing",
      "",
      "This clean translation line should be checked.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "text",
      mode: "findings",
    })) as Metric[]

    expectNoStyleRuleFindings(output)
    expect(output.some((metric) => metric.type === "PUNCTUATION")).toBe(false)
  })

  it("ignores reference URL blocks in subs mode", async () => {
    const text = [
      "00:00:01:00\t00:00:02:00\t中",
      "https://example.com/source/with-5-percent-and—dash",
      "00:00:02:00\t00:00:03:00\t中",
      "this note has 5 percent and can’t be trusted.",
      "00:00:03:00\t00:00:04:00\t中",
      "This clean translation line should be checked.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
    })) as Metric[]

    expectNoStyleRuleFindings(output)
  })

  it("ignores reference URL lines and their note lines in news mode", async () => {
    const text = [
      "1_0001",
      "這是來源文字",
      "https://example.com/source/with-5-percent-and—dash",
      "this note has 5 percent and can’t be trusted.",
      "This clean translation line should be checked.",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "news",
      mode: "findings",
    })) as Metric[]

    expectNoStyleRuleFindings(output)
  })

  it("does not flag missing punctuation before capital for A-prefix romanized names", async () => {
    const text = [
      "00:09:37:09\t00:09:39:22\t因為緣分不足",
      "But unfortunately, it just wasn't meant to be---",
      "00:09:39:22\t00:09:42:11\t婆婆就是不喜歡阿布",
      "A Guang's mother didn't like A Bu,",
    ].join("\n")

    const output = (await runAnalysis(text, {
      type: "subs",
      mode: "findings",
      ruleFilters: ["PUNCTUATION"],
    })) as Metric[]

    expect(
      output.some(
        (metric) =>
          metric.type === "PUNCTUATION" &&
          metric.ruleCode === "MISSING_PUNCTUATION_BEFORE_CAPITAL"
      )
    ).toBe(false)
  })
})
