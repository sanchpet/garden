// Pages whose header carries no "last changed" date. A catalogue card is dated by when it
// was read or taken; the race calendar, the stream and a note are dated by their days.
const UNDATED = new Set(["book", "course", "races", "stream", "note"])

export function showsLastChange(type: unknown): boolean {
  return !(typeof type === "string" && UNDATED.has(type))
}
