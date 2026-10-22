import { useEffect, useRef } from 'react'
import {
  CandlestickSeries,
  AreaSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  type Time,
} from 'lightweight-charts'
import { chartBars } from '../data/market'

type PriceChartProps = {
  height?: number
  mode?: string
  price?: number
  symbol?: string
  asOfDate?: string
  progress?: number
}

export default function PriceChart({ height = 430, mode = '日K', price = 137.8, symbol = '沪电股份', asOfDate, progress = 1 }: PriceChartProps) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const chart = createChart(host, {
      width: host.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#777d76',
        fontFamily: 'JetBrains Mono, SFMono-Regular, Consolas, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#edf0eb' },
        horzLines: { color: '#edf0eb' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#8d938c', labelBackgroundColor: '#333734' },
        horzLine: { color: '#8d938c', labelBackgroundColor: '#333734' },
      },
      rightPriceScale: {
        borderColor: '#dfe3dc',
        scaleMargins: { top: 0.08, bottom: 0.24 },
      },
      timeScale: {
        borderColor: '#dfe3dc',
        rightOffset: 4,
        barSpacing: 8,
        timeVisible: mode === '分时',
        secondsVisible: false,
      },
      localization: { locale: 'zh-CN' },
    })

    const stride = mode === '月K' ? 4 : mode === '周K' ? 2 : 1
    const ratio = price / 137.8
    const snapshotDate = asOfDate ?? '2026-06-24'
    const scaledBars = chartBars.map(bar => ({
      ...bar,
      open: bar.open * ratio,
      high: bar.high * ratio,
      low: bar.low * ratio,
      close: bar.close * ratio,
    }))
    const sourceBars = scaledBars.filter(bar => bar.time <= snapshotDate)
    const visibleBars = sourceBars.filter((_, index) => index % stride === 0 || index === sourceBars.length - 1)
    let volumeBars: Array<{ time: Time; value: number; color: string }>
    if (mode === '分时') {
      const visibleCount = Math.max(2, Math.ceil(240 * Math.min(1, progress)))
      const symbolSeed = [...symbol].reduce((total, char) => total + char.charCodeAt(0), 0)
      const [year, month, day] = snapshotDate.split('-').map(Number)
      // Lightweight Charts formats UNIX timestamps in UTC, so encode the
      // exchange wall-clock time directly to keep 09:30/13:00 on the axis.
      const dayStart = Date.UTC(year, month - 1, day, 9, 30) / 1000
      const afternoonStart = Date.UTC(year, month - 1, day, 13, 0) / 1000
      const open = price * (1 - Math.max(.006, Math.min(.026, visibleCount / 240 * .018)))
      const visibleMinutes = Array.from({ length: visibleCount }, (_, index) => {
        const position = visibleCount === 1 ? 1 : index / (visibleCount - 1)
        const wave = Math.sin(position * Math.PI * 3 + symbolSeed) * price * .0035 * Math.sin(position * Math.PI)
        const time = index < 120 ? dayStart + index * 60 : afternoonStart + (index - 120) * 60
        const value = open + (price - open) * position + wave
        return {
          time: time as Time,
          value,
          volume: 18000 + (symbolSeed * 97 + index * 7919) % 47000,
          positive: index === 0 || value >= open + (price - open) * Math.max(0, (index - 1) / Math.max(1, visibleCount - 1)),
        }
      })
      const area = chart.addSeries(AreaSeries, {
        lineColor: '#dc4b43',
        topColor: 'rgba(220,75,67,.18)',
        bottomColor: 'rgba(220,75,67,.015)',
        lineWidth: 2,
      })
      area.setData(visibleMinutes.map(bar => ({ time: bar.time, value: bar.value })))
      volumeBars = visibleMinutes.map(bar => ({
        time: bar.time,
        value: bar.volume,
        color: bar.positive ? 'rgba(220,75,67,.36)' : 'rgba(22,138,97,.36)',
      }))
    } else {
      const candles = chart.addSeries(CandlestickSeries, {
        upColor: '#dc4b43',
        downColor: '#168a61',
        borderUpColor: '#dc4b43',
        borderDownColor: '#168a61',
        wickUpColor: '#dc4b43',
        wickDownColor: '#168a61',
      })
      candles.setData(visibleBars.map(bar => ({
        time: bar.time as Time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })))
      volumeBars = visibleBars.map(bar => ({
        time: bar.time as Time,
        value: bar.volume,
        color: bar.close >= bar.open ? 'rgba(220,75,67,.36)' : 'rgba(22,138,97,.36)',
      }))
    }

    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    })
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
    volume.setData(volumeBars)

    chart.timeScale().fitContent()
    const observer = new ResizeObserver(entries => {
      const entry = entries[0]
      if (entry) chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(host)

    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [asOfDate, height, mode, price, progress])

  return <div ref={hostRef} className="price-chart" style={{ height }} aria-label={`${symbol}${mode}图`} />
}
