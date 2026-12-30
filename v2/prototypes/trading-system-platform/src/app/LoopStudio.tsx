import { useEffect, useState } from 'react'
import { CloseOutlined, PauseOutlined, PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import './loop.css'

type NodeId = 'premarket' | 'auction' | 'sector' | 'leader' | 'arbiter' | 'execute' | 'review'

type Auction = '超预期' | '符合' | '不及'
type Sector = '强' | '分歧' | '退潮'
type Leader = '确认' | '未确认'
type Position = '空仓' | '半仓'

type DecisionNode = {
  id: NodeId
  time: string
  title: string
  kind: string
  owner: string
  color: string
  inputs: string[]
  output: string
  outputType: string
  permission: string
  confidence: string
  invalidatesIf: string
}

const NODES: DecisionNode[] = [
  { id: 'premarket', time: '08:30', title: '盘前剧本', kind: 'AI 汇总', owner: '市场叙事者', color: '#4b6b9a', inputs: ['隔夜消息', '昨日涨停梯队', '板块排名'], output: '主线地产链；龙头候选万科、保利；盘前预期已生成', outputType: 'PremarketBrief', permission: '只读', confidence: '0.74', invalidatesIf: '主线跌出前 8 或龙头候选全部低开' },
  { id: 'auction', time: '09:20', title: '竞价判断', kind: 'AI 判断', owner: '竞价观察员', color: '#2f6fbf', inputs: ['盘前剧本', '竞价快照', '最近 3 轮'], output: '万科符合预期；保利超预期；板块分歧', outputType: 'AuctionVerdict', permission: '只读', confidence: '0.62', invalidatesIf: '开盘 5 分钟不封板 / 板块跌出前 8' },
  { id: 'sector', time: '09:25', title: '板块强度', kind: '数据 + AI', owner: '板块观察员', color: '#8a6a3d', inputs: ['竞价结论', '板块实时排名', '涨跌家数'], output: '地产链：分歧偏强；建材跟风不足', outputType: 'SectorState', permission: '只读', confidence: '0.58', invalidatesIf: '板块排名继续下滑、涨停家数减少' },
  { id: 'leader', time: '09:25', title: '龙头角色', kind: 'AI 判断', owner: '龙头识别者', color: '#6b4a7a', inputs: ['盘前剧本', '竞价结论', '板块强度', '封单变化'], output: '万科：龙头未确认；保利：候选，等回封', outputType: 'LeaderState', permission: '只读', confidence: '0.55', invalidatesIf: '龙头炸板或换人' },
  { id: 'arbiter', time: '09:30', title: '决策仲裁', kind: '规则 + AI', owner: '组合决策者', color: '#1f4e8c', inputs: ['全局态势', '板块状态', '龙头状态', '持仓', '权限'], output: '等待：不满足「板块强 + 龙头确认」', outputType: 'DecisionIntent', permission: '只读', confidence: '—', invalidatesIf: '板块转强 + 龙头确认才重新决策' },
  { id: 'execute', time: '09:31', title: '执行', kind: '确定性', owner: '执行器', color: '#8b3b32', inputs: ['DecisionIntent', '账户', '风控'], output: '本轮无订单：等待条件未满足', outputType: 'OrderResult', permission: '需确认', confidence: '—', invalidatesIf: '无订单' },
  { id: 'review', time: '15:00', title: '复盘', kind: 'AI 复盘', owner: '复盘教练', color: '#235b43', inputs: ['盘前剧本', '竞价结论', '决策', '成交'], output: '待收盘后对比预期与实际', outputType: 'Review', permission: '只读', confidence: '—', invalidatesIf: '待收盘' },
]

function contextFor(node: DecisionNode, step: number, controls: { auction: Auction; sector: Sector; leader: Leader; position: Position }, rounds: ReturnType<typeof roundsFor>) {
  return {
    global: [
      ['时间', step >= 3 ? '09:30' : step >= 2 ? '09:25' : '09:20'],
      ['市场环境', '混沌偏强'],
      ['主线板块', '地产链'],
      ['板块状态', controls.sector],
      ['龙头', controls.leader === '确认' ? '万科确认' : '未确认'],
      ['持仓', controls.position],
    ],
    local: node.inputs,
    recent: rounds.filter(round => round.time !== '15:00' || step >= 6).slice(Math.max(0, step - 2), Math.min(rounds.length, step + 1)).map(round => `${round.time} ${round.title}：${round.text}`),
    deltas: step >= 2 ? ['万科竞价 +1.2%，板块排名 2 → 3', '保利竞价 +4.8%，封单增加', '地产链成交额占比 18% → 21%'] : ['万科竞价 +1.2%', '地产链排名仍为 2'],
    claims: step >= 2
      ? [`竞价：万科${controls.auction}`, `板块：${controls.sector}`, `龙头：${controls.leader}`]
      : step >= 1 ? [`竞价：万科${controls.auction}`] : ['盘前：主线地产链'],
    output: nodeOutput(node.id, controls),
    permission: node.permission,
  }
}

function nodeOutput(id: NodeId, controls: { auction: Auction; sector: Sector; leader: Leader; position: Position }): string {
  switch (id) {
    case 'premarket': return '主线地产链；龙头候选万科、保利；盘前预期已生成'
    case 'auction': return `万科：${controls.auction}；保利：${controls.auction === '不及' ? '不及预期' : '候选'}；板块：${controls.sector}`
    case 'sector': return controls.sector === '强' ? '地产链：强，排名前 3；建材跟随' : controls.sector === '分歧' ? '地产链：分歧偏强；建材跟风不足' : '地产链：退潮；涨停家数减少'
    case 'leader': return controls.leader === '确认' ? '万科：龙头确认，封单稳定' : '万科：龙头未确认；保利：候选，等回封'
    case 'arbiter': return canBuyDecision(controls) ? '买入：板块强 + 龙头确认 + 竞价不弱' : `等待：${!canBuyDecision(controls) ? controls.sector !== '强' ? '板块不强' : controls.leader !== '确认' ? '龙头未确认' : '竞价不及' : ''}`
    case 'execute': return canBuyDecision(controls) ? '买入万科 20% · 模拟成交' : '本轮无订单：等待条件未满足'
    case 'review': return '待收盘后对比预期与实际'
  }
}

function canBuyDecision(controls: { auction: Auction; sector: Sector; leader: Leader; position: Position }) {
  return controls.auction !== '不及' && controls.sector === '强' && controls.leader === '确认' && controls.position !== '半仓'
}

function roundsFor(controls: { auction: Auction; sector: Sector; leader: Leader; position: Position }, canBuy: boolean) {
  return [
    { time: '08:30', title: '盘前', text: '形成盘前剧本：地产链为主线，万科/保利为候选，预期生成。' },
    { time: '09:20', title: '竞价', text: `万科${controls.auction}；保利${controls.auction === '不及' ? '不及预期' : '候选'}；板块${controls.sector}。` },
    { time: '09:25', title: '开盘前', text: `板块${controls.sector}；龙头${controls.leader === '确认' ? '确认' : '未确认'}；${controls.leader === '确认' ? '万科封单稳定。' : '保利等回封。'}` },
    { time: '09:30', title: '决策', text: canBuy ? '满足「板块强 + 龙头确认」，买入。' : '不满足「板块强 + 龙头确认」，等待。' },
    { time: '15:00', title: '复盘', text: '对比预期与实际，记录龙头识别和竞价判断的偏差。' },
  ]
}

function outputType(id: NodeId) {
  return { premarket: 'PremarketBrief', auction: 'AuctionVerdict', sector: 'SectorState', leader: 'LeaderState', arbiter: 'DecisionIntent', execute: 'OrderResult', review: 'Review' }[id]
}

function confidence(id: NodeId) {
  return { premarket: '0.74', auction: '0.62', sector: '0.58', leader: '0.55', arbiter: '—', execute: '—', review: '—' }[id]
}

function invalidatesIf(id: NodeId) {
  return {
    premarket: '主线跌出前 8 或龙头候选全部低开', auction: '开盘 5 分钟不封板 / 板块跌出前 8',
    sector: '板块排名继续下滑、涨停家数减少', leader: '龙头炸板或换人',
    arbiter: '板块转强 + 龙头确认才重新决策', execute: '无订单', review: '待收盘',
  }[id]
}

export function LoopStudio() {
  const [step, setStep] = useState(1)
  const [selected, setSelected] = useState<NodeId | null>(null)
  const [playing, setPlaying] = useState(false)
  const [controls, setControls] = useState<{ auction: Auction; sector: Sector; leader: Leader; position: Position }>({ auction: '符合', sector: '分歧', leader: '未确认', position: '空仓' })

  useEffect(() => {
    if (!playing) return
    if (step >= 6) { setPlaying(false); return }
    const timer = window.setTimeout(() => setStep(value => Math.min(6, value + 1)), 1400)
    return () => window.clearTimeout(timer)
  }, [playing, step])

  const active = NODES[step] ?? NODES[NODES.length - 1]!
  const canBuy = canBuyDecision(controls)
  const rounds = roundsFor(controls, canBuy)
  const decision = step >= 4 ? (canBuy ? '买入' : '等待') : '未产生'

  function advance() {
    setStep(value => Math.min(6, value + 1))
  }

  function reset() {
    setPlaying(false)
    setStep(1)
    setSelected(null)
  }

  return (
    <div className="lp-root">
      <header className="lp-top">
        <div className="lp-brand"><span>验</span><div><b>验法</b><small>交易系统经营平台 · 决策循环原型</small></div></div>
        <nav><button className="on">决策循环</button><button disabled title="原型暂未展开">版本</button><button disabled title="原型暂未展开">资产</button></nav>
        <div className="lp-top-right">
          <span className="lp-live"><i /> 盘中 · {active.time}</span>
          <button onClick={() => setPlaying(v => !v)}>{playing ? <PauseOutlined /> : <PlayCircleOutlined />}{playing ? '暂停' : '自动播放'}</button>
          <button onClick={reset}><ReloadOutlined /> 重置</button>
        </div>
      </header>

      <main className="lp-page">
        <section className="lp-sys">
          <button className="lp-back">← 交易系统</button>
          <span className="lp-badge">首</span>
          <div><h1>首板接力</h1><p>11-24 周二 · 盘中 · 空仓</p></div>
          <div className="lp-sys-stats"><span>环境 <b>混沌偏强</b></span><span>主线 <b>地产链</b></span><span>持仓 <b>空仓</b></span></div>
        </section>

        <div className="lp-layout">
          <section className="lp-main">
            <div className="lp-section-head"><div><h2>全局态势板</h2><p>每一轮都更新，所有节点从这里读全局上下文。</p></div><span className="lp-round">第 {step + 1} 轮 · {active.time}</span></div>
            <div className="lp-board">
              <article><span>市场环境</span><b>混沌偏强</b><small>指数 -0.4% · 涨停 32 · 跌停 4</small></article>
              <article><span>主线板块</span><b>地产链</b><small>排名 2 · 建材排名 9 · {controls.sector}</small></article>
              <article><span>龙头状态</span><b>{controls.leader === '确认' ? '已确认' : '未确认'}</b><small>竞价 {controls.auction} · 板块 {controls.sector}</small></article>
              <article><span>持仓</span><b>{controls.position}</b><small>{controls.position === '空仓' ? '可用仓位 100%' : '可用仓位 50%'}</small></article>
              <article className="wide"><span>盘前剧本</span><b>地产链 · 万科/保利</b><small>预期：万科高开 3–5%；情景：板块强买龙头，分歧等回封，退潮不做。</small></article>
            </div>

            <div className="lp-section-head flow-head"><div><h2>今日决策链</h2><p>点节点查看它实际拿到的上下文。</p></div><span className="lp-hint">节点可单独运行</span></div>
            <div className="lp-flow">
              {NODES.map((node, index) => {
                const status = index === 0 ? 'done' : index < step ? 'done' : index === step ? 'active' : 'pending'
                return (
                  <div className="lp-node-wrap" key={node.id}>
                    <button className={`lp-node ${status} ${selected === node.id ? 'selected' : ''}`} onClick={() => setSelected(node.id)}>
                      <span className="lp-node-time">{node.time}</span>
                      <span className="lp-node-icon" style={{ color: node.color }}>{index === 0 ? '▤' : index === 4 ? '◆' : '◇'}</span>
                      <b>{node.title}</b>
                      <small>{node.kind} · {node.owner}</small>
                      <span className={`lp-status ${status}`}>{status === 'done' ? '已完成' : status === 'active' ? '当前' : '待运行'}</span>
                      <span className="lp-node-output">{status === 'done' ? nodeOutput(node.id, controls) : '等待上游上下文'}</span>
                    </button>
                    {index < NODES.length - 1 && <span className="lp-arrow">→</span>}
                  </div>
                )
              })}
            </div>

            <section className="lp-rounds">
              <div className="lp-section-head"><div><h2>轮次记录</h2><p>每轮都保存输入、结论和决策。</p></div></div>
              <div className="lp-round-list">
                {rounds.filter(round => round.time !== '15:00' || step >= 6).slice(0, Math.min(rounds.length, step + 1)).map((round, index) => (
                  <div className="lp-round-row" key={round.time}>
                    <span>{round.time}</span><b>{round.title}</b><p>{round.text}</p>
                    <em>{index < step ? '已完成' : '当前'}</em>
                  </div>
                ))}
              </div>
            </section>
          </section>

          <aside className="lp-side">
            <div className="lp-side-head"><span>本轮</span><b>{active.time} · {active.title}</b></div>
            <div className="lp-side-body">
              <div className="lp-decision"><span>仲裁结论</span><b>{decision}</b><p>{step >= 4 ? (canBuy ? '满足「板块强 + 龙头确认」，买入。' : '不满足「板块强 + 龙头确认」，不买。') : '等待竞价和龙头确认。'}</p></div>
              <div className="lp-side-list">
                <div><span>为什么看全局</span><p>竞价只说明开盘强弱，板块和龙头决定能不能买。</p></div>
                <div><span>本轮关注</span><p>保利是否回封；万科是否站稳均线；地产链排名是否回到前 3。</p></div>
                <div><span>下一步</span><p>{step >= 4 ? '继续观察，等待下一次触发。' : '运行下一轮，更新板块/龙头。'}</p></div>
              </div>
              <div className="lp-controls">
                <span>盘面控制</span>
                <div><b>万科竞价</b>{(['超预期', '符合', '不及'] as Auction[]).map(value => <button key={value} className={controls.auction === value ? 'on' : ''} onClick={() => setControls(c => ({ ...c, auction: value }))}>{value}</button>)}</div>
                <div><b>板块</b>{(['强', '分歧', '退潮'] as Sector[]).map(value => <button key={value} className={controls.sector === value ? 'on' : ''} onClick={() => setControls(c => ({ ...c, sector: value }))}>{value}</button>)}</div>
                <div><b>龙头</b>{(['确认', '未确认'] as Leader[]).map(value => <button key={value} className={controls.leader === value ? 'on' : ''} onClick={() => setControls(c => ({ ...c, leader: value }))}>{value}</button>)}</div>
                <div><b>持仓</b>{(['空仓', '半仓'] as Position[]).map(value => <button key={value} className={controls.position === value ? 'on' : ''} onClick={() => setControls(c => ({ ...c, position: value }))}>{value}</button>)}</div>
              </div>
              <div className="lp-presets">
                <button onClick={() => { setControls({ auction: '超预期', sector: '强', leader: '确认', position: '空仓' }); setStep(5) }}>强势剧本</button>
                <button onClick={() => { setControls({ auction: '符合', sector: '分歧', leader: '未确认', position: '空仓' }); setStep(5) }}>分歧剧本</button>
                <button onClick={() => { setControls({ auction: '不及', sector: '退潮', leader: '未确认', position: '空仓' }); setStep(5) }}>退潮剧本</button>
              </div>
              <button className="lp-next" onClick={advance} disabled={step >= 6}>{step >= 6 ? '本轮结束' : '运行下一轮'} →</button>
            </div>
          </aside>
        </div>
      </main>

      {selected && <Inspector node={NODES.find(node => node.id === selected)!} step={step} onClose={() => setSelected(null)} onRun={index => setStep(value => Math.max(value, Math.min(6, index + 1)))} controls={controls} />}
    </div>
  )
}

function Inspector({ node, step, onClose, onRun, controls }: { node: DecisionNode; step: number; onClose: () => void; onRun: (index: number) => void; controls: { auction: Auction; sector: Sector; leader: Leader; position: Position } }) {
  const context = contextFor(node, step, controls, roundsFor(controls, canBuyDecision(controls)))
  const index = NODES.findIndex(item => item.id === node.id)
  return (
    <div className="lp-overlay" onMouseDown={onClose}>
      <aside className="lp-inspector" onMouseDown={event => event.stopPropagation()}>
        <header><div><span className="lp-kicker">节点上下文</span><h2>{node.title}</h2><p>{node.time} · {node.kind} · {node.owner}</p></div><button onClick={onClose}><CloseOutlined /></button></header>
        <div className="lp-inspector-body">
          <section><h3>全局态势</h3><div className="lp-context-grid">{context.global.map(([key, value]) => <div key={key}><span>{key}</span><b>{value}</b></div>)}</div></section>
          <section><h3>本轮局部输入</h3><div className="lp-chips">{context.local.map(item => <span key={item}>{item}</span>)}</div></section>
          <section><h3>最近轮次</h3>{context.recent.map(item => <p className="lp-context-line" key={item}>{item}</p>)}</section>
          <section><h3>本轮变化</h3>{context.deltas.map(item => <p className="lp-context-line" key={item}>{item}</p>)}</section>
          <section><h3>其他节点结论</h3><div className="lp-chips">{context.claims.map(item => <span key={item}>{item}</span>)}</div></section>
          <section><h3>输出</h3><div className="lp-output-box"><span>{outputType(node.id)}</span><p>{nodeOutput(node.id, controls)}</p><small>证据：竞价快照 · 板块排名 · 龙头封单 · 置信度 {confidence(node.id)}</small><small>失效条件：{invalidatesIf(node.id)}</small></div></section>
          <section><h3>权限</h3><p className="lp-muted">{node.permission}。执行节点只能使用已发布版本并绑定账户。</p></section>
        </div>
        <footer><span>{index === 0 ? '盘前已运行' : index < step ? '已运行' : '等待运行'}</span><button className="lp-btn primary" onClick={() => { onRun(index); onClose() }}>{index < step ? '重新运行' : '运行此节点'}</button></footer>
      </aside>
    </div>
  )
}
