import { join } from "node:path"
import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import {
  parseWatchAllArgs,
  resolveWatchAllTarget,
  selectRecentProjectFolders,
} from "../src/cli/watchAllCore"

describe("watch-all CLI", () => {
  it("uses the current directory when no root is provided", () => {
    expect(parseWatchAllArgs([])).toMatchObject({
      rootPath: ".",
    })
  })

  it("has a cwd-independent executable shebang", () => {
    const source = readFileSync(
      new URL("../src/cli/watchAll.ts", import.meta.url),
      "utf8"
    )
    const firstLine = source.split(/\r?\n/, 1)[0]

    expect(firstLine.startsWith("#!")).toBe(true)
    expect(firstLine).toContain("readlink -f")
    expect(firstLine).toContain("node_modules/.bin/tsx")
  })

  it("parses a root and shared checker options", () => {
    expect(
      parseWatchAllArgs([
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
      watchEntireTree: false,
    })
  })

  it("supports watching the entire tree explicitly", () => {
    expect(parseWatchAllArgs(["/work/text", "--all"])).toMatchObject({
      watchEntireTree: true,
    })
  })

  it("selects the two most recently modified project folders", () => {
    expect(
      selectRecentProjectFolders(
        [
          { path: "/work/text/subs/older", modifiedMs: 10 },
          { path: "/work/text/subs/newest", modifiedMs: 30 },
          { path: "/work/text/subs/middle", modifiedMs: 20 },
        ],
        2
      )
    ).toEqual(["/work/text/subs/newest", "/work/text/subs/middle"])
  })

  it("ignores hidden folders when selecting recent projects", () => {
    expect(
      selectRecentProjectFolders(
        [
          { path: "/work/text/subs/.git", modifiedMs: 30 },
          { path: "/work/text/subs/current", modifiedMs: 20 },
        ],
        2
      )
    ).toEqual(["/work/text/subs/current"])
  })

  it("supports an explicitly typed subtree", () => {
    expect(parseWatchAllArgs(["/work/current", "--type", "news"])).toMatchObject({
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
    expect(resolveWatchAllTarget(root, join(root, relativePath))).toMatchObject({
      type,
    })
  })

  it("infers the profile when the root itself is a profile directory", () => {
    expect(
      resolveWatchAllTarget("/work/text/news", "/work/text/news/body.txt")
    ).toMatchObject({ type: "news" })
  })

  it("uses an explicit profile for an arbitrary root", () => {
    expect(
      resolveWatchAllTarget("/work/current", "/work/current/body.txt", "news")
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
    expect(resolveWatchAllTarget("/work/text", path)).toBeNull()
  })
})
