import assert from "node:assert"
import { describe, test } from "node:test"
import { writingLabel, writingMinutes } from "./writing-time"

describe("writingMinutes", () => {
  test("sessions add up across time zones; open and broken ones add nothing", () => {
    const entries = [
      { startTime: "2026-11-30T11:35:20.847Z", endTime: "2026-11-30T16:20:20.831+04:00" },
      { startTime: "2026-11-30T13:05:00+04:00", endTime: "2026-11-30T15:35:00+04:00" },
      { startTime: "2026-11-30T17:00:00+04:00" },
      { startTime: "nonsense", endTime: "2026-11-30T17:00:00+04:00" },
      { startTime: "2026-11-30T18:00:00+04:00", endTime: "2026-11-30T17:00:00+04:00" },
    ]
    assert.strictEqual(writingMinutes(entries), 195)
  })

  test("no entries is no time", () => {
    assert.strictEqual(writingMinutes(undefined), 0)
    assert.strictEqual(writingMinutes("3h"), 0)
  })
})

describe("writingLabel", () => {
  test("hours and minutes in the page's language", () => {
    assert.strictEqual(writingLabel(195, "ru"), "3 ч 15 мин")
    assert.strictEqual(writingLabel(120, "en"), "2 h")
    assert.strictEqual(writingLabel(45, "ru"), "45 мин")
  })
})
