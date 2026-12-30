const outlines = [
  'M12 72L40 28H56L28 72Z',
  'M36 72L64 28H80L52 72Z',
  'M65.727 63L80 40.571L87 72H76L74 63Z'
]
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))
const ease = (n: number) => 1 - (1 - clamp(n)) ** 3

export type Entry = 'magnet' | 'trace' | 'layers' | 'pixels'

const seconds = { magnet: 1.08, trace: 1.08, layers: 1.234, pixels: 1.36 }
const dots: [number, number][] = []
let paths: Path2D[] | undefined
export function paint(
  ctx: CanvasRenderingContext2D,
  variant: Entry,
  position: number,
  ink: string,
  accent: string
) {
  const t = seconds[variant] * position
  paths ??= outlines.map((d) => new Path2D(d))
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (variant === 'pixels' && !dots.length) {
    for (let y = 29; y < 73; y += 2.5) {
      for (let x = 12; x < 87; x += 2.5) {
        if (paths.some((path) => ctx.isPointInPath(path, x, y))) {
          dots.push([x, y])
        }
      }
    }
  }
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.setTransform(6, 0, 0, 6, ctx.canvas.width / 2 - 297, ctx.canvas.height / 2 - 300)
  if (position >= 1) {
    ctx.fillStyle = ink
    paths.forEach((path) => ctx.fill(path))
    return
  }
  ctx.fillStyle = ink
  ctx.strokeStyle = ink
  if (variant === 'pixels') {
    const merge = smooth((t - 1.01) / 0.35)
    for (const [x, y] of dots) {
      const phase = (t - 0.008 * (x - 12) - 0.005 * (72 - y) - 0.08 * Math.sin(x + y)) / 0.34
      if (phase <= 0 || merge === 1) {
        continue
      }
      ctx.globalAlpha = (1 - merge) * ease(phase)
      ctx.fillStyle = phase < 0.78 ? accent : ink
      const width = (1.05 + merge * 0.6) * ease(phase)
      ctx.fillRect(x - width, y - 1, width * 2, 2)
    }
    ctx.globalAlpha = merge
    ctx.fillStyle = ink
    paths.forEach((path) => ctx.fill(path))
    ctx.globalAlpha = 1
    return
  }
  paths.forEach((path, i) => {
    ctx.save()
    const p = clamp((t - i * 0.125) / 0.83)
    if (variant === 'magnet') {
      const offset = (1 - p) ** 3 * (1 - 5.6 * p)
      const [x, y] = (
        [
          [-19, 30],
          [19, -30],
          [18, 8]
        ] as const
      )[i]!
      ctx.translate(x * offset, y * offset)
      ctx.globalAlpha = ease(p * 2.4)
      ctx.fillStyle = i === 2 && p < 0.46 ? accent : ink
      ctx.fill(path)
    } else if (variant === 'trace') {
      const length = i === 2 ? 92 : 137
      ctx.setLineDash([length, length])
      ctx.lineDashOffset = length * (1 - smooth(p * 1.25))
      ctx.lineWidth = 0.85
      ctx.globalAlpha = 1 - smooth((p - 0.77) / 0.23)
      ctx.stroke(path)
      ctx.clip(path)
      const edge = 73 - 46 * smooth((p - 0.41) / 0.59)
      ctx.globalAlpha = 1
      ctx.fillRect(0, edge, 100, 74 - edge)
      ctx.fillStyle = accent
      if (p < 1) {
        ctx.fillRect(0, edge, 100, 1.2)
      }
    } else {
      ctx.clip(path)
      for (let y = 72; y > 28; y -= 2) {
        const progress = clamp((t - i * 0.075 - (72 - y) * 0.017) / 0.37)
        ctx.globalAlpha = ease(progress * 2)
        ctx.fillStyle = progress < 0.38 ? accent : ink
        ctx.fillRect(0, y - 2, 100, 1.45 + 0.95 * smooth(progress))
      }
    }
    ctx.restore()
  })
}
