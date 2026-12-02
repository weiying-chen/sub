// @vitest-environment jsdom

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { useEffect, useMemo } from "react"
import { EditorView } from "@codemirror/view"

import App from "../src/App"

const indexCss = readFileSync(join(process.cwd(), "src/index.css"), "utf8")

const cmSpies = vi.hoisted(() => ({
  dispatch: vi.fn(),
  focus: vi.fn(),
  lastExtensions: null as unknown[] | null,
  lastView: null as {
    scrollDOM: { scrollTop: number }
    state: {
      doc: { lines: number; line: (n: number) => { from: number; to: number; text: string } }
      selection: {
        main: { from: number; to: number; head: number }
        ranges: Array<{ from: number; to: number }>
      }
    }
  } | null,
}))

const gutterSpies = vi.hoisted(() => ({
  timestampLinkGutter: vi.fn(() => ({ __mockTimestampLinkGutter: true })),
}))

const fillSubsSpies = vi.hoisted(() => ({
  fillSelectedTimestampSubs: vi.fn(() => ({ remaining: "" })),
}))

vi.mock("../src/cm/timestampLinkGutter", () => ({
  timestampLinkGutter: gutterSpies.timestampLinkGutter,
}))

vi.mock("../src/cm/fillSubs", () => ({
  fillSelectedTimestampSubs: fillSubsSpies.fillSelectedTimestampSubs,
}))

