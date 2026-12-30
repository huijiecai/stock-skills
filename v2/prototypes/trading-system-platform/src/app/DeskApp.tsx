import { useEffect, useState } from 'react'
import { CloseOutlined, PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import './desk.css'

type SectorState = '强' | '分歧' | '退潮'
type LeaderState = '确认' | '未确认'
type Auction = '超预期' | '符合' | '不及'

const PHASES = [
  { time: '08:30', title: '盘前剧本', status: 'done' },
  { time: '09:20', title: '竞价判断', status: 'active' },
  { time: '09:25', title: '开盘确认', status: 'pending' },
  { time: '盘中', title: '板块与龙头', status: 'pending' },
  { time: '15:00', title: '复盘', status: 'pending' },
]

const LEADERS = [
  { code: '000002', name: '万科A', role: '龙头候选', expected: '高开 3–5%', actual: '+4.2%', verdict: '符合', seal: '8.2 亿', color: '#1f4e8c' },
  { code: '600048', name: '保利发展', role: '弹性候选', expected: '高开 2–4%', actual: '+7.1%', verdict: '超预期', seal: '3.1 亿', color: '#8a6a3d' },
  { code: '600383', name: '金地集团', role: '跟风', expected: '平开至 +2%', actual: '-1.8%', verdict: '不及', seal: '—', color: '#8b3b32' },
]

const SECTORS = [
  { name: '地产链', rank: '02', change: '+3.1%', limit: 5, tone: 'main' },
  { name: '机器人', rank: '06', change: '+0.8%', limit: 2, tone: '' },
  { name: '建材', rank: '09', change: '+1.2%', limit: 1, tone: '' },
  { name: '半导体', rank: '14', change: '-0.6%', limit: 0, tone: 'weak' },
]

function decisionOf(auction: Auction, sector: SectorState, leader: LeaderState) {
  return auction !== '不及' && sector === '强' && leader === '确认'
}

export function DeskApp() {
  const [phase, setPhase] = useState(1)
  const [auction, setAuction] = useState<Auction>('符合')
  const [sector, setSector] = useState<SectorState>('分歧')
  const [leader, setLeader] = useState<LeaderState>('未确认')
  const [position, setPosition] = useState<'空仓' | '半仓'>('空仓')
  const [instructionOpen, setInstructionOpen] = useState(false)
  const [auto, setAuto] = useState(false)
  const [ordered, setOrdered] = useState(false)

  useEffect(() => {
    if (!auto) return
    if (phase >= 4) { setAuto(false); return }
    const timer = window.setTimeout(() => setPhase(value => Math.min(4, value + 1)), 1600)
    return () => window.clearTimeout(timer)
  }, [auto, phase])

  const shouldBuy = decisionOf(auction, sector, leader) && position === '空仓'
  const decision = shouldBuy ? '买入' : '等待'
  const activePhase = PHASES[phase]!

  function preset(kind: 'strong' | 'mixed' | 'weak') {
    setOrdered(false)
    if (kind === 'strong') { setAuction('超预期'); setSector('强'); setLeader('确认'); setPosition('空仓'); setPhase(3); return }
    if (kind === 'weak') { setAuction('不及'); setSector('退潮'); setLeader('未确认'); setPosition('空仓'); setPhase(3); return }
    setAuction('符合'); setSector('分歧'); setLeader('未确认'); setPosition('空仓'); setPhase(1)
  }

  return (
    <div className="dk-root">
      <header className="dk-top">
        <div className="dk-brand"><span>验</span><div><b>验法</b><small>交易系统经营平台</small></div></div>
        <nav><button className="on">交易台</button><button>系统</button><button>资产</button><button>运行</button></nav>
        <div className="dk-top-right"><span className="dk-live"><i /> 盘中 · {activePhase.time}</span><button onClick={() => setAuto(v => !v)}>{auto ? '暂停' : '自动播放'}</button><button onClick={() => { setAuto(false); setPhase(1); setOrdered(false) }}><ReloadOutlined /> 重置</button></div>
      </header>

      <main className="dk-page">
        <section className="dk-head">
          <button className="dk-back">← 系统</button><span className="dk-badge">首</span>
          <div><h1>首板接力 <em>超短龙头</em></h1><p>11-24 周二 · {activePhase.time} · 空仓 · 草稿 v4</p></div>
          <div className="dk-head-stats"><span>市场 <b>混沌偏强</b></span><span>主线 <b>地产链</b></span><span>可用 <b>100%</b></span></div>
        </section>

        <div className="dk-layout">
          <aside className="dk-flow">
            <div className="dk-flow-head"><span>今日流程</span><b>11-24</b></div>
            {PHASES.map((item, index) => (
              <button key={item.title} className={`dk-phase ${index === phase ? 'active' : ''} ${index < phase ? 'done' : ''}`} onClick={() => { setPhase(index); setOrdered(false) }}>
                <span className="dk-phase-time">{item.time}</span>
                <i />
                <span className="dk-phase-title">{item.title}</span>
                <small>{index < phase ? '已完成' : index === phase ? '当前' : '等待'}</small>
              </button>
            ))}
            <div className="dk-script-version"><span>当前剧本</span><b>v4 · 未发布</b><p>盘前改看板块排名</p><button onClick={() => setInstructionOpen(true)}>查看版本</button></div>
          </aside>

          <section className="dk-main">
            <article className="dk-script">
              <header><div><span className="dk-kicker">08:30 · 盘前剧本</span><h2>今天做地产链，等龙头确认</h2></div><span className="dk-chip">v4 草稿</span></header>
              <div className="dk-script-grid">
                <div><span>市场环境</span><b>混沌偏强</b><p>指数 -0.4%，涨停 32，跌停 4；有主线，但没有全面扩散。</p></div>
                <div><span>主线板块</span><b>地产链</b><p>排名 2；昨日 5 家涨停；今天看是否继续扩散。</p></div>
                <div><span>龙头候选</span><b>万科 / 保利</b><p>万科看承接，保利看弹性；金地只做跟风观察。</p></div>
              </div>
              <div className="dk-scenario"><span>情景</span><p><b>强：</b>地产链保持前 3，万科封板 → 买龙头。<b>分歧：</b>保利回封、万科不破均线 → 等确认。<b>退潮：</b>板块跌出前 8 → 不做。</p></div>
            </article>

            <div className="dk-two">
              <article className="dk-card">
                <header><span className="dk-kicker">09:20 · 竞价 vs 预期</span><h2>谁超预期</h2></header>
                <div className="dk-table">
                  <div className="dk-tr head"><span>标的</span><span>预期</span><span>实际</span><span>结论</span></div>
                  {LEADERS.map(item => (
                    <div className="dk-tr" key={item.code}>
                      <span><b>{item.name}</b><small>{item.role}</small></span>
                      <span>{item.expected}</span>
                      <span>{item.actual}</span>
                      <span className={`dk-verdict ${item.verdict}`}>{item.verdict}</span>
                    </div>
                  ))}
                </div>
                <p className="dk-note">竞价只能说明开盘强弱；能不能买还要看板块和龙头确认。</p>
              </article>

              <article className="dk-card">
                <header><span className="dk-kicker">09:25 · 板块排名</span><h2>主线还在不在</h2></header>
                <div className="dk-sector-list">
                  {SECTORS.map(item => (
                    <div className={`dk-sector ${item.tone}`} key={item.name}><span>{item.rank}</span><b>{item.name}</b><em>{item.change}</em><small>{item.limit} 家涨停</small></div>
                  ))}
                </div>
                <p className="dk-note">板块排名和涨停家数比单只股票更能说明情绪。</p>
              </article>
            </div>

            <article className={`dk-decision ${shouldBuy ? 'buy' : 'wait'}`}>
              <div className="dk-decision-main">
                <span className="dk-kicker">当前决策 · {activePhase.time}</span>
                <h2>{ordered ? '已买入 20%' : decision}</h2>
                <p>{ordered ? '模拟成交：万科A · 20% 仓位。' : shouldBuy ? '板块强 + 龙头确认 + 竞价不弱，满足买入条件。' : `不买：${sector !== '强' ? '板块不强' : leader !== '确认' ? '龙头未确认' : '竞价不及'}。`}</p>
                <div className="dk-reasons"><span>依据</span><i>地产链排名 2</i><i>万科竞价 {auction}</i><i>龙头 {leader}</i><i>持仓 {position}</i></div>
              </div>
              <div className="dk-decision-actions">
                {shouldBuy && !ordered ? <button className="dk-primary" onClick={() => { setOrdered(true); setPosition('半仓') }}>买入 20%</button> : <button className="dk-ghost" disabled>等待触发</button>}
                <button className="dk-ghost" onClick={() => setPhase(Math.min(4, phase + 1))}>下一轮 →</button>
              </div>
            </article>

            <div className="dk-log">
              <span>判断记录</span>
              {[
                ['08:30', '盘前剧本', '地产链为主线，万科/保利候选'],
                ['09:20', '竞价', `万科${auction}；保利${auction === '不及' ? '不及' : '超预期'}；板块${sector}`],
                ['09:25', '开盘前', `龙头${leader === '确认' ? '确认' : '未确认'}；${shouldBuy ? '满足买入条件' : '继续观察'}`],
              ].map(([time, title, text]) => <div className="dk-log-row" key={time}><span>{time}</span><b>{title}</b><p>{text}</p></div>)}
            </div>
          </section>

          <aside className="dk-ai">
            <div className="dk-ai-head"><span>AI 观察</span><b>全局上下文</b></div>
            <div className="dk-ai-body">
              <p className="dk-ai-summary">当前不是“竞价好就买”。地产链排名 2，但板块{sector}，龙头{leader === '确认' ? '已确认' : '未确认'}。</p>
              <div className="dk-ai-state">
                <div><span>市场</span><b>混沌偏强</b></div><div><span>板块</span><b>{sector}</b></div><div><span>龙头</span><b>{leader}</b></div><div><span>持仓</span><b>{position}</b></div>
              </div>
              <div className="dk-ai-block"><span>最近变化</span><p>万科竞价 +1.2%；保利 +4.8%；地产链成交占比 18% → 21%。</p></div>
              <div className="dk-ai-block"><span>为什么不是只看竞价</span><p>竞价强但板块分歧，容易冲高回落；必须等板块和龙头共振。</p></div>
              <div className="dk-ai-block"><span>下一次重点</span><p>{shouldBuy ? '确认封单是否稳定，再决定是否加仓。' : '等保利回封；万科站稳均线；地产链回到前 3。'}</p></div>
            </div>
            <div className="dk-ai-controls">
              <span>切换情景</span>
              <button onClick={() => preset('strong')}>强势</button>
              <button onClick={() => preset('mixed')}>分歧</button>
              <button onClick={() => preset('weak')}>退潮</button>
            </div>
            <button className="dk-ai-run" onClick={() => setPhase(Math.min(4, phase + 1))}><PlayCircleOutlined /> 运行下一轮</button>
          </aside>
        </div>
      </main>

      {instructionOpen && (
        <div className="dk-overlay" onMouseDown={() => setInstructionOpen(false)}>
          <div className="dk-version" onMouseDown={event => event.stopPropagation()}>
            <header><div><span className="dk-kicker">当前剧本</span><h2>v4 · 未发布</h2></div><button onClick={() => setInstructionOpen(false)}><CloseOutlined /></button></header>
            <p>发布于 v3。v4 的修改：盘前阶段从“看隔夜消息”改为“先看板块排名，再看隔夜消息”。</p>
            <div className="dk-version-diff"><div><span>v3</span>先看 @新闻 和 @涨停梯队，判断今天做哪个板块。</div><div><span>v4</span>盘前先看板块排名和隔夜消息，确认今天的主线板块。</div></div>
          </div>
        </div>
      )}
    </div>
  )
}
