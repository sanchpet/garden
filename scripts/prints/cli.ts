import { execFileSync } from "node:child_process"
import { printTexts } from "./prints"

// npx tsx scripts/prints/cli.ts content — before `quartz build -d content`, on the build's checkout.
const root = process.argv[2]
if (!root) throw new Error("usage: cli.ts <texts checkout>")
// The pass replaces pictures and edits notes in place; on a clean checkout git restores both.
const status = execFileSync("git", ["-C", root, "status", "--porcelain"], { encoding: "utf8" })
if (status.trim()) throw new Error(`${root} has uncommitted changes; print a clean checkout only`)
// PRINTS_CACHE: a directory to keep prints between runs (the local preview sets it).
const { prints, texts } = await printTexts(root, process.env.PRINTS_CACHE || undefined)
console.log(`Prints: ${prints.size} pictures in black and white, ${texts.size} notes relinked.`)
