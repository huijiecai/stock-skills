import { useMemo } from 'react'
import {
  breadth as seedBreadth,
  conceptSectors as seedConceptSectors,
  indices as seedIndices,
  limitStocks as seedLimitStocks,
  quotes as seedQuotes,
  regionSectors as seedRegionSectors,
  sectors as seedSectors,
  type LimitStock,
  type Quote,
  type SectorQuote,
} from '../data/market'
import { useMarketClock } from './MarketClockContext'

const MARKET_SIZE = 5240

function hash(value: string) {
  return [...value].reduce((total, char) => (total * 31 + char.charCodeAt(0)) >>> 0, 7)
}

function round(value: number, digits = 2) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function scaleAmount(value: string, factor: number) {
  const match = value.replaceAll(',', '').match(/^([\d.]+)(.*)$/)
  if (!match) return value
  const scaled = Number(match[1]) * factor
  const formatted = scaled >= 1000 ? Math.round(scaled).toLocaleString('zh-CN') : scaled >= 100 ? Math.round(scaled).toString() : scaled.toFixed(1)
  return `${formatted}${match[2]}`
}

function scaleVolume(value: string, factor: number) {
  const match = value.match(/^([\d.]+)(.*)$/)
  return match ? `${(Number(match[1]) * factor).toFixed(1)}${match[2]}` : value
}

function visibleSpark(values: number[], progress: number) {
  const count = Math.max(2, Math.ceil(values.length * Math.max(.08, progress)))
  return values.slice(0, count)
}

function snapshotQuote(quote: Quote, progress: number, date: string): Quote {
  if (progress >= 1 && date === '2026-06-24') return quote
  const bias = ((hash(`${date}-${quote.code}`) % 181) - 90) / 100
  const targetChange = quote.change + bias
  const change = round(targetChange * progress)
  const price = round(quote.preClose * (1 + change / 100))
  const openChange = (targetChange * .22 + bias * .25) / 100
  const open = round(quote.preClose * (1 + openChange))
  const range = Math.max(.0025, Math.abs(targetChange) / 100 * .34) * Math.max(.2, progress)
  return {
    ...quote,
    price,
    change,
    changeValue: round(price - quote.preClose),
    open,
    high: round(Math.max(open, price) * (1 + range)),
    low: round(Math.min(open, price) * (1 - range * .82)),
    volume: scaleVolume(quote.volume, Math.max(.04, progress)),
    amount: scaleAmount(quote.amount, Math.max(.04, progress)),
    turnover: round(quote.turnover * Math.max(.04, progress)),
    speed: round(quote.speed * (.45 + progress * .55)),
    spark: visibleSpark(quote.spark, progress),
  }
}

function snapshotIndex<T extends (typeof seedIndices)[number]>(index: T, progress: number, date: string): T {
  if (progress >= 1 && date === '2026-06-24') return index
  const bias = ((hash(`${date}-${index.code}`) % 121) - 60) / 100
  const targetChange = index.change + bias
  const change = round(targetChange * progress)
  const preClose = index.price / (1 + index.change / 100)
  const total = index.up + index.down
  const up = Math.round(total / 2 + (index.up - total / 2) * progress)
  return {
    ...index,
    price: round(preClose * (1 + change / 100)),
    change,
    amount: scaleAmount(index.amount, Math.max(.04, progress)),
    up,
    down: total - up,
    spark: visibleSpark(index.spark, progress),
  }
}

function snapshotSector(sector: SectorQuote, progress: number, date: string): SectorQuote {
  if (progress >= 1 && date === '2026-06-24') return sector
  const bias = ((hash(`${date}-${sector.code}`) % 141) - 70) / 100
  const targetChange = sector.change + bias
  const total = sector.up + sector.down
  const up = Math.round(total / 2 + (sector.up - total / 2) * progress)
  return {
    ...sector,
    change: round(targetChange * progress),
    amountValue: round(sector.amountValue * Math.max(.04, progress), 1),
    amount: scaleAmount(sector.amount, Math.max(.04, progress)),
    up,
    down: total - up,
    limit: Math.round(sector.limit * progress),
  }
}

function snapshotLimitStock(stock: LimitStock, progress: number, cutoff: string): LimitStock {
  const factor = Math.max(.04, progress)
  const effectiveChange = stock.status === '涨停' || stock.status === '跌停' ? stock.change : round(stock.change * factor)
  const preClose = stock.price / (1 + stock.change / 100)
  const price = round(preClose * (1 + effectiveChange / 100))
  return {
    ...stock,
    price,
    change: effectiveChange,
    lastTime: stock.lastTime <= cutoff ? stock.lastTime : stock.time,
    amountValue: round(stock.amountValue * factor, 1),
    amount: scaleAmount(stock.amount, factor),
    sealValue: round(stock.sealValue * factor, 1),
    seal: stock.sealValue ? `${round(stock.sealValue * factor, 1).toFixed(1)}亿` : '-',
    openCount: Math.min(stock.openCount, Math.floor(stock.openCount * progress)),
    turnover: round(stock.turnover * factor),
  }
}

