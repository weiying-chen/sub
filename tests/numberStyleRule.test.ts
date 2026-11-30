import { describe, it, expect } from "vitest"
import { analyzeLines } from "../src/analysis/analyzeLines"
import { numberStyleRule } from "../src/analysis/numberStyleRule"

describe("numberStyleRule", () => {
  it("flags digit/word violations and ignores sentence starts + time", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "This is 5 examples.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "This is eleven examples.",
      "00:00:03:00\t00:00:04:00\tMarker",
      "Eleven examples start a sentence.",
      "00:00:04:00\t00:00:05:00\tMarker",
      "It happened at 3:30 yesterday.",
      "00:00:05:00\t00:00:06:00\tMarker",
      "We saw 12 birds.",
      "00:00:06:00\t00:00:07:00\tMarker",
      "12 birds landed.",
      "00:00:07:00\t00:00:08:00\tMarker",
      "Twenty two birds landed.",
      "00:00:08:00\t00:00:09:00\tMarker",
      "We raised 1,000 dollars.",
      "00:00:08:10\t00:00:09:10\tMarker",
      "If we can make it five-two-seven.",
      "00:00:09:00\t00:00:10:00\tMarker",
      "About 10,000 people attended.",
      "00:00:10:00\t00:00:11:00\tMarker",
      "It rose 5 percent this year.",
      "00:00:11:00\t00:00:12:00\tMarker",
      "It rose 5% last year.",
      "00:00:12:00\t00:00:13:00\tMarker",
      "We spent NT$80 million last year.",
      "00:00:13:00\t00:00:14:00\tMarker",
      "It was 80 million dollars.",
      "00:00:14:00\t00:00:15:00\tMarker",
      "It was eight million dollars.",
      "00:00:15:00\t00:00:16:00\tMarker",
      "the past twenty years.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")
    const tokens = findings.map((f) => f.token).sort()
    expect(tokens).toEqual(["12", "5", "eight million", "eleven", "twenty"])

    const byToken = new Map(findings.map((f) => [f.token, f]))
    expect(byToken.get("5")?.expected).toBe("words")
    expect(byToken.get("5")?.found).toBe("digits")
    expect(byToken.get("eleven")?.expected).toBe("digits")
    expect(byToken.get("eleven")?.found).toBe("words")
    expect(byToken.get("12")?.expected).toBe("words")
    expect(byToken.get("12")?.found).toBe("digits")
    expect(byToken.get("twenty")?.expected).toBe("digits")
    expect(byToken.get("twenty")?.found).toBe("words")
    expect(byToken.get("Twenty two")).toBeUndefined()
    expect(byToken.get("eight million")?.expected).toBe("digits")
  })

  it("ignores digit ranges in statistical age phrases", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "They are quite common among kids aged 3 to 17.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "The survey covered children ages 3-17.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("ignores statistical ratio phrases like three in a thousand", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "About three in a thousand babies have hearing loss.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "About 3 in 1,000 babies have hearing loss.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("ignores coordinated numeric lists with a shared unit", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "with full evaluations at 6, 12, and 24 months.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "follow-up visits at six, twelve, and twenty-four months.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("uses numeral style for coordinated numbers sharing a unit", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "It may happen 5 or 10 years from now.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "The program accepts 10 or 5 participants.",
      "00:00:03:00\t00:00:04:00\tMarker",
      "The children were ages 5–10 years.",
      "00:00:04:00\t00:00:05:00\tMarker",
      "We sent 5 volunteers back after 10 years.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings.map((finding) => finding.token)).toEqual(["5", "10"])
    expect(findings.every((finding) => finding.text === "We sent 5 volunteers back after 10 years.")).toBe(true)
  })

  it("ignores coordinated AM/PM times with a shared suffix", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "The top-performing students went to bed between 10 and 11 p.m.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("ignores coordinated AM/PM times split across subtitle cues", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "the top-performing students went to bed between 10 and",
      "00:00:02:00\t00:00:03:00\tMarker",
      "11 p.m. and slept seven to nine hours a night.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("ignores measurement ranges with decimal endpoints", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "and measures over 0.5 to about 1 centimeter,",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("ignores sentence-start non-round comma numbers", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "36,500 square kilometers versus 41,400,",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("flags sentence-start round comma numbers", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "10,000 people attended.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(1)
    expect(findings[0]?.token).toBe("10,000")
  })

  it("ignores Level <number> clinical labels", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "He was diagnosed with Level 3 autism,",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("flags small measurement abbreviations like kg", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Each blanket weighed nearly 5 kg.",
      "00:00:02:00\t00:00:03:00\tMarker",
      "The load was 12 kg total.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(1)
    expect(findings[0]?.token).toBe("5")
  })

  it("allows digits in hyphenated measurement adjectives", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "They worked beside a 10-meter-deep pit.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })

  it("allows digits in hyphenated compound dimensions", () => {
    const text = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "The scan showed a 7-by-5-centimeter mass.",
    ].join("\n")

    const metrics = analyzeLines(text, [numberStyleRule()])
    const findings = metrics.filter((m) => m.type === "NUMBER_STYLE")

    expect(findings).toHaveLength(0)
  })
})
