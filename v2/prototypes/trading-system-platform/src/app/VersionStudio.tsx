import { useEffect, useState } from 'react'
import { CloseOutlined, EditOutlined, HistoryOutlined } from '@ant-design/icons'
import './review.css'

type Step = {
  id: string
  time: string
  title: string
  kind: string
  description: string
  instruction: string
  buy: 'confirm' | 'auto'
  sell: 'confirm' | 'auto'
}

type Version = {
  id: string
  label: string
  state: 'draft' | 'published'
  note: string
  createdAt: string
  steps: Step[]
}

const OLD_STEPS: Step[] = [
  { id: 'pre', time: '08:30', title: '盘前定方向', kind: '一次', description: '隔夜消息、昨日涨停梯队、今日预期。', instruction: '先看 @新闻 和 @涨停梯队，判断今天做哪个板块，产出盘前文档。', buy: 'auto', sell: 'auto' },
  { id: 'mid', time: '09:15–15:00', title: '盘中执行', kind: '循环 5 分钟', description: '指数 → 板块排名 → 板块内领涨 → 资金确认。', instruction: '当 @上证指数 涨幅 > 2% 时，从 @涨停池 选上板个股，@下单 买入，买前问我；当 @板块排名 跌出前 8，或 @龙头炸板 时卖出。', buy: 'confirm', sell: 'confirm' },
  { id: 'post', time: '15:05', title: '盘后复盘', kind: '一次', description: '成交、账户、当日判断。', instruction: '收盘后看 @成交、@账户 和当日判断，写复盘和明日预案。', buy: 'auto', sell: 'auto' },
]

const DRAFT_STEPS: Step[] = [
  { ...OLD_STEPS[0]!, instruction: '盘前先看板块排名和隔夜消息，确认今天的主线板块；如果板块排名与隔夜消息冲突，不做。每条判断记录来源和时间，产出盘前结论清单。', sell: 'confirm' },
  OLD_STEPS[1]!,
  OLD_STEPS[2]!,
]

const INITIAL_VERSIONS: Version[] = [
  { id: 'v3', label: 'v3', state: 'published', note: '补「板块退潮」卖出指令', createdAt: '11-06', steps: OLD_STEPS },
  { id: 'v4', label: 'v4', state: 'draft', note: '盘前改看板块排名', createdAt: '11-12', steps: DRAFT_STEPS },
]

function orderedVersions(versions: Version[]) {
  return [...versions].sort((a, b) => {
    if (a.state !== b.state) return a.state === 'draft' ? -1 : 1
    return b.label.localeCompare(a.label, 'en', { numeric: true })
  })
}

function nextVersion(versions: Version[]) {
  const max = versions.reduce((value, version) => Math.max(value, Number(version.label.replace(/^v/, '')) || 0), 0)
  return `v${max + 1}`
}

function changed(step: Step, old?: Step) {
  if (!old) return true
  return step.title !== old.title || step.time !== old.time || step.kind !== old.kind
    || step.instruction !== old.instruction || step.buy !== old.buy || step.sell !== old.sell
}