vi.mock("@uiw/react-codemirror", () => ({
  default: ({
    value,
    onChange,
    onCreateEditor,
    extensions,
  }: {
    value: string
    onChange: (value: string) => void
    onCreateEditor?: (view: unknown) => void
    extensions?: unknown[]
  }) => {
    const view = useMemo(() => {
      const lines = value.split("\n")
      const lineHeight = 20
      const starts: number[] = []
      let offset = 0
      for (const line of lines) {
        starts.push(offset)
        offset += line.length + 1
      }

      return {
        state: {
          doc: {
            lines: lines.length,
            line: (n: number) => {
              const i = n - 1
              const text = lines[i] ?? ""
              const from = starts[i] ?? 0
              return { from, to: from + text.length, text }
            },
          },
          selection: {
            main: { from: 0, to: 1, head: 1 },
            ranges: [{ from: 0, to: 1 }],
          },
        },
        lineBlockAt: (pos: number) => {
          for (let n = 1; n <= lines.length; n += 1) {
            const i = n - 1
            const from = starts[i] ?? 0
            const to = from + (lines[i]?.length ?? 0)
            if (pos >= from && pos <= to) {
              const top = i * lineHeight
              return { top, bottom: top + lineHeight }
            }
          }
          const fallbackTop = Math.max(0, lines.length - 1) * lineHeight
          return { top: fallbackTop, bottom: fallbackTop + lineHeight }
        },
        dispatch: cmSpies.dispatch,
        focus: cmSpies.focus,
        contentDOM: {
          focus: vi.fn(),
        },
        scrollDOM: {
          scrollTop: 0,
          scrollHeight: Math.max(200, lines.length * lineHeight),
          clientHeight: 200,
          parentElement: null,
          ownerDocument: {
            scrollingElement: null,
          },
        },
      }
    }, [value])

    useEffect(() => {
      cmSpies.lastView = view
      cmSpies.lastExtensions = extensions ?? null
      onCreateEditor?.(view)
    }, [extensions, onCreateEditor, view])

    return (
      <textarea
        aria-label="Code editor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  },
}))

describe("Sidebar", () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    window.localStorage.clear()
    cmSpies.dispatch.mockReset()
    cmSpies.focus.mockReset()
    cmSpies.lastExtensions = null
    cmSpies.lastView = null
    gutterSpies.timestampLinkGutter.mockClear()
    fillSubsSpies.fillSelectedTimestampSubs.mockReset()
  })

  it("keeps console cps metrics even when cps findings are unchecked", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {})
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    fireEvent.click(ui.getByRole("checkbox", { name: /Reading speed is too high/i }))
    fireEvent.click(ui.getByRole("checkbox", { name: /Reading speed is too low/i }))

    await waitFor(() => {
      const cpsLog = logSpy.mock.calls
        .filter((call) => call[0] === "[analysis] cps metrics")
        .at(-1)?.[1] as Array<{ type: string }> | undefined

      expect(cpsLog?.some((metric) => metric.type === "CPS")).toBe(true)
      expect(cpsLog?.every((metric) => metric.type === "CPS")).toBe(true)
    })

    logSpy.mockRestore()
  })

  it("renders a fixed findings sidebar with real findings", () => {
    const { container } = render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
          "",
          "00:00:02:00\t00:00:06:00\tMarker",
          "OK.",
        ].join("\n"),
      },
    })

    expect(screen.getByRole("heading", { name: "Findings" })).toBeInTheDocument()
    expect(screen.queryByText("Dummy data for sidebar layout.")).not.toBeInTheDocument()
    expect(screen.getAllByText("Reading speed is too high").length).toBeGreaterThan(0)
    expect(screen.getAllByText("Reading speed is too low").length).toBeGreaterThan(0)
    const errorIcon = container.querySelector(".la-times-circle")
    const warningIcon = container.querySelector(".la-exclamation-triangle")
    expect(errorIcon).not.toBeNull()
    expect(warningIcon).not.toBeNull()
    expect(errorIcon).toHaveAttribute("data-severity", "error")

    const root = container.firstElementChild
    expect(root).toHaveClass("app-shell")
    expect(container.querySelectorAll(".finding-row-button.is-active").length).toBeGreaterThan(0)
  })

  it("loads the demo sample with a fuller set of representative findings", () => {
    const { container } = render(<App />)

    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    expect(editor.value).toContain("Please keep this whole caption together.")
    expect(editor.value).toContain("There were 5 volunteers at the hall.")

    const findingDetails = Array.from(
      container.querySelectorAll(".finding-row-detail")
    )
      .map((el) => el.textContent?.trim() ?? "")
      .filter((text) => text !== "")

    expect(findingDetails.slice(0, 15)).toEqual([
      "Translation line is missing",
      "Timestamp format is incorrect",
      "Reading speed is too high",
      "Translation line has too many characters",
      "Punctuation is incorrect",
      'Repeated word: "00"',
      "Preferred term is incorrect",
      "Number format is incorrect",
      "Percent format is incorrect",
      "Dash style is incorrect",
      "Quote style is incorrect",
      "Reading speed is too low",
      "Translation line spans across a timing gap",
      "Translation lines could be merged",
      "Translation lines can be joined",
    ])

    const modalFindingLabels = new Set([
      "Translation line is missing",
      "Timestamp format is incorrect",
      "Reading speed is too high",
      "Translation line has too many characters",
      "Punctuation is incorrect",
      "Repeated word is incorrect",
      "Repeated punctuation is incorrect",
      "Preferred term is incorrect",
      "Number format is incorrect",
      "Percent format is incorrect",
      "Dash style is incorrect",
      "Quote style is incorrect",
      "Reading speed is too low",
      "Translation line spans across a timing gap",
      "Translation lines could be merged",
      "Translation lines can be joined",
    ])

    expect(
      findingDetails.every((detail) => {
        if (detail.startsWith("Repeated word:")) {
          return modalFindingLabels.has("Repeated word is incorrect")
        }
        return modalFindingLabels.has(detail)
      })
    ).toBe(true)
  })

  it("distinguishes mode tab states by background without changing text color", () => {
    expect(indexCss).toMatch(/\.mode-switcher-button\s*\{[^}]*color:\s*var\(--text\);/)
    expect(indexCss).toMatch(/\.mode-switcher-button:hover\s*\{\s*background:\s*var\(--panel-hover\);\s*\}/)
    expect(indexCss).not.toMatch(/\.mode-switcher-button\.is-active\s*\{[^}]*\bcolor:/)
    expect(indexCss).toMatch(/\.mode-switcher-button\.is-active\s*\{[^}]*background:\s*var\(--cm-selection\);/)
  })

  it("shows a restrained app title before the mode tabs", () => {
    const { container } = render(<App />)

    const title = screen.getByRole("heading", { name: "Subtitle Checker", level: 1 })
    const topbar = container.querySelector(".app-topbar")

    expect(title).toBeInTheDocument()
    expect(title.firstElementChild).toHaveClass("la-closed-captioning")
    expect(indexCss).toMatch(/\.app-title \.la-closed-captioning\s*\{[^}]*transform:\s*translateY\(1px\);/)
    expect(title.firstElementChild).toHaveAttribute("aria-hidden", "true")
    expect(indexCss).toMatch(/\.app-title\s*\{[^}]*align-items:\s*center;/)
    expect(indexCss).toMatch(/\.app-title \.la-closed-captioning\s*\{[^}]*font-size:\s*22px;/)
    expect(topbar?.textContent).toContain("Subtitle Checker")
    const modes = screen.getByRole("group", { name: "Analysis mode" })
    expect(within(modes).getAllByRole("button").map((button) => button.textContent))
      .toEqual(["Subtitles", "News", "Plain text"])
    expect(indexCss).toMatch(/\.app-title\s*\{[\s\S]*font-size:\s*15px;/)
    expect(indexCss).toMatch(/\.app-title\s*\{[\s\S]*font-weight:\s*600;/)
    expect(indexCss).toMatch(/\.app-topbar\s*\{[\s\S]*gap:\s*8px;/)
    expect(indexCss).toMatch(/\.app-topbar\s*\{[\s\S]*padding:\s*12px 12px;/)
  })

  it("enables line wrapping in the editor", () => {
    render(<App />)

    expect(cmSpies.lastExtensions).toContain(EditorView.lineWrapping)
  })

  it("gives both scroll areas thin scrollbars that reveal their thumbs on hover", () => {
    expect(indexCss).toMatch(/:is\(\.app-editor-scroll, \.findings-sidebar\)\s*\{[^}]*scrollbar-width:\s*thin;[^}]*scrollbar-color:\s*transparent transparent;/)
    expect(indexCss).toMatch(/\.app-editor-scroll:hover:not\(:has\(\.findings-sidebar:hover\)\),\s*\.findings-sidebar:hover\s*\{[^}]*scrollbar-color:\s*var\(--scrollbar-thumb\) transparent;/)
  })

  it("prevents Findings scrolling from chaining to the editor", () => {
    expect(indexCss).toMatch(/\.findings-sidebar\s*\{[^}]*overscroll-behavior-y:\s*contain;/)
  })

  it("does not reserve a scrollbar gutter on the shared editor scroll container", () => {
    expect(indexCss).toMatch(/\.app-editor-scroll\s*\{[\s\S]*padding:\s*0;/)
    expect(indexCss).not.toMatch(/\.app-editor-scroll\s*\{[\s\S]*scrollbar-gutter:/)
  })

  it("uses a shared top inset for content padding and timestamp gutter offset", () => {
    expect(indexCss).toMatch(/:root\s*\{[\s\S]*--cm-top-inset:\s*12px;/)
    expect(indexCss).toMatch(/\.app-editor-inner\s+\.cm-gutters\s*\{[\s\S]*padding:\s*var\(--cm-top-inset\) 0 0 12px;/)
    expect(indexCss).toMatch(/\.app-editor-inner\s+\.cm-content\s*\{[\s\S]*padding:\s*var\(--cm-top-inset\) 0;/)
    expect(indexCss).toMatch(/\.cm-ts-link-gutter\s+\.cm-gutterElement\s*\{[\s\S]*transform:\s*translateY\(calc\(-1 \* var\(--cm-top-inset\)\)\);/)
  })

  it("uses one finding active background token across sidebar and editor", () => {
    expect(indexCss).toMatch(/:root\s*\{[\s\S]*--finding-active-bg:\s*#ebf0f5;/)
    expect(indexCss).toMatch(/\[data-theme="dark"\]\s*\{[\s\S]*--finding-active-bg:\s*#202a38;/)
    expect(indexCss).toMatch(/\.cm-finding-active\s*\{[\s\S]*background:\s*var\(--finding-active-bg\);/)
    expect(indexCss).toMatch(/\.finding-row-button\.is-active\s*\{[\s\S]*background:\s*var\(--finding-active-bg\);/)
  })

  it("uses one finding active token for both hover and selected states", () => {
    expect(indexCss).not.toMatch(/--finding-hover-bg:/)
    expect(indexCss).toMatch(/\.finding-row-button:hover\s*\{[\s\S]*background:\s*var\(--finding-active-bg\);/)
    expect(indexCss).toMatch(/\.finding-row-button\.is-active\s*\{[\s\S]*background:\s*var\(--finding-active-bg\);/)
  })

  it("keeps default timestamp gutter links slightly above finding-active contrast", () => {
    expect(indexCss).toMatch(/:root\s*\{[\s\S]*--ts-link:\s*#a7bacf;/)
    expect(indexCss).toMatch(/\[data-theme="dark"\]\s*\{[\s\S]*--ts-link:\s*#31465e;/)
  })

  it("keeps cursor selection colors tuned per theme", () => {
    expect(indexCss).toMatch(/:root\s*\{[\s\S]*--cm-selection:\s*#dbe3ec;/)
    expect(indexCss).toMatch(/\[data-theme="dark"\]\s*\{[\s\S]*--cm-selection:\s*#334155;/)
  })

  it("keeps the floating theme toggle pinned to the bottom-right", () => {
    expect(indexCss).toMatch(/\.floating-theme-toggle\s*\{[\s\S]*position:\s*fixed;/)
    expect(indexCss).toMatch(/\.floating-theme-toggle\s*\{[\s\S]*right:\s*12px;/)
    expect(indexCss).toMatch(/\.floating-theme-toggle\s*\{[\s\S]*bottom:\s*12px;/)
  })

  it("uses roomier rules modal padding", () => {
    expect(indexCss).toMatch(/\.rules-modal\s*\{[\s\S]*padding:\s*20px;/)
  })

  it("shares the gutter background with modal inputs", () => {
    expect(indexCss).toMatch(/\.rules-modal-threshold-input\s*\{[^}]*background:\s*var\(--inset-bg\);/)
  })

  it("aligns cps inputs with no left inset and checkbox-sized text", () => {
    expect(indexCss).toMatch(/\.rules-modal-threshold\s*\{[\s\S]*padding-left:\s*0;/)
    expect(indexCss).toMatch(/\.rules-modal-threshold-input\s*\{[\s\S]*font-size:\s*13px;/)
  })

  it("shows a top-bar insert-translation button without the old panel controls", () => {
    const { container } = render(<App />)

    const insertTranslationButton = screen.getByRole("button", {
      name: "Insert translation",
    })
    expect(insertTranslationButton).toBeInTheDocument()
    expect(insertTranslationButton).toHaveClass("topbar-fill-subs-button")
    expect(insertTranslationButton).toHaveAttribute(
      "title",
      "Insert translation into selected timestamps from clipboard (Ctrl + Shift + Enter)"
    )
    expect(insertTranslationButton.querySelector(".la-magic")).not.toBeNull()
    expect(insertTranslationButton.querySelector(".la-paste")).toBeNull()

    const topbarMain = container.querySelector(".app-topbar-main")
    const modeSwitcher = container.querySelector(".mode-switcher")
    expect(topbarMain?.children[1]).toBe(modeSwitcher)
    expect(topbarMain?.children[2]).toBe(insertTranslationButton)

    expect(screen.queryByRole("button", { name: "Extract selection" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Copy" })).not.toBeInTheDocument()
    expect(
      screen.queryByPlaceholderText("Selected source text will appear here...")
    ).not.toBeInTheDocument()
    expect(indexCss).toMatch(/\.topbar-fill-subs-button\s*\{[\s\S]*display:\s*inline-flex;/)
    expect(indexCss).toMatch(/\.topbar-fill-subs-button\s*\{[\s\S]*padding:\s*6px 12px;/)
    expect(indexCss).toMatch(/\.mode-switcher-button\s*\{[\s\S]*padding:\s*6px 12px;/)
  })

  it("reads clipboard text and fills the current selection when clicking insert translation", async () => {
    const readText = vi.fn().mockResolvedValue("Copied translation text.")
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window.navigator, "clipboard", {
      value: { readText, writeText },
      configurable: true,
    })

    render(<App />)

    fireEvent.click(screen.getByRole("button", { name: "Insert translation" }))

    await waitFor(() => {
      expect(readText).toHaveBeenCalledTimes(1)
      expect(fillSubsSpies.fillSelectedTimestampSubs).toHaveBeenCalledTimes(1)
    })

    expect(fillSubsSpies.fillSelectedTimestampSubs.mock.calls[0]?.[0]).toBe(cmSpies.lastView)
    expect(fillSubsSpies.fillSelectedTimestampSubs.mock.calls[0]?.[1]).toBe(
      "Copied translation text."
    )
    expect(writeText).not.toHaveBeenCalled()
  })

  it("keeps editor focus when pressing the insert translation button", () => {
    render(<App />)

    const button = screen.getByRole("button", { name: "Insert translation" })
    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true })

    expect(button.dispatchEvent(event)).toBe(false)
    expect(event.defaultPrevented).toBe(true)
  })

  it("reads clipboard text and fills the current selection with the keyboard shortcut", async () => {
    const readText = vi.fn().mockResolvedValue("Copied translation text.")
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window.navigator, "clipboard", {
      value: { readText, writeText },
      configurable: true,
    })

    render(<App />)

    fireEvent.keyDown(window, {
      key: "Enter",
      code: "Enter",
      ctrlKey: true,
      shiftKey: true,
    })

    await waitFor(() => {
      expect(readText).toHaveBeenCalledTimes(1)
      expect(fillSubsSpies.fillSelectedTimestampSubs).toHaveBeenCalledTimes(1)
    })

    expect(fillSubsSpies.fillSelectedTimestampSubs.mock.calls[0]?.[0]).toBe(cmSpies.lastView)
    expect(fillSubsSpies.fillSelectedTimestampSubs.mock.calls[0]?.[1]).toBe(
      "Copied translation text."
    )
    expect(writeText).not.toHaveBeenCalled()
  })

  it("does nothing when there is only a caret and no explicit selection", async () => {
    const readText = vi.fn().mockResolvedValue("Copied translation text.")
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(window.navigator, "clipboard", {
      value: { readText, writeText },
      configurable: true,
    })

    render(<App />)

    if (cmSpies.lastView) {
      cmSpies.lastView.state.selection.main = { from: 0, to: 0, head: 0 }
      cmSpies.lastView.state.selection.ranges = [{ from: 0, to: 0 }]
    }

    fireEvent.click(screen.getByRole("button", { name: "Insert translation" }))

    await waitFor(() => {
      expect(readText).not.toHaveBeenCalled()
    })
    expect(fillSubsSpies.fillSelectedTimestampSubs).not.toHaveBeenCalled()
    expect(writeText).not.toHaveBeenCalled()
  })

  it("writes leftover translation back to clipboard after filling", async () => {
    const readText = vi.fn().mockResolvedValue("Copied translation text.")
    const writeText = vi.fn().mockResolvedValue(undefined)
    fillSubsSpies.fillSelectedTimestampSubs.mockReturnValueOnce({
      remaining: "Leftover translation text.",
    })
    Object.defineProperty(window.navigator, "clipboard", {
      value: { readText, writeText },
      configurable: true,
    })

    render(<App />)

    fireEvent.click(screen.getByRole("button", { name: "Insert translation" }))

    await waitFor(() => {
      expect(fillSubsSpies.fillSelectedTimestampSubs).toHaveBeenCalledTimes(1)
      expect(writeText).toHaveBeenCalledTimes(1)
    })

    expect(writeText).toHaveBeenCalledWith("Leftover translation text.")
  })

  it("keeps sidebar header spacing on the cleaner 8px step", () => {
    expect(indexCss).toMatch(
      /\.sidebar-header\s*\{[^}]*justify-content:\s*space-between;[^}]*margin-bottom:\s*8px;/
    )
    expect(indexCss).toMatch(
      /\.rules-modal-switch\s*\{[^}]*justify-content:\s*flex-start;/
    )
  })

  it("shows a floating theme toggle with sun/moon icons", () => {
    const { container } = render(<App />)

    const toggleButton = screen.getByRole("button", { name: "Toggle theme" })
    expect(toggleButton).toBeInTheDocument()
    expect(container.querySelector(".app-toolbar-panel")).toBeNull()
    expect(toggleButton).toHaveClass("sidebar-gear-button")
    expect(toggleButton.textContent).toBe("")
    expect(toggleButton.querySelector(".la-sun")).not.toBeNull()
    expect(toggleButton.querySelector(".la-moon")).toBeNull()

    fireEvent.click(toggleButton)
    expect(toggleButton.querySelector(".la-moon")).not.toBeNull()
    expect(toggleButton.querySelector(".la-sun")).toBeNull()
  })

  it("persists theme toggle to localStorage across reload", () => {
    const first = render(<App />)
    const firstToggle = first.getByRole("button", { name: "Toggle theme" })

    fireEvent.click(firstToggle)
    expect(window.localStorage.getItem("subs.theme")).toBe("light")

    first.unmount()

    const second = render(<App />)
    const secondToggle = second.getByRole("button", { name: "Toggle theme" })
    expect(secondToggle.querySelector(".la-moon")).not.toBeNull()
    expect(secondToggle.querySelector(".la-sun")).toBeNull()
  })

  it("jumps editor selection when clicking a finding", () => {
    render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
        ].join("\n"),
      },
    })

    const firstLineLength = editor.value.split("\n")[0]?.length ?? 0

    fireEvent.click(screen.getAllByText("Reading speed is too high")[0])

    expect(cmSpies.dispatch).toHaveBeenCalledTimes(1)
    expect(cmSpies.dispatch.mock.calls[0]?.[0]?.selection).toEqual({
      anchor: firstLineLength + 1,
    })
    expect(cmSpies.dispatch.mock.calls[0]?.[0]?.effects).toBeDefined()
    expect(cmSpies.focus).not.toHaveBeenCalled()
  })

  it("scrolls the editor down when clicking a bottom finding", () => {
    const { container } = render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    const lines: string[] = []
    for (let i = 0; i < 30; i += 1) {
      const start = String(i).padStart(2, "0")
      const end = String(i + 1).padStart(2, "0")
      lines.push(`00:00:${start}:00\t00:00:${end}:00\tMarker`)
      lines.push(
        i === 29
          ? "This line is definitely longer than the configured maximum character count for one subtitle row."
          : "OK."
      )
    }

    fireEvent.change(editor, {
      target: {
        value: lines.join("\n"),
      },
    })

    const editorWrap = container.querySelector(".app-editor-scroll") as HTMLDivElement | null
    fireEvent.click(screen.getAllByText("Translation line has too many characters").at(-1)!)

    const view = cmSpies.lastView
    const anchor = cmSpies.dispatch.mock.calls.at(-1)?.[0]?.selection?.anchor
    expect(view).not.toBeNull()
    expect(editorWrap).not.toBeNull()
    expect(typeof anchor).toBe("number")
    if (!view || !editorWrap || typeof anchor !== "number") return

    Object.defineProperty(editorWrap, "clientHeight", { value: 200, configurable: true })
    Object.defineProperty(editorWrap, "scrollHeight", {
      value: Math.max(200, lines.length * 20),
      configurable: true,
    })
    Object.defineProperty(editorWrap, "getBoundingClientRect", {
      value: () => ({ top: 0 }),
      configurable: true,
    })

    fireEvent.click(screen.getAllByText("Translation line has too many characters").at(-1)!)

    const block = view.lineBlockAt(anchor)
    const expected = Math.min(
      Math.max(0, (block.top + block.bottom) / 2 - editorWrap.clientHeight / 2),
      editorWrap.scrollHeight - editorWrap.clientHeight
    )
    expect(editorWrap.scrollTop).toBe(expected)
  })

  it("centers long-document findings when there is room", () => {
    const { container } = render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    const lines: string[] = []
    for (let i = 0; i < 40; i += 1) {
      const start = String(i).padStart(2, "0")
      const end = String(i + 1).padStart(2, "0")
      lines.push(`00:00:${start}:00\t00:00:${end}:00\tMarker`)
      lines.push(i === 25 ? "This line is definitely longer than the configured maximum character count for one subtitle row." : "OK.")
    }

    fireEvent.change(editor, {
      target: {
        value: lines.join("\n"),
      },
    })

    const editorWrap = container.querySelector(".app-editor-scroll") as HTMLDivElement | null
    fireEvent.click(screen.getAllByText("Translation line has too many characters")[0])

    const view = cmSpies.lastView
    const anchor = cmSpies.dispatch.mock.calls.at(-1)?.[0]?.selection?.anchor
    expect(view).not.toBeNull()
    expect(editorWrap).not.toBeNull()
    expect(typeof anchor).toBe("number")
    if (!view || !editorWrap || typeof anchor !== "number") return

    Object.defineProperty(editorWrap, "clientHeight", { value: 200, configurable: true })
    Object.defineProperty(editorWrap, "scrollHeight", {
      value: Math.max(200, lines.length * 20),
      configurable: true,
    })
    Object.defineProperty(editorWrap, "getBoundingClientRect", {
      value: () => ({ top: 0 }),
      configurable: true,
    })

    fireEvent.click(screen.getAllByText("Translation line has too many characters")[0])

    const block = view.lineBlockAt(anchor)
    const expected = Math.min(
      Math.max(0, (block.top + block.bottom) / 2 - editorWrap.clientHeight / 2),
      editorWrap.scrollHeight - editorWrap.clientHeight
    )
    expect(editorWrap.scrollTop).toBe(expected)
    expect(editorWrap.scrollTop).toBeGreaterThan(0)
    expect(editorWrap.scrollTop).toBeLessThan(editorWrap.scrollHeight - editorWrap.clientHeight)
  })

  it("can hide warning findings through includeWarnings prop", () => {
    const { container } = render(<App includeWarnings={false} />)
    expect(container.querySelector(".la-exclamation-triangle")).toBeNull()
    expect(within(container).queryAllByText("Reading speed is too low")).toHaveLength(0)
  })

  it("keeps gutter indicators and disables colorization by default", () => {
    render(<App />)
    expect(gutterSpies.timestampLinkGutter).toHaveBeenCalled()
    expect(gutterSpies.timestampLinkGutter.mock.calls[0]?.[1]).toEqual({
      colorize: false,
    })
  })

  it("can colorize gutter indicators when enabled", () => {
    render(<App colorizeGutterIndicators={true} />)
    expect(gutterSpies.timestampLinkGutter).toHaveBeenCalled()
    expect(gutterSpies.timestampLinkGutter.mock.calls[0]?.[1]).toEqual({
      colorize: true,
    })
  })

  it("shows segment-rule findings like number style", () => {
    render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This is 5 examples.",
          "",
          "00:00:02:00\t00:00:03:00\tMarker",
          "  Hello.",
          "",
          "00:00:03:00\t00:00:04:00\tMarker",
          "This should be capitalized.",
        ].join("\n"),
      },
    })

    expect(screen.getAllByText("Number format is incorrect").length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByText("Number format is incorrect")[0])

    const activeRow = screen
      .getAllByText("Number format is incorrect")[0]
      ?.closest(".finding-row-button")
    expect(activeRow).not.toBeNull()
    if (!activeRow) return
    const activeInstruction = activeRow.querySelector(".finding-row-instruction")
    expect(activeInstruction).not.toBeNull()
    expect(activeInstruction).toHaveClass("is-open")
    expect(activeInstruction).toHaveAttribute("aria-hidden", "false")
    expect(activeRow.textContent?.toLowerCase()).toContain(
      "use words instead of digits for this number"
    )

    expect(screen.queryByText("Punctuation is incorrect")).not.toBeInTheDocument()
  })

  it("orders errors before warnings in the findings list", () => {
    const { container } = render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
        ].join("\n"),
      },
    })

    const findingButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>(".finding-row-button")
    )
    const firstFindingText = findingButtons[0]?.textContent ?? ""
    expect(["Reading speed is too high", "Translation line has too many characters"].some((label) => firstFindingText.includes(label))).toBe(true)
  })

  it("shows actual CPS and character count in finding explanations", () => {
    render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
          "",
          "00:00:02:00\t00:00:06:00\tMarker",
          "This line is definitely longer than the configured maximum character count for one subtitle row.",
          "",
          "00:00:06:00\t00:00:08:00\tMarker",
          "OK.",
        ].join("\n"),
      },
    })

    fireEvent.click(screen.getAllByText("Reading speed is too high")[0])
    const maxCpsRow = screen
      .getAllByText("Reading speed is too high")[0]
      ?.closest(".finding-row-button")
    expect(maxCpsRow?.textContent).toContain("Current: 55.0 CPS.")

    fireEvent.click(screen.getByRole("button", { name: "Open rules modal" }))
    fireEvent.click(screen.getByRole("checkbox", { name: /Reading speed is too low/i }))
    fireEvent.click(screen.getByRole("button", { name: "Close rules modal" }))

    fireEvent.click(screen.getAllByText("Reading speed is too low")[0])
    const minCpsRow = screen
      .getAllByText("Reading speed is too low")[0]
      ?.closest(".finding-row-button")
    expect(minCpsRow?.textContent).toContain("Current: 1.5 CPS.")

    fireEvent.click(screen.getAllByText("Translation line has too many characters")[0])
    const maxCharsRow = screen
      .getAllByText("Translation line has too many characters")[0]
      ?.closest(".finding-row-button")
    expect(maxCharsRow?.textContent).toContain("Current: 55 characters.")
  })

  it("does not show low-CPS finding when one-decimal CPS rounds to the minimum", () => {
    render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:00:00\t00:00:06:01\tMarker",
          "123456789012345678901234567890123456789012",
        ].join("\n"),
      },
    })

    expect(screen.queryByText("Reading speed is too low")).not.toBeInTheDocument()
  })

  it("uses explicit percent rule help text without parentheses", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    expect(
      ui.getByText("Checks percent style. Use % instead of the word \"percent\".")
    ).toBeInTheDocument()
  })

  it("opens and closes a rules modal from the findings gear button", async () => {
    const { container } = render(<App />)
    const ui = within(container)

    expect(ui.queryByRole("dialog", { name: "Rules" })).not.toBeInTheDocument()

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    expect(ui.getByRole("dialog", { name: "Rules" })).toBeInTheDocument()
    expect(ui.queryByRole("button", { name: "All" })).not.toBeInTheDocument()
    expect(ui.queryByRole("button", { name: "None" })).not.toBeInTheDocument()
    expect(ui.queryByRole("button", { name: "Defaults" })).not.toBeInTheDocument()
    expect(
      ui.getByRole("checkbox", { name: /Reading speed is too high/i })
    ).toBeInTheDocument()

    fireEvent.click(ui.getByRole("button", { name: "Close rules modal" }))

    await waitFor(() => {
      expect(ui.queryByRole("dialog", { name: "Rules" })).not.toBeInTheDocument()
    })
  })

  it("does not show hidden rule toggles in the rules modal", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    expect(
      ui.queryByRole("checkbox", { name: /Text does not match baseline/i })
    ).not.toBeInTheDocument()
    expect(
      ui.queryByRole("checkbox", { name: /Reading speed changes too much/i })
    ).not.toBeInTheDocument()
    expect(
      ui.queryByRole("checkbox", { name: /Capitalization is incorrect/i })
    ).not.toBeInTheDocument()
    expect(
      ui.queryByRole("checkbox", { name: /Translation line starts with extra spaces/i })
    ).not.toBeInTheDocument()
  })

  it("checks every modal-visible subtitle rule by default", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    const expectedRuleLabels = [
      /^Translation line is missing/i,
      /^Timestamp format is incorrect/i,
      /^Reading speed is too high/i,
      /^Translation line has too many characters/i,
      /^Punctuation is incorrectChecks /i,
      /^Repeated word is incorrect/i,
      /^Repeated punctuation is incorrect/i,
      /^Preferred term is incorrect/i,
      /^Number format is incorrect/i,
      /^Percent format is incorrect/i,
      /^Dash style is incorrect/i,
      /^Quote style is incorrect/i,
      /^Reading speed is too low/i,
      /^Translation line spans across a timing gap/i,
      /^Translation lines could be merged/i,
      /^Translation lines can be joined/i,
    ]

    for (const label of expectedRuleLabels) {
      expect(ui.getByRole("checkbox", { name: label })).toBeChecked()
    }
  })

  it("shows repeated punctuation findings by default", () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "Before him,, Hu Yu-zhu was the one",
        ].join("\n"),
      },
    })

    expect(
      ui.getByRole("button", { name: /Repeated punctuation is incorrect/i })
    ).toBeInTheDocument()
  })

  it("shows repeated word findings by default", () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "We went with with Master Lee",
        ].join("\n"),
      },
    })

    expect(
      ui.getByRole("button", { name: /Repeated word/i })
    ).toBeInTheDocument()
  })

  it("persists non-default rule toggles across reload", () => {
    const first = render(<App />)
    const firstUi = within(first.container)

    fireEvent.click(firstUi.getByRole("button", { name: "Open rules modal" }))
    const dashToggle = firstUi.getByRole("checkbox", { name: /Dash style is incorrect/i })
    expect(dashToggle).toBeChecked()
    fireEvent.click(dashToggle)
    expect(dashToggle).not.toBeChecked()

    const saved = window.localStorage.getItem("subs.ruleFilters")
    expect(saved).not.toContain("DASH_STYLE")

    first.unmount()

    const second = render(<App />)
    const secondUi = within(second.container)
    fireEvent.click(secondUi.getByRole("button", { name: "Open rules modal" }))
    expect(
      secondUi.getByRole("checkbox", { name: /Dash style is incorrect/i })
    ).not.toBeChecked()
  })

  it("filters findings when a rule is unchecked in the modal", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const countFindingRowsWithText = (text: string) =>
      Array.from(container.querySelectorAll(".finding-row-button")).filter((el) =>
        el.textContent?.includes(text)
      ).length

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
          "",
          "00:00:02:00\t00:00:03:00\tMarker",
          "OK.",
        ].join("\n"),
      },
    })

    expect(countFindingRowsWithText("Reading speed is too high")).toBeGreaterThan(0)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    fireEvent.click(ui.getByRole("checkbox", { name: /Reading speed is too high/i }))

    await waitFor(() => {
      expect(countFindingRowsWithText("Reading speed is too high")).toBe(0)
    })
  })

  it("does not show punctuation across an empty line before metadata", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const countFindingRowsWithText = (text: string) =>
      Array.from(container.querySelectorAll(".finding-row-button")).filter((el) =>
        el.textContent?.includes(text)
      ).length

    fireEvent.change(editor, {
      target: {
        value: [
          "00:03:53:02\t00:03:54:14\t若干年後很榮幸有機會",
          "After learning from Dr. Chao Co-shi,",
          "00:03:54:14\t00:03:55:28\t接觸到趙可式老師",
          "After learning from Dr. Chao Co-shi,",
          "00:03:55:28\t00:03:58:21\t我才了解什麼叫做人生四道",
          "I finally understood it's important to say thank you,",
          "00:03:58:21\t00:03:59:18\t很重要就是",
          "I finally understood it's important to say thank you,",
          "00:03:59:18\t00:04:01:09\t道謝 道愛",
          "I love you, sorry, and goodbye.",
          "00:04:01:09\t00:04:02:19\t道歉 道別",
          "I love you, sorry, and goodbye.",
          "",
          "https://www.airitilibrary.com/Article/Detail/02584727-200112-200911270052-200911270052-441-443",
          "訪趙可式博士談安寧療護",
          "An Interview with Dr. Chao Co-shi: Hospice and Palliative Nursing",
          "",
          "00:04:02:19\t00:04:03:22\t在這個過程當中",
          "But it's not as simple as you think.",
        ].join("\n"),
      },
    })

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    const punctuationToggle = ui.getByRole("checkbox", {
      name: /^Punctuation is incorrectChecks /i,
    })
    if (!punctuationToggle.matches(":checked")) {
      fireEvent.click(punctuationToggle)
    }

    await waitFor(() => {
      expect(countFindingRowsWithText("Punctuation is incorrect")).toBe(0)
    })
  })

  it("switches from subs mode to text mode", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const countFindingRowsWithText = (text: string) =>
      Array.from(container.querySelectorAll(".finding-row-button")).filter((el) =>
        el.textContent?.includes(text)
      ).length

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
        ].join("\n"),
      },
    })

    const subsButton = ui.getByRole("button", { name: "Subtitles" })
    const textButton = ui.getByRole("button", { name: "Plain text" })
    expect(subsButton).toHaveAttribute("aria-pressed", "true")
    expect(textButton).toHaveAttribute("aria-pressed", "false")
    expect(countFindingRowsWithText("Reading speed is too high")).toBeGreaterThan(0)

    fireEvent.click(textButton)

    await waitFor(() => {
      expect(subsButton).toHaveAttribute("aria-pressed", "false")
      expect(textButton).toHaveAttribute("aria-pressed", "true")
      expect(countFindingRowsWithText("Reading speed is too high")).toBe(0)
    })
  })

  it("switches to news checks", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const newsButton = ui.getByRole("button", { name: "News" })

    fireEvent.click(newsButton)
    fireEvent.change(editor, {
      target: {
        value: [
          "/*SUPER:",
          "受訪者｜王小明//",
          "這是一段沒有翻譯的內容",
          "*/",
        ].join("\n"),
      },
    })

    await waitFor(() => {
      expect(newsButton).toHaveAttribute("aria-pressed", "true")
      expect(
        ui.getByRole("button", { name: /Translation line is missing/i })
      ).toBeInTheDocument()
    })
  })

  it("shows the max CPS option for news checks", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "News" }))
    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    expect(ui.getByLabelText("Max CPS")).toBeEnabled()
    expect((ui.getByLabelText("Max chars") as HTMLInputElement).value).toBe("45")
  })

  it("stores news rule selections separately from subtitle rules", async () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    const subsDashToggle = ui.getByRole("checkbox", {
      name: /Dash style is incorrect/i,
    })
    fireEvent.click(subsDashToggle)
    expect(subsDashToggle).not.toBeChecked()
    fireEvent.click(ui.getByRole("button", { name: "Close rules modal" }))

    fireEvent.click(ui.getByRole("button", { name: "News" }))
    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    const newsDashToggle = ui.getByRole("checkbox", {
      name: /Dash style is incorrect/i,
    })
    expect(newsDashToggle).toBeChecked()

    await waitFor(() => {
      expect(window.localStorage.getItem("subs.ruleFilters")).not.toContain(
        "DASH_STYLE"
      )
      expect(window.localStorage.getItem("subs.ruleFilters.news")).toContain(
        "DASH_STYLE"
      )
    })
  })

  it("shows cps threshold inputs under cps rules and syncs with the rule toggle", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    const maxRule = ui.getByRole("checkbox", { name: /Reading speed is too high/i })
    const minRule = ui.getByRole("checkbox", { name: /Reading speed is too low/i })

    const maxRuleRow = maxRule.closest(".rules-modal-rule")
    const minRuleRow = minRule.closest(".rules-modal-rule")
    expect(maxRuleRow).not.toBeNull()
    expect(minRuleRow).not.toBeNull()
    if (!maxRuleRow || !minRuleRow) return

    const maxCpsInput = within(maxRuleRow).getByLabelText("Max CPS")
    const minCpsInput = within(minRuleRow).getByLabelText("Min CPS")

    expect(maxCpsInput).toBeEnabled()
    expect(minCpsInput).toBeEnabled()

    fireEvent.click(maxRule)
    fireEvent.click(minRule)

    expect(maxCpsInput).toBeDisabled()
    expect(minCpsInput).toBeDisabled()
  })

  it("updates cps findings when cps thresholds change in the rules modal", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const countFindingRowsWithText = (text: string) =>
      Array.from(container.querySelectorAll(".finding-row-button")).filter((el) =>
        el.textContent?.includes(text)
      ).length

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
          "",
          "00:00:02:00\t00:00:06:00\tMarker",
          "OK.",
        ].join("\n"),
      },
    })

    expect(countFindingRowsWithText("Reading speed is too high")).toBeGreaterThan(0)
    expect(countFindingRowsWithText("Reading speed is too low")).toBeGreaterThan(0)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    const maxInput = ui.getByLabelText("Max CPS") as HTMLInputElement
    const minInput = ui.getByLabelText("Min CPS") as HTMLInputElement
    fireEvent.change(maxInput, { target: { value: "60" } })
    fireEvent.blur(maxInput)
    fireEvent.change(minInput, { target: { value: "0.5" } })
    fireEvent.blur(minInput)

    await waitFor(() => {
      expect(countFindingRowsWithText("Reading speed is too high")).toBe(0)
      expect(countFindingRowsWithText("Reading speed is too low")).toBe(0)
    })
  })

  it("renders cps inputs without visible side labels", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    expect(ui.queryByText("Max CPS")).not.toBeInTheDocument()
    expect(ui.queryByText("Min CPS")).not.toBeInTheDocument()
    expect(ui.getByLabelText("Max CPS")).toBeInTheDocument()
    expect(ui.getByLabelText("Min CPS")).toBeInTheDocument()
  })

  it("loads saved cps threshold inputs from localStorage", () => {
    window.localStorage.setItem("subs.maxCps", "21")
    window.localStorage.setItem("subs.minCps", "4.5")

    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    const maxCpsInput = ui.getByLabelText("Max CPS") as HTMLInputElement
    const minCpsInput = ui.getByLabelText("Min CPS") as HTMLInputElement

    expect(maxCpsInput.value).toBe("21")
    expect(minCpsInput.value).toBe("4.5")
  })

  it("loads saved max chars input from localStorage", () => {
    window.localStorage.setItem("subs.maxChars", "60")

    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    const maxCharsInput = ui.getByLabelText("Max chars") as HTMLInputElement
    expect(maxCharsInput.value).toBe("60")
  })

  it("loads saved subtitle text from localStorage", () => {
    const saved = [
      "00:00:10:00\t00:00:12:00\tMarker",
      "Saved subtitle line.",
    ].join("\n")
    window.localStorage.setItem("subs.editorText", saved)

    render(<App />)

    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    expect(editor.value).toBe(saved)
  })

  it("saves cps threshold inputs to localStorage on blur", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    const maxInput = ui.getByLabelText("Max CPS") as HTMLInputElement
    const minInput = ui.getByLabelText("Min CPS") as HTMLInputElement
    fireEvent.change(maxInput, { target: { value: "20" } })
    fireEvent.change(minInput, { target: { value: "5" } })

    // Draft edits should not commit until blur.
    expect(window.localStorage.getItem("subs.maxCps")).toBe("17")
    expect(window.localStorage.getItem("subs.minCps")).toBe("5")

    fireEvent.blur(maxInput)
    fireEvent.blur(minInput)

    expect(window.localStorage.getItem("subs.maxCps")).toBe("20")
    expect(window.localStorage.getItem("subs.minCps")).toBe("5")
  })

  it("saves max chars input to localStorage on blur", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    const maxCharsInput = ui.getByLabelText("Max chars") as HTMLInputElement
    fireEvent.change(maxCharsInput, { target: { value: "60" } })

    expect(window.localStorage.getItem("subs.maxChars")).toBe("54")

    fireEvent.blur(maxCharsInput)

    expect(window.localStorage.getItem("subs.maxChars")).toBe("60")
  })

  it("updates max chars findings when max chars changes in the rules modal", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const countFindingRowsWithText = (text: string) =>
      Array.from(container.querySelectorAll(".finding-row-button")).filter((el) =>
        el.textContent?.includes(text)
      ).length

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "This translation is definitely too long for one second.",
        ].join("\n"),
      },
    })

    expect(countFindingRowsWithText("Translation line has too many characters")).toBeGreaterThan(0)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    const maxCharsInput = ui.getByLabelText("Max chars") as HTMLInputElement
    fireEvent.change(maxCharsInput, { target: { value: "60" } })
    fireEvent.blur(maxCharsInput)

    await waitFor(() => {
      expect(countFindingRowsWithText("Translation line has too many characters")).toBe(0)
    })
  })

  it("can exclude complete sentences from joinable-break findings", async () => {
    const { container } = render(<App />)
    const ui = within(container)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const countJoinableBreaks = () =>
      Array.from(container.querySelectorAll(".finding-row-button")).filter((el) =>
        el.textContent?.includes("Translation lines can be joined")
      ).length

    fireEvent.change(editor, {
      target: {
        value: [
          "00:00:01:00\t00:00:02:00\tMarker",
          "Could you keep this from Auntie?",
          "00:00:02:00\t00:00:03:00\tMarker",
          "Okay, I get it.",
        ].join("\n"),
      },
    })

    expect(countJoinableBreaks()).toBeGreaterThan(0)
    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))
    expect(
      ui.getByText(/You can ignore pairs of complete sentences using the switch below\./i)
    ).toBeInTheDocument()
    const fragmentsSwitch = ui.getByRole("switch", {
      name: "Ignore complete sentences",
    })
    const switchRow = fragmentsSwitch.closest(".rules-modal-switch")
    const switchTrack = switchRow?.querySelector(".rules-modal-switch-track")
    expect(switchRow).not.toBeNull()
    expect(switchTrack).not.toBeNull()
    expect(ui.queryByText("Ignore complete sentences")).not.toBeInTheDocument()
    expect(fragmentsSwitch).not.toBeChecked()
    fireEvent.click(fragmentsSwitch)
    expect(fragmentsSwitch).toBeChecked()

    await waitFor(() => expect(countJoinableBreaks()).toBe(0))
    expect(window.localStorage.getItem("subs.joinCompleteSentences")).toBe("false")
  })

  it("saves subtitle text to localStorage when editor content changes", async () => {
    render(<App />)
    const editor = screen.getAllByLabelText("Code editor")[0] as HTMLTextAreaElement
    const changed = [
      "00:00:01:00\t00:00:02:00\tMarker",
      "Changed subtitle line.",
    ].join("\n")

    fireEvent.change(editor, { target: { value: changed } })

    await waitFor(() => {
      expect(window.localStorage.getItem("subs.editorText")).toBe(changed)
    })
  })


  it("allows temporary empty cps input and commits on blur", () => {
    const { container } = render(<App />)
    const ui = within(container)

    fireEvent.click(ui.getByRole("button", { name: "Open rules modal" }))

    const maxInput = ui.getByLabelText("Max CPS") as HTMLInputElement
    fireEvent.change(maxInput, { target: { value: "" } })
    expect(maxInput.value).toBe("")

    fireEvent.blur(maxInput)
    expect(maxInput.value).toBe("17")
  })

})
