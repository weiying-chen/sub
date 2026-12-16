import { describe, it, expect } from "vitest"

import { parseNews, parseSubs, parseText } from "../src/analysis/segments"

describe("parseSubs", () => {
  it("returns translation segments anchored to translation lines", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Hello world.",
      "",
      "00:00:02:00\t00:00:03:00\tMarker",
      "Second line.",
      "00:00:03:00\t00:00:04:00\tMarker",
      "",
      "00:00:04:00\t00:00:05:00\tMarker",
      "Third line.",
    ].join("\n")

    const segments = parseSubs(text)

    expect(segments.find((s) => s.lineIndex === 1)?.translation).toBe("Hello world.")
    expect(segments.find((s) => s.lineIndex === 4)?.translation).toBe("Second line.")
    expect(segments.find((s) => s.lineIndex === 8)?.translation).toBe("Third line.")
  })

  it("recognizes timestamp lines with leading markers", () => {
    const text = [
      "XXX 00:00:01:00\t00:00:02:00\tMarker",
      "Hello world.",
    ].join("\n")

    const segments = parseSubs(text)

    expect(segments).toHaveLength(1)
    expect(segments[0]?.lineIndex).toBe(1)
    expect(segments[0]?.translation).toBe("Hello world.")
  })
})

describe("parseNews", () => {
  it("tags VO/SUPER blocks and ignores non-content lines", () => {
    const text = [
      "1_0001",
      "(metadata)",
      "First sentence.",
      "",
      "/*SUPER:",
      "super meta line",
      "*/",
      "Super line one.",
      "Super line two.",
      "",
      "Trailing VO line.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 2,
        lineIndexEnd: 2,
        translation: "First sentence.",
        blockType: "vo",
        marker: { raw: "1_0001", index: 1, time: 1, valid: true, lineIndex: 0 },
      },
      {
        lineIndex: 7,
        lineIndexEnd: 8,
        translation: "Super line one. Super line two.",
        blockType: "super",
      },
      {
        lineIndex: 10,
        lineIndexEnd: 10,
        translation: "Trailing VO line.",
        blockType: "vo",
      },
    ])
  })

  it("keeps untranslated VO and SUPER blocks as segments with empty targets", () => {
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

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 1,
        lineIndexEnd: 1,
        translation: "",
        blockType: "vo",
        targetLines: [],
        sourceText: "這是一段旁白",
      },
      {
        lineIndex: 4,
        lineIndexEnd: 5,
        translation: "",
        blockType: "super",
        targetLines: [],
        sourceText: "人物名稱// 這是一段字卡",
      },
    ])
  })

  it("keeps VO source and translation in one segment when separated by blank lines", () => {
    const text = [
      "2_0059",
      "賴斯教授，在1996年對C型肝炎病毒的關鍵性發現，推動了藥物研發，讓C型肝炎從不治之症，轉變為可治療的疾病，全球有超過數百萬患者，都因此受惠。",
      "",
      "Back in 1996, Charles Rice made a key breakthrough in hepatitis C research.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 3,
        lineIndexEnd: 3,
        blockType: "vo",
        sourceText:
          "賴斯教授，在1996年對C型肝炎病毒的關鍵性發現，推動了藥物研發，讓C型肝炎從不治之症，轉變為可治療的疾病，全球有超過數百萬患者，都因此受惠。",
        translation: "Back in 1996, Charles Rice made a key breakthrough in hepatitis C research.",
      },
    ])
  })

  it("keeps consecutive VO source paragraphs and one following translation in one segment", () => {
    const text = [
      "2_0059",
      "賴斯教授，在1996年對C型肝炎病毒的關鍵性發現，推動了藥物研發，讓C型肝炎從不治之症，轉變為可治療的疾病，全球有超過數百萬患者，都因此受惠。",
      "",
      "雖然不是第一次造訪台灣，但是對於台灣的肝炎防治成果，與未來的相關研究，他也給予肯定。",
      "",
      "Back in 1996, Charles Rice made a key breakthrough in hepatitis C research that helped drive new treatments, turning it from an incurable disease into one that can be treated and benefiting millions worldwide. Even though this isn't his first time in Taiwan, he also praised its progress in hepatitis prevention and future research.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 5,
        lineIndexEnd: 5,
        blockType: "vo",
        sourceText:
          "賴斯教授，在1996年對C型肝炎病毒的關鍵性發現，推動了藥物研發，讓C型肝炎從不治之症，轉變為可治療的疾病，全球有超過數百萬患者，都因此受惠。 雖然不是第一次造訪台灣，但是對於台灣的肝炎防治成果，與未來的相關研究，他也給予肯定。",
        translation: "Back in 1996, Charles Rice made a key breakthrough in hepatitis C research that helped drive new treatments, turning it from an incurable disease into one that can be treated and benefiting millions worldwide. Even though this isn't his first time in Taiwan, he also praised its progress in hepatitis prevention and future research.",
      },
    ])
  })

  it("ignores parenthetical note lines between VO source and translation", () => {
    const text = [
      "1_0005",
      "擁有500年歷史，被喻為墨西哥現今，最早期的天主教堂之一，聖塞巴斯蒂安殉道者堂，敞開大門，提供慈濟舉辦浴佛。有木工師傅，雕刻了三朵木製蓮花。",
      "(前置的照片鋪陳一段搭音樂)",
      "In Mexico City, Mexico, a 500-year-old Catholic church opens its doors for Tzu Chi's Buddha Bathing Ceremony. A local carpenter carves three wooden lotus flowers for the event.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 3,
        lineIndexEnd: 3,
        blockType: "vo",
        marker: { raw: "1_0005", index: 1, time: 5, valid: true, lineIndex: 0 },
        sourceText:
          "擁有500年歷史，被喻為墨西哥現今，最早期的天主教堂之一，聖塞巴斯蒂安殉道者堂，敞開大門，提供慈濟舉辦浴佛。有木工師傅，雕刻了三朵木製蓮花。",
        translation:
          "In Mexico City, Mexico, a 500-year-old Catholic church opens its doors for Tzu Chi's Buddha Bathing Ceremony. A local carpenter carves three wooden lotus flowers for the event.",
      },
    ])
  })

  it("marks SUPER blocks with tilde placeholders as translation-skip segments", () => {
    const text = [
      "/*SUPER:",
      "人物名稱//",
      "這是一段字卡",
      "*/",
      "~",
      "",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 1,
        lineIndexEnd: 2,
        blockType: "super",
        skipTranslation: true,
        targetLines: [],
        sourceText: "人物名稱// 這是一段字卡",
      },
    ])
  })

  it("marks VO blocks with tilde placeholders as translation-skip segments", () => {
    const text = ["老師NS+小孩重複NS", "~", ""].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 0,
        lineIndexEnd: 0,
        blockType: "vo",
        skipTranslation: true,
        targetLines: [],
        sourceText: "老師NS+小孩重複NS",
      },
    ])
  })

  it("keeps a multiline parenthesized question and its reply in the SUPER", () => {
    const target = ["(How do you feel about getting", "the blankets today?)", "Very good."]
    const segments = parseNews([
      "(10秒 Speaker Name)433",
      "/*SUPER:",
      "受訪者｜人物//",
      "今天拿到毛毯感覺如何",
      "*/",
      ...target,
    ].join("\n"))

    expect(segments.map(({ blockType, translation }) => ({ blockType, translation })))
      .toEqual([{ blockType: "super", translation: target.join(" ") }])
  })

  it("reads a named SUPER duration even with trailing numeric metadata", () => {
    const segments = parseNews([
      "(10秒 Speaker Name)433",
      "/*SUPER:",
      "受訪者｜人物//",
      "*/",
      "Thanks for the blankets.",
    ].join("\n"))

    expect(segments).toMatchObject([
      { blockType: "super", startFrames: 0, endFrames: 300 },
    ])
  })

  it("treats parenthesized English lines as SUPER translations", () => {
    const text = [
      "/*SUPER:",
      "環保志工｜//",
      "(恭喜妳 想要說些什麼嗎)//",
      "謝謝 也藉此邀請大家//",
      "我們要繼續回收 讓我們的社區更乾淨",
      "*/",
      "(Congratulations! Anything you'd like to say?)",
      "Thank you. I'd also like to invite everyone to",
      "keep recycling and help keep",
      "our community clean.",
      "",
    ].join("\n")

    const segments = parseNews(text)
    const superSegment = segments.find((segment) => segment.blockType === "super")

    expect(superSegment?.sourceText).toContain("環保志工｜//")
    expect(superSegment?.targetLines?.map((line) => line.lineText)).toEqual([
      "(Congratulations! Anything you'd like to say?)",
      "Thank you. I'd also like to invite everyone to",
      "keep recycling and help keep",
      "our community clean.",
    ])
  })

  it("treats leading parenthetical notes followed by English as SUPER translations", () => {
    const text = [
      "(NS)(6秒)",
      "/*SUPER:",
      "墨西哥慈濟志工    洪良岱//",
      "開始 嗚啦 是這樣嗎",
      "*/",
      "(Vocalizing) Like this?",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        blockType: "super",
        sourceText: "墨西哥慈濟志工    洪良岱// 開始 嗚啦 是這樣嗎",
        translation: "(Vocalizing) Like this?",
      },
    ])
  })

  it("ignores all content after REPORT blocks", () => {
    const text = [
      "/*REPORT:",
      "宏都拉斯報導｜王以謙 周子歆 製作//",
      "真善美志工",
      "*/",
      "(Choluteca-秋露地佳",
      "Marcovia馬可比亞",
      "Monjaras 夢哈娜村)",
      "This remains report metadata.",
      "",
      "1_0001",
      "接續旁白",
      "Following narration.",
    ].join("\n")

    expect(parseNews(text)).toEqual([])
  })

  it("recognizes SUPER blocks from named labels without a header", () => {
    const text = [
      "(NS 3秒)",
      "大愛電視節目資深企畫｜吳志怡//",
      "在畢業典禮現場//",
      "最令人感動的 不光是//",
      "拿到這張畢業證書//",
      "而是26年來 未曾離開的陪伴//",
      "當有越來越多人 因為教育//",
      "而擁有不同的人生選擇//",
      "改變的 就不光是個人//",
      "而是整個社會",
      "*/",
      "What moves me most at this graduation",
      "isn't just seeing students earn a diploma,",
      "but the support that's never wavered",
      "over the past 26 years.",
      "As education gives more people",
      "new choices in life,",
      "the change goes beyond individuals",
      "and transforms the whole community.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        blockType: "super",
        sourceText: expect.stringContaining("大愛電視節目資深企畫｜吳志怡//"),
        translation:
          "What moves me most at this graduation isn't just seeing students earn a diploma, but the support that's never wavered over the past 26 years. As education gives more people new choices in life, the change goes beyond individuals and transforms the whole community.",
      },
    ])
  })

  it("preserves marker metadata on following news blocks", () => {
    const text = [
      "1_0001",
      "First sentence.",
      "",
      "2_0008",
      "Second sentence.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 1,
        marker: { raw: "1_0001", index: 1, time: 1, valid: true, lineIndex: 0 },
      },
      {
        lineIndex: 4,
        marker: { raw: "2_0008", index: 2, time: 8, valid: true, lineIndex: 3 },
      },
    ])
  })

  it("does not attach markers to following SUPER blocks", () => {
    const text = [
      "1_0001",
      "/*SUPER:",
      "人物名稱//",
      "*/",
      "Super line.",
      "",
      "Trailing VO line.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 4,
        blockType: "super",
      },
      {
        lineIndex: 6,
        blockType: "vo",
      },
    ])
    expect(segments[0]?.marker).toBeUndefined()
    expect(segments[1]?.marker).toBeUndefined()
  })

  it("ignores numbered speaker cues before SUPER blocks", () => {
    const text = [
      "11(Paulina) (Consecrated Sisters of the Most Holy Savior)",
      "(11秒，2324)",
      "/*SUPER:",
      "聖救世會修女｜寶琳娜//",
      "知道這些食物將會送到那麼多人的手中//",
      "*/",
      "Knowing this food will reach so many people.",
    ].join("\n")

    const segments = parseNews(text)

    expect(
      segments.some((segment) =>
        segment.targetLines?.some((line) => line.lineIndex === 0)
      )
    ).toBe(false)
    expect(segments).toMatchObject([
      {
        blockType: "super",
        translation: "Knowing this food will reach so many people.",
      },
    ])
  })

  it("parses PEOPLE entries as dedicated news segments", () => {
    const text = [
      "PEOPLE:",
      "病患 | 王大明",
      "Alex Wang",
      "Patient",
      "",
      "醫師 | 陳醫師",
      "Dr. Chen",
      "Chief Physician",
      "Harbor Clinic",
      "",
      "1_0001",
      "中文內文。",
      "English line.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 1,
        lineIndexEnd: 3,
        blockType: "people",
        superPerson: {
          zhTitle: "病患",
          zhName: "王大明",
          enName: "Alex Wang",
          enTitle: "Patient",
        },
      },
      {
        lineIndex: 5,
        lineIndexEnd: 8,
        blockType: "people",
        superPerson: {
          zhTitle: "醫師",
          zhName: "陳醫師",
          enName: "Dr. Chen",
          enTitle: "Chief Physician",
          organization: "Harbor Clinic",
        },
      },
      {
        lineIndex: 12,
        blockType: "vo",
        sourceText: "中文內文。",
        translation: "English line.",
      },
    ])
  })

  it("parses PEOPLE entries as dedicated news segments", () => {
    const text = [
      "PEOPLE:",
      "病患 | 王大明",
      "Alex Wang",
      "Patient",
      "",
      "1_0001",
      "中文內文。",
      "English line.",
    ].join("\n")

    const segments = parseNews(text)

    expect(segments).toMatchObject([
      {
        lineIndex: 1,
        lineIndexEnd: 3,
        blockType: "people",
        superPerson: {
          zhTitle: "病患",
          zhName: "王大明",
          enName: "Alex Wang",
          enTitle: "Patient",
        },
      },
      {
        lineIndex: 7,
        translation: "English line.",
        sourceText: "中文內文。",
        blockType: "vo",
      },
    ])
  })
})

describe("parseText", () => {
  it("ignores subtitle comment lines", () => {
    const text = [
      "// speaker",
      "This is plain English.",
      "// narrator",
    ].join("\n")

    const segments = parseText(text)

    expect(segments.map((segment) => segment.translation)).toEqual([
      "This is plain English.",
    ])
  })

  it("ignores timestamp rows with XXX prefixes", () => {
    const text = [
      "00:09:52:22\t00:09:53:15\t獅子跟老虎",
      "XXX\t00:09:55:07\t00:09:56:11\tfight or flight",
      "This is plain English.",
    ].join("\n")

    const segments = parseText(text)

    expect(segments.map((segment) => segment.translation)).toEqual([
      "This is plain English.",
    ])
  })

  it("ignores short timestamps and standalone XXX markers in text mode", () => {
    const text = [
      "It's that easy, so why not try it with your next meal?",
      "02:40",
      "XXX",
    ].join("\n")

    const segments = parseText(text)

    expect(segments.map((segment) => segment.translation)).toEqual([
      "It's that easy, so why not try it with your next meal?",
    ])
  })
})