export function orderBookForQuote(quote: Quote) {
  const tick = Math.max(.01, round(quote.price * .0005))
  const volumeBase = 420 + hash(quote.code) % 900
  return [5, 4, 3, 2, 1].map((level, index) => ({
    side: `卖${['一', '二', '三', '四', '五'][level - 1]}`,
    price: round(quote.price + tick * level),
    volume: volumeBase + index * 283,
  })).concat([1, 2, 3, 4, 5].map((level, index) => ({
    side: `买${['一', '二', '三', '四', '五'][level - 1]}`,
    price: round(quote.price - tick * level),
    volume: volumeBase + 1170 - index * 197,
  })))
}

function tradingMinuteToClock(index: number) {
  const clamped = Math.max(0, Math.min(239, index))
  const minute = clamped < 120 ? 570 + clamped : 780 + clamped - 120
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

export function transactionsForQuote(quote: Quote, progress: number) {
  const lastIndex = Math.max(1, Math.floor(progress * 239))
  return Array.from({ length: 5 }, (_, index) => {
    const offset = [0, 1, 3, 6, 9][index]
    const direction = index % 2 === 0 ? 1 : -1
    return {
      time: tradingMinuteToClock(lastIndex - offset),
      price: round(quote.price + direction * index * Math.max(.01, quote.price * .00015)),
      volume: 120 + (hash(`${quote.code}-${index}`) % 480),
      side: direction > 0 ? '买盘' : '卖盘',
    }
  })
}

export function sectorIndexValue(sector: SectorQuote) {
  const preClose = 760 + hash(sector.code) % 920
  return round(preClose * (1 + sector.change / 100))
}

export function useMarketSnapshot() {
  const clock = useMarketClock()
  return useMemo(() => {
    const isLive = clock.mode === 'live'
    const progress = isLive ? 1 : clock.progress
    const date = isLive ? '2026-06-24' : clock.date
    const indices = seedIndices.map(item => snapshotIndex(item, progress, date))
    const quotes = seedQuotes.map(item => snapshotQuote(item, progress, date))
    const sectors = seedSectors.map(item => snapshotSector(item, progress, date))
    const conceptSectors = seedConceptSectors.map(item => snapshotSector(item, progress, date))
    const regionSectors = seedRegionSectors.map(item => snapshotSector(item, progress, date))
    const limitStocks = seedLimitStocks
      .filter(item => isLive || item.time <= clock.time)
      .map(item => isLive ? item : snapshotLimitStock(item, progress, clock.time))
    const neutralBreadth = [0, 0, 0, 0, 0, MARKET_SIZE, 0, 0, 0, 0]
    const breadth = seedBreadth.map((item, index) => ({
      ...item,
      value: isLive ? item.value : Math.round(neutralBreadth[index] + (item.value - neutralBreadth[index]) * progress),
    }))
    const flat = isLive ? 282 : Math.max(282, Math.round(MARKET_SIZE * (1 - progress) + 282 * progress))
    const rawUp = breadth.slice(5).reduce((total, item) => total + item.value, 0)
    const up = Math.max(0, rawUp - flat)
    const down = breadth.slice(0, 5).reduce((total, item) => total + item.value, 0)
    const limitUp = limitStocks.filter(item => item.status === '涨停')
    const broken = limitStocks.filter(item => item.status === '炸板')
    const limitDown = limitStocks.filter(item => item.status === '跌停')
    const reasonCounts = limitUp.reduce<Record<string, number>>((result, item) => {
      result[item.reason] = (result[item.reason] ?? 0) + 1
      return result
    }, {})
    const topReasons = Object.entries(reasonCounts).sort((a, b) => b[1] - a[1]).slice(0, 4)
    const namedTotal = topReasons.reduce((total, [, count]) => total + count, 0)
    const distribution = [...topReasons, ['其他', Math.max(0, limitUp.length - namedTotal)] as [string, number]].map(([name, count]) => ({
      name,
      count,
      ratio: limitUp.length ? Math.round(count / limitUp.length * 100) : 0,
    }))

    return {
      clock,
      indices,
      quotes,
      sectors,
      conceptSectors,
      regionSectors,
      limitStocks,
      breadth,
      breadthSummary: { up, down, flat, positiveRatio: up + down ? up / (up + down) * 100 : 0 },
      limitSummary: {
        up: limitUp.length,
        broken: broken.length,
        down: limitDown.length,
        sealRate: limitUp.length + broken.length ? Math.round(limitUp.length / (limitUp.length + broken.length) * 100) : 0,
        highestStreak: Math.max(0, ...limitUp.map(item => item.streak)),
        distribution,
      },
      progress,
      snapshotDate: date,
    }
  }, [clock])
}
