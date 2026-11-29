// The library's colours, apart from the bookcase so a small drawing can use them without the
// bookcase's scripts. A book's spine is one of the eight markers unless its card names its own.
export const PALETTE = [
  "#1E3959",
  "#2F5D50",
  "#B8553A",
  "#D9A441",
  "#5B3A5E",
  "#84A59D",
  "#284B63",
  "#8C2F39",
]
export const CREAM = "#F5ECDC"
export const INK = "#1B1A1C"
export const HEX = /^#[0-9a-f]{6}$/i

export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function darken(hex: string, by: number): string {
  return (
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - by))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  )
}
