import { RETAIN_DAYS, retain } from "./retain"

// npx tsx scripts/retain/cli.ts previous public — after the build, before the push.
const [previous = "previous", next = "public"] = process.argv.slice(2)
const today = new Date().toISOString().slice(0, 10)
const { kept, expired, bytes } = retain(previous, next, today)
console.log(
  `Kept ${kept.length} hashed files from the published build (${Math.round(bytes / 1024)} KB, up to ${RETAIN_DAYS} days); ${expired.length} expired.`,
)
