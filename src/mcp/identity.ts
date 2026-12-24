/**
 * How this server introduces itself in the MCP handshake.
 *
 * Claude reads the icon only as an inline PNG or JPEG of 64 to 128 px under 10 KB,
 * and drops serverInfo past about 16,000 characters, so the PNG is written out
 * here instead of linked. The drawing it comes from is
 * public/goblins/mood.svg in Geoffe-Ga/creekmasons-auth.
 */
const icon = [
  "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAAAwFBMVEVqTqIdGRSLvU6px+4g",
  "HRiQxVFuUakpJiklJRttnTn6+PKy0vxkSpdNO2w0OCmgvOB7qEUSDQhQZjA4LEVbRIdymEFo",
  "d4matddnhzxCM1dGVys7RiVbdjZxojs9Mk1VQHtaZXOQqchzhJqFmrYkHyAtMh5CRzFDSU9O",
  "VFtoammJoLympJ1+sEWArklgfjh7jqaIhX6tq6TOy8Tk4txSW2aY0lbr6eRBPjhmY129urQ/",
  "REl8kKkAAAAAAAAAAAAAAABHPxZMAAAAQHRSTlP/////////////////////////////////",
  "//////////////////////////////////////////////8AAAAAMcJ+KgAACYhJREFUeNrt",
  "WwlX2zgQRrZsOTgxdoxzE0gCAQqF0tJr9///r5U0M5Ls2DmahL59L/O2GJxY83nuGWnPzk50",
  "ohOd6EQnOtH/mkKgv8a5jXT2wTAU68vOMBdC3CqS12nnuv1BGCSXy6HgbIW4GCoQR2cvuWt2",
  "igxv+kMML48KQbLPgR+rIbgtjgghbAN789LcEQDelT/yy/BIrz+Uy3PWJAIHw/AYQgjbwrCX",
  "P6Jxd1K0InVLLBa9m3thhSP10D44gvCaM1qeJd3CCyR5AMCP49i/WPQSRhAZvw539a0NX+jA",
  "2koJo0Iz9zwC0Pc1xf6n98h8rRPuwFOGtPUQHP6jVDP3HAAXPlHcv9kSgQqj9gtDIYZn4Xr+",
  "oOKkMOzrAEgIsymawloEIfDEP4YM/LdZ/wy133XY1wOQ9IiWsAZBeKmj2TAk8+Ygs7DB/vXH",
  "8r+By74RQPwKtsJ4wzuFoFGOzqL9Sz+SNziPwPWKMv8mAH68QMSiOZ5B5EaGgpynVg1SQ/D+",
  "Vf6NAPz4E8pgGNaLn/jhHbzBamNYeImfDar8mwH48b/oCytvFCqLI3YCPg1zRkG9JoaFqIDu",
  "Cv81APy4h0oIm+KpuuQIYGpjHGe3ZduV9qJXGq/yXwfA9+/hucpq17cUJtSPaejwMAhYOSSA",
  "fni6K4AZB0MvOz+z/C06DYCzKIIPuasGEkCNAjYAICVYERjxIy8L4FLfTNIxfc5NSAghRkTe",
  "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",
  "UPQfFyqpRpjE4ysAAAAASUVORK5CYII=",
].join("");

export const identity = {
  title: "Mood Goblin",
  description:
    "Record emotional check-ins and see them summarized, without interpretation.",
  websiteUrl: "https://geoffe-gallinger.com/workshop/mood-goblin/",
  icons: [
    {
      src: `data:image/png;base64,${icon}`,
      mimeType: "image/png",
      sizes: ["128x128"],
    },
  ],
};

export const instructions = [
  "Mood Goblin records emotional check-ins for the signed-in account.",
  "Each check-in selects one or more emotions by ID from the person's",
  "own vocabulary, so list the emotions first. Summaries count what",
  "was recorded and draw no conclusions. A day without a check-in is",
  "a day without an observation. Reminder schedules are stored here",
  "but send no notifications. mood_show_dashboard draws the last seven",
  "days of feelings as a card.",
].join(" ");
