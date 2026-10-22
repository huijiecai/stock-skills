type SparklineProps = {
  values: number[]
  positive?: boolean
  width?: number
  height?: number
}

export default function Sparkline({ values, positive = true, width = 96, height = 32 }: SparklineProps) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width
    const y = height - 3 - ((value - min) / range) * (height - 6)
    return `${x},${y}`
  }).join(' ')
  const color = positive ? 'var(--up)' : 'var(--down)'

  return (
    <svg className="sparkline" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
