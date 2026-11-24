import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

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

describe("watch-all CLI", () => {
  it("checks a changed News file and keeps watching", async () => {
    const root = await mkdtemp(join(tmpdir(), "watch-all-"))
    const newsDir = join(root, "news")
    const filePath = join(newsDir, "body.txt")
    await mkdir(newsDir)
    await writeFile(filePath, "Initial text.", "utf8")

    const child = spawn(
      process.execPath,
      ["--import", "tsx", "src/cli/watchAll.ts", root],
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
})
