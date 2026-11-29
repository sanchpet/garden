import fs from "node:fs"
import path from "node:path"

// Two replicas pull each publication on their own, up to a minute apart, and a tab left open keeps
// the stylesheets of the build it was loaded from, whose fonts and chunks it fetches later. So a
// content-hashed file the new build no longer has stays published for a while after it drops out.
// Only names the server caches for good qualify (the immutable classes of the Caddyfile in
// homelab-v2): pages, data and anything unhashed always come from the current build.

export const IMMUTABLE = [
  /-[0-9a-f]{8}\.(?:css|js)$/,
  /^static\/vendor\/mermaid\/chunks\//,
  /^static\/fonts\/[^/]+-[0-9a-f]{8}\.woff2$/,
]
export const SIDECARS = ["", ".br", ".etag", ".br.etag"]
export const RETAIN_DAYS = 7
// When each kept file dropped out of the build; a file the build ships again leaves the list.
export const MANIFEST = ".retained.json"

export type Manifest = Record<string, string>
export type Result = { kept: string[]; expired: string[]; bytes: number }

// A sidecar travels with its file, never on its own.
const immutable = (rel: string) =>
  !/\.(?:br|etag)$/.test(rel) && IMMUTABLE.some((re) => re.test(rel))

function files(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !e.parentPath.split(path.sep).includes(".git"))
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
}

function readManifest(dir: string): Manifest {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), "utf8"))
    return data && typeof data === "object" && !Array.isArray(data) ? data : {}
  } catch {
    return {}
  }
}

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000

// `previous` is the published tree, `next` the new build; `today` is a UTC date, YYYY-MM-DD.
export function retain(previous: string, next: string, today: string): Result {
  const before = readManifest(previous)
  const fresh = new Set(files(next))
  const result: Result = { kept: [], expired: [], bytes: 0 }
  const manifest: Manifest = {}
  for (const rel of files(previous).filter(immutable).sort()) {
    if (fresh.has(rel)) continue
    const dropped = before[rel] ?? today
    if (!(days(dropped, today) < RETAIN_DAYS)) {
      result.expired.push(rel)
      continue
    }
    for (const suffix of SIDECARS) {
      const from = path.join(previous, rel + suffix)
      if (!fs.existsSync(from)) continue
      const to = path.join(next, rel + suffix)
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.copyFileSync(from, to)
      result.bytes += fs.statSync(from).size
    }
    manifest[rel] = dropped
    result.kept.push(rel)
  }
  fs.writeFileSync(path.join(next, MANIFEST), JSON.stringify(manifest, null, 1) + "\n")
  return result
}
