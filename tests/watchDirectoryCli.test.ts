import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { mkdtemp, mkdir, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { describe, expect, it } from "vitest"

function waitForOutput(
  child: ChildProcessWithoutNullStreams,
  output: { value: string },
  pattern: RegExp,
  timeoutMs = 5000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${pattern}: ${output.value}`))
    }, timeoutMs)
    const inspect = () => {
      if (!pattern.test(output.value)) return
      clearTimeout(timeout)
      child.stdout.off("data", inspect)
      child.stderr.off("data", inspect)
      resolve()
    }
    child.stdout.on("data", inspect)
    child.stderr.on("data", inspect)
    inspect()
  })
}

describe("watch directory CLI", () => {
  it("checks a changed News file and keeps watching", async () => {
    const root = await mkdtemp(join(tmpdir(), "watch directory-"))
    const newsDir = join(root, "news")
    const filePath = join(newsDir, "body.txt")
    await mkdir(newsDir)
    await writeFile(filePath, "Initial text.", "utf8")

    const child = spawn(
      process.execPath,
      ["--import", "tsx", "src/cli/watch.ts", root],
      {
        cwd: process.cwd(),
        env: { ...process.env, FORCE_COLOR: "0" },
        stdio: "pipe",
      }
    )
    const output = { value: "" }
    child.stdout.on("data", (chunk) => {
      output.value += String(chunk)
    })
    child.stderr.on("data", (chunk) => {
      output.value += String(chunk)
    })

    try {
      await waitForOutput(child, output, /Waiting for changes/)
      await writeFile(filePath, "Updated text.", "utf8")
      await waitForOutput(child, output, /watching .*body\.txt \(news\)[\s\S]*OK/)
      expect(child.exitCode).toBeNull()
    } finally {
      child.kill("SIGTERM")
    }
  }, 10000)

  it("watches nested episodes without a project limit", async () => {
    const root = await mkdtemp(join(tmpdir(), "watch directory-recent-"))
    const subsDir = join(root, "subs")
    const projects = ["older", "middle", "newest"]
    await mkdir(subsDir)
    for (const [index, project] of projects.entries()) {
      const projectDir = join(subsDir, project, "episode")
      await mkdir(projectDir, { recursive: true })
      await writeFile(join(projectDir, "episode.txt"), "Initial text.", "utf8")
      const modified = new Date(1_700_000_000_000 + index * 1000)
      await utimes(projectDir, modified, modified)
    }

    const child = spawn(
      process.execPath,
      ["--import", resolve("node_modules/tsx/dist/loader.mjs"), resolve("src/cli/watch.ts")],
      {
        cwd: root,
        env: { ...process.env, FORCE_COLOR: "0" },
        stdio: "pipe",
      }
    )
    const output = { value: "" }
    child.stdout.on("data", (chunk) => {
      output.value += String(chunk)
    })
    child.stderr.on("data", (chunk) => {
      output.value += String(chunk)
    })

    try {
      await waitForOutput(child, output, /Waiting for changes/)
      const olderFile = join(subsDir, "older", "episode", "episode.txt")
      await writeFile(olderFile, "Updated text.", "utf8")
      await waitForOutput(child, output, /watching .*older\/episode\/episode\.txt \(subs\)/)
      expect(child.exitCode).toBeNull()
    } finally {
      child.kill("SIGTERM")
    }
  }, 10000)
})
