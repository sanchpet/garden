import assert from "node:assert"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { CreatedModifiedDate } from "@quartz-community/created-modified-date"
import YAML from "yaml"
import { showsLastChange } from "./last-change"

type Dates = { created: Date; modified: Date; published: Date }

function configuredPriority(): string[] {
  const config = YAML.parse(fs.readFileSync("quartz.config.yaml", "utf8"))
  const entry = config.plugins.find(
    (p: { source: string }) => p.source === "@quartz-community/created-modified-date",
  )
  return entry.options.priority
}

// A texts repo with one card created on the 17th and last committed on the 29th.
function textsRepo(): { dir: string; file: string } {
  // realpath: on macOS the temp dir is a symlink, and git reports the resolved path.
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "garden-dates-")))
  const file = path.join(dir, "card.md")
  const git = (args: string[], date: string) =>
    execFileSync("git", args, {
      cwd: dir,
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@example.org",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.org",
      },
    })
  git(["init", "-q"], "2026-11-17T10:00:00Z")
  fs.writeFileSync(file, "---\ncreated: 2026-11-17\n---\nfirst\n")
  git(["add", "card.md"], "2026-11-17T10:00:00Z")
  git(["commit", "-qm", "create"], "2026-11-17T10:00:00Z")
  fs.writeFileSync(file, "---\ncreated: 2026-11-17\nstatus: done\n---\nfinished\n")
  git(["commit", "-qam", "finish"], "2026-11-29T16:00:00Z")
  return { dir, file }
}

async function datesOf(frontmatter: Record<string, unknown>, priority: string[]): Promise<Dates> {
  const { dir, file } = textsRepo()
  const plugin = CreatedModifiedDate({ priority, defaultDateType: "modified" } as never)
  const ctx = { argv: { directory: dir } } as never
  const [attach] = plugin.markdownPlugins!(ctx) as unknown as [
    () => (t: unknown, f: unknown) => Promise<void>,
  ]
  const data: Record<string, unknown> = { relativePath: "card.md", filePath: file, frontmatter }
  await attach()({}, { data })
  return data.dates as Dates
}

// Frontmatter days are read as local midnight, so compare local calendar days.
const day = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-")

// note-properties runs first and leaves `modified` equal to `created` on a card that names neither.
const afterNoteProperties = { created: "2026-11-17", modified: "2026-11-17" }

test("a card is dated modified by its last commit, not by its creation", async () => {
  const dates = await datesOf(afterNoteProperties, configuredPriority())
  assert.strictEqual(day(dates.modified), "2026-11-29")
})

test("the creation date still comes from the frontmatter", async () => {
  const dates = await datesOf(afterNoteProperties, configuredPriority())
  assert.strictEqual(day(dates.created), "2026-11-17")
})

test("the configured order puts git before the frontmatter", () => {
  const priority = configuredPriority()
  assert.ok(priority.indexOf("git") < priority.indexOf("frontmatter"), priority.join(","))
})

test("book and course cards carry no last-change date; they are dated by reading", () => {
  for (const type of ["book", "course", "races", "stream", "note"]) {
    assert.strictEqual(showsLastChange(type), false, type)
  }
})

test("a radar tool and an untyped page still show their last change", () => {
  for (const type of ["tool", undefined, "index"]) {
    assert.strictEqual(showsLastChange(type), true, String(type))
  }
})
