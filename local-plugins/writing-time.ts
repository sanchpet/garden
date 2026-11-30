// How long a text took to write, from the time the owner logged on it in the vault
// (`timeEntries`, the TaskNotes format: startTime and endTime per session). An open session
// or an unreadable one adds nothing.
export function writingMinutes(entries: unknown): number {
  if (!Array.isArray(entries)) return 0
  let ms = 0
  for (const entry of entries) {
    const { startTime, endTime } = (entry ?? {}) as { startTime?: unknown; endTime?: unknown }
    if (typeof startTime !== "string" || typeof endTime !== "string") continue
    const span = Date.parse(endTime) - Date.parse(startTime)
    if (span > 0) ms += span
  }
  return Math.round(ms / 60000)
}

const UNITS = {
  ru: { h: "ч", min: "мин" },
  en: { h: "h", min: "min" },
}

export function writingLabel(minutes: number, lang: "ru" | "en"): string {
  const u = UNITS[lang]
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m} ${u.min}`
  return m ? `${h} ${u.h} ${m} ${u.min}` : `${h} ${u.h}`
}
