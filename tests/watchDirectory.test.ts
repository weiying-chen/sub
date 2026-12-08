import { join } from "node:path"
import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import {
  parseWatchDirectoryArgs,
  resolveWatchDirectoryTarget,
} from "../src/cli/watchDirectoryCore"

describe("watch directory CLI", () => {
  it("uses the current directory when no root is provided", () => {
    expect(parseWatchDirectoryArgs([])).toMatchObject({
      rootPath: ".",
    })
  })

  it("has a cwd-independent executable shebang", () => {
    const source = readFileSync(
      new URL("../src/cli/watch.ts", import.meta.url),
      "utf8"
    )
    const firstLine = source.split(/\r?\n/, 1)[0]

    expect(firstLine.startsWith("#!")).toBe(true)
    expect(firstLine).toContain("readlink -f")
    expect(firstLine).toContain("node_modules/.bin/tsx")
  })

  it("parses a root and shared checker options", () => {
    expect(
      parseWatchDirectoryArgs([
        "/work/text",
        "--no-warn",
        "--rule",
        "PUNCTUATION",
        "--join-fragments-only",
      ])
    ).toEqual({
      rootPath: "/work/text",
      type: null,
      includeWarnings: false,
      ruleFilters: ["PUNCTUATION"],
      ignoreEmptyLines: false,
      maxCps: null,
      minCps: null,
      joinCompleteSentences: false,
    })
  })

  it("supports an explicitly typed subtree", () => {
    expect(parseWatchDirectoryArgs(["/work/current", "--type", "news"])).toMatchObject({
      rootPath: "/work/current",
      type: "news",
    })
  })

  it.each([
    ["news/body.txt", "news"],
    ["subs/ev31/episode.txt", "subs"],
    ["docs/doc-38/super.txt", "docs"],
    ["dramas/sy/episode.txt", "dramas"],
  ])("infers %s as %s", (relativePath, type) => {
    const root = "/work/text"
    expect(resolveWatchDirectoryTarget(root, join(root, relativePath))).toMatchObject({
      type,
    })
  })

  it("infers the profile when the root itself is a profile directory", () => {
    expect(
      resolveWatchDirectoryTarget("/work/text/news", "/work/text/news/body.txt")
    ).toMatchObject({ type: "news" })
  })

  it("uses an explicit profile for an arbitrary root", () => {
    expect(
      resolveWatchDirectoryTarget("/work/current", "/work/current/body.txt", "news")
    ).toMatchObject({ type: "news" })
  })

  it.each([
    "/work/text/subs/episode.baseline.txt",
    "/work/text/news/.body.txt",
    "/work/text/news/body.txt~",
    "/work/text/posts/body.txt",
    "/work/outside/body.txt",
    "/work/text/news/body.docx",
  ])("ignores unsupported path %s", (path) => {
    expect(resolveWatchDirectoryTarget("/work/text", path)).toBeNull()
  })
})