function LongText({ text, lines = 5 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 180 || text.split('\n').length > lines
  return (
    <div className={`vr-long ${open ? 'open' : ''}`}>
      <div className="vr-long-text" style={{ WebkitLineClamp: open ? 'unset' : lines }}>{text}</div>
      {long && <button type="button" onClick={() => setOpen(v => !v)}>{open ? '收起' : '展开全文'}</button>}
    </div>
  )
}

function permissionText(step: Step) {
  return `买 ${step.buy === 'auto' ? '自动' : '需确认'} · 卖 ${step.sell === 'auto' ? '自动' : '需确认'}`
}

export function VersionStudio() {
  const [versions, setVersions] = useState<Version[]>(INITIAL_VERSIONS)
  const [steps, setSteps] = useState<Step[]>(DRAFT_STEPS)
  const [drawer, setDrawer] = useState(false)
  const [preview, setPreview] = useState<Version | null>(null)
  const [compareOn, setCompareOn] = useState(false)
  const [compareId, setCompareId] = useState('v3')
  const [editStep, setEditStep] = useState<Step | null>(null)
  const [historyStep, setHistoryStep] = useState<Step | null>(null)
  const [publishOpen, setPublishOpen] = useState(false)

  const draft = versions.find(version => version.state === 'draft')
  const published = [...versions].reverse().find(version => version.state === 'published')
  const baseline = published?.steps ?? []
  const changes = steps.filter(step => changed(step, baseline.find(item => item.id === step.id)))
  const compareVersion = versions.find(version => version.id === compareId) ?? published
  const compareSteps = compareOn ? compareVersion?.steps ?? [] : []
  const shownSteps = preview ? (preview.state === 'draft' ? steps : preview.steps) : steps
  const readOnly = Boolean(preview)

  useEffect(() => {
    if (preview && preview.state === 'draft') setPreview({ ...preview, steps })
  }, [steps]) // eslint-disable-line react-hooks/exhaustive-deps

  function markDirty(nextSteps: Step[]) {
    setSteps(nextSteps)
    if (draft) {
      setVersions(list => list.map(version => version.id === draft.id ? { ...version, steps: nextSteps } : version))
    } else {
      const label = nextVersion(versions)
      setVersions(list => [...list, { id: label, label, state: 'draft', note: '未发布修改', createdAt: '刚刚', steps: nextSteps }])
    }
  }

  function saveStep(step: Step) {
    markDirty(steps.map(item => item.id === step.id ? step : item))
    setEditStep(null)
  }

  function publish() {
    if (!draft) return
    setVersions(list => list.map(version => version.id === draft.id
      ? { ...version, state: 'published', steps, note: version.note || '发布新版本', createdAt: '刚刚' }
      : version))
    setPublishOpen(false)
    setCompareOn(false)
  }

  function viewVersion(version: Version) {
    setDrawer(false)
    setPreview(version.state === 'draft' ? { ...version, steps } : version)
  }

  function compare(version: Version) {
    setDrawer(false)
    setPreview(null)
    setCompareId(version.id)
    setCompareOn(true)
  }

  return (
    <div className="vr-root">
      <header className="vr-top">
        <div className="vr-brand"><span>验</span><div><b>验法</b><small>交易系统经营平台</small></div></div>
        <nav><button className="on">交易系统</button><button>账户</button><button>研究</button></nav>
        <div className="vr-top-right"><button>AI</button><button>搜索 ⌘K</button><button>通知</button><span className="vr-avatar">蔡</span></div>
      </header>

      <main className="vr-page">
        <div className="vr-sys-head">
          <button className="vr-back">← 交易系统</button>
          <span className="vr-badge">首</span>
          <div><h1>首板接力</h1><p>盘前定方向，盘中盯板块，资金确认买龙头</p></div>
          <div className="vr-head-actions">
            <button className="vr-version-pill" onClick={() => setDrawer(true)}>
              <b>{published?.label ?? '—'}</b> 已发布
            </button>
            {draft && (
              <button className={`vr-dirty ${changes.length ? '' : 'clean'}`} onClick={() => { setPreview(null); setCompareOn(v => !v) }}>
                {changes.length ? `● ${changes.length} 处未发布修改` : '无未发布修改'}
              </button>
            )}
            {draft && <button className="vr-btn ghost" onClick={() => { setPreview(null); setCompareOn(v => !v) }}>{compareOn ? '退出比较' : `比较 ${published?.label ?? ''}`}</button>}
            {draft && <button className="vr-btn primary" onClick={() => setPublishOpen(true)}>发布 {draft.label}</button>}
          </div>
        </div>

        <div className="vr-toolbar">
          <div><h2>系统定义</h2><p>{preview ? `正在查看 ${preview.label} · ${preview.state === 'draft' ? '草稿' : '已发布'} · 只读` : draft ? `草稿 ${draft.label} · ${changes.length} 处未发布修改` : `${published?.label} 已发布`}</p></div>
          {preview && <button className="vr-btn ghost" onClick={() => setPreview(null)}>返回当前草稿</button>}
          {!preview && <button className="vr-btn ghost" onClick={() => setPublishOpen(true)} disabled={!draft}>发布版本</button>}
        </div>

        {preview && <div className="vr-banner"><span>只读快照</span><b>{preview.label} · {preview.state === 'draft' ? '草稿 / 未发布' : '已发布'}</b><button onClick={() => setPreview(null)}>返回当前草稿 →</button></div>}

        <section className="vr-timeline">
          {shownSteps.map((step, index) => {
            const old = baseline.find(item => item.id === step.id)
            const isChanged = changed(step, old)
            const compareOld = compareOn ? compareSteps.find(item => item.id === step.id) : undefined
            const compareChanged = compareOn && changed(step, compareOld)
            return (
              <div className="vr-step-row" key={step.id}>
                <div className="vr-time">{step.time}</div>
                <div className="vr-rail"><i style={{ background: '#2f6fbf' }} />{index < shownSteps.length - 1 && <span />}</div>
                <article className={`vr-step ${compareChanged ? 'compare-changed' : ''} ${compareOn && !compareChanged ? 'dim' : ''}`}>
                  <header>
                    <span className="vr-step-icon">▤</span>
                    <h3>{step.title}</h3><span className="vr-kind">{step.kind}</span>
                    {isChanged && !preview && <span className="vr-changed">已修改</span>}
                    <span className="vr-spacer" />
                    <div className="vr-step-actions">
                      {!readOnly && <button onClick={() => setEditStep(step)} title="编辑"><EditOutlined /></button>}
                      <button onClick={() => setHistoryStep(step)} title="阶段历史"><HistoryOutlined /></button>
                    </div>
                  </header>
                  <div className="vr-instruction">{readOnly ? <LongText text={step.instruction} /> : step.instruction}</div>
                  <div className="vr-meta"><span>{step.time} · {step.kind}</span><span>{permissionText(step)}</span></div>

                  {compareOn && compareChanged && (
                    <div className="vr-diff">
                      <div className="before"><span>对照 {compareVersion?.label}</span>{compareOld ? <LongText text={compareOld.instruction} lines={4} /> : '该阶段在此版本中不存在'}</div>
                      <div className="after"><span>当前草稿</span><LongText text={step.instruction} lines={4} /></div>
                    </div>
                  )}
                </article>
              </div>
            )
          })}
        </section>
      </main>

      {drawer && (
        <div className="vr-overlay" onMouseDown={() => setDrawer(false)}>
          <aside className="vr-drawer" onMouseDown={event => event.stopPropagation()}>
            <header><div><span>版本</span><h2>版本历史</h2></div><button onClick={() => setDrawer(false)} aria-label="关闭"><CloseOutlined /></button></header>
            <p className="vr-muted">草稿也是版本，只是尚未发布。</p>
            <div className="vr-version-list">
              {orderedVersions(versions).map(version => (
                <div className={`vr-version-row ${version.state}`} key={version.id}>
                  <div><b>{version.label}</b><span>{version.state === 'draft' ? '草稿 · 未发布' : '已发布'} · {version.createdAt}</span></div>
                  <p>{version.note}</p>
                  <div className="vr-version-actions">
                    <button onClick={() => viewVersion(version)}>查看</button>
                    {version.state === 'published' && <button onClick={() => compare(version)}>与当前草稿对比</button>}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {editStep && <EditStep step={editStep} onClose={() => setEditStep(null)} onSave={saveStep} />}
      {historyStep && <StageHistory step={historyStep} versions={versions} currentSteps={steps} onClose={() => setHistoryStep(null)} />}
      {publishOpen && (
        <div className="vr-overlay" onMouseDown={() => setPublishOpen(false)}>
          <div className="vr-publish" onMouseDown={event => event.stopPropagation()}>
            <span className="vr-kicker">发布</span>
            <h2>发布 {draft?.label}？</h2>
            <p>将把当前草稿冻结成不可变版本；已有运行不会自动升级。</p>
            <ul>
              <li>{changes.length} 个阶段有修改</li>
              <li>发布后仍可回看 {published?.label}</li>
              <li>发布不会自动部署</li>
            </ul>
            <footer><button className="vr-btn ghost" onClick={() => setPublishOpen(false)}>取消</button><button className="vr-btn primary" onClick={publish}>确认发布 {draft?.label}</button></footer>
          </div>
        </div>
      )}
    </div>
  )
}

function EditStep({ step, onClose, onSave }: { step: Step; onClose: () => void; onSave: (step: Step) => void }) {
  const [instruction, setInstruction] = useState(step.instruction)
  const [title, setTitle] = useState(step.title)
  return (
    <div className="vr-overlay" onMouseDown={onClose}>
      <form className="vr-edit" onMouseDown={event => event.stopPropagation()} onSubmit={event => { event.preventDefault(); onSave({ ...step, title: title.trim() || step.title, instruction }) }}>
        <header><div><span className="vr-kicker">系统定义 / 阶段</span><h2>编辑阶段</h2></div><button type="button" onClick={onClose}>×</button></header>
        <label><span>阶段名称</span><input value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label><span>策略指令</span><textarea rows={9} value={instruction} onChange={event => setInstruction(event.target.value)} /></label>
        <footer><button type="button" className="vr-btn ghost" onClick={onClose}>取消</button><button className="vr-btn primary" type="submit">保存修改</button></footer>
      </form>
    </div>
  )
}

function StageHistory({ step, versions, currentSteps, onClose }: { step: Step; versions: Version[]; currentSteps: Step[]; onClose: () => void }) {
  return (
    <div className="vr-overlay" onMouseDown={onClose}>
      <div className="vr-history" onMouseDown={event => event.stopPropagation()}>
        <header><div><span className="vr-kicker">阶段历史</span><h2>{step.title}</h2></div><button onClick={onClose}>关闭</button></header>
        <div className="vr-history-body">
          {orderedVersions(versions).map(version => {
            const versionStep = version.state === 'draft'
              ? currentSteps.find(item => item.id === step.id)
              : version.steps.find(item => item.id === step.id)
            return (
              <div className="vr-history-row" key={version.id}>
                <div><b>{version.label}</b><span>{version.state === 'draft' ? '草稿 · 未发布' : '已发布'} · {version.createdAt}</span></div>
                <div>{versionStep ? <LongText text={versionStep.instruction} lines={6} /> : <p className="vr-muted">这个阶段在此版本中不存在。</p>}
                  {versionStep && <small>{permissionText(versionStep)}</small>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
