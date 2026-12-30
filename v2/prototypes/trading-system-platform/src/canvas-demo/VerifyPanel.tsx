import type { RangeKey, VerifyDay, VerifyState, VerifyVerdict } from './verify'
import { DELTA_TEXT, RANGES, REVISION_A, REVISION_B, dayOutcome } from './verify'

type DrawerProps = {
  state: VerifyState
  range: RangeKey
  expanded: boolean
  nodeCount: number
  published: string
  onToggle: () => void
  onRangeChange: (range: RangeKey) => void
  onRerun: () => void
  onClose: () => void
  onOpenDay: (date: string) => void
  onPublish: () => void
  onSaveCase: () => void
}

const deltaClass = (delta: VerifyDay['delta']) => `cv-delta cv-delta-${delta}`

/** 验证抽屉：跑完才出现；收起时只留一行结论，不遮画布 */
export function VerifyDrawer({
  state, range, expanded, nodeCount, published, onToggle, onRangeChange, onRerun, onClose, onOpenDay, onPublish, onSaveCase,
}: DrawerProps) {
  const verdict = state.verdict
  const publishedElsewhere = published !== 'v3'
  const publishLabel = publishedElsewhere || state.sealed ? `已发布 ${published}` : '采用 A · 发布 v4'
  const done = Boolean(verdict) && !state.running
  const filled = Object.values(state.cells).reduce((sum, perDate) => sum + Object.keys(perDate).length, 0)
  const progress = state.dates.length ? Math.round((filled / (state.dates.length * Math.max(1, nodeCount))) * 100) : 0

  return (
    <section className={`cv-verify ${expanded ? 'expanded' : ''} ${done ? 'with-result' : ''}`} aria-label="验证结果">
      <header className="cv-verify-head">
        {state.running ? (
          <span className="cv-verify-state running"><span className="cv-spin" />验证中 · {state.progress}</span>
        ) : (
          <span className={`cv-verify-state ${verdict?.winner === 'a' ? 'good' : verdict?.winner === 'b' ? 'bad' : 'flat'}`}>
            {verdict?.winner === 'a' ? '✓' : verdict?.winner === 'b' ? '!' : '≈'} {verdict?.title ?? '验证完成'}
          </span>
        )}
        {publishedElsewhere && <span className="cv-verify-state sealed">🔒 已发布 {published}</span>}
        <span className="cv-verify-meta">
          {RANGES[range].label} · {REVISION_A.label} vs {REVISION_B.label}
        </span>
        {!done && !state.running && <span className="cv-verify-meta">尚无差异结论</span>}
        <span style={{ flex: 1 }} />
        <select className="cv-inbar-select" aria-label="验证范围" value={range} onChange={event => onRangeChange(event.target.value as RangeKey)}>
          {(Object.keys(RANGES) as RangeKey[]).map(key => <option key={key} value={key}>{RANGES[key].label}</option>)}
        </select>
        <button className="cv-tool" onClick={state.running ? undefined : onRerun} disabled={state.running}>↻ 重跑</button>
        <button className="cv-tool cv-collapse" onClick={onToggle} title={expanded ? '收起验证结果' : '展开验证结果'}>
          {expanded ? '▾ 收起' : '▸ 展开'}
        </button>
        <button className="cv-ws-close" onClick={onClose} aria-label="关闭验证结果">✕</button>
      </header>

      {state.running && (
        <div className="cv-verify-running">
          <div className="cv-progress"><i style={{ width: `${Math.max(6, progress)}%` }} /></div>
          <div className="cv-verify-steps">
            <span>① 冻结同一案例输入</span>
            <span className="on">② 逐日 A/B 回放 · {state.progress.replace(/^第 /, '')}</span>
            <span>③ 对齐差异</span>
          </div>
        </div>
      )}

      {expanded && done && verdict && (
        <div className="cv-verify-body">
          <p className="cv-verify-summary">
            <b>{verdict.summary}</b>
            <span>同一份冻结输入跑两个快照，差异只可能来自策略本身。</span>
          </p>
          <div className="cv-verify-stats">
            <div><span>更优 / 更差</span><b className="good">{verdict.aWins} / {verdict.bWins}</b><small>{RANGES[range].label} · 逐日判定</small></div>
            <div><span>假信号</span><b>{verdict.falseB} → {verdict.falseA}</b><small>发布版 → 草稿</small></div>
            <div><span>一致 / 不同</span><b>{verdict.same} / {verdict.different}</b><small>完全不同 / 方向同仓位不同</small></div>
            <div><span>成本</span><b>{verdict.costA} <em>vs</em> {verdict.costB}</b><small>tracked tokens</small></div>
          </div>
          <div className="cv-vtable-wrap">
          <table className="cv-vtable">
            <thead>
              <tr>
                <th>交易日</th>
                <th>A · {REVISION_A.label} <small>{REVISION_A.rule}</small></th>
                <th>B · {REVISION_B.label} <small>{REVISION_B.rule}</small></th>
                <th>判定</th>
              </tr>
            </thead>
            <tbody>
              {state.dates.map(date => {
                const day = dayOutcome('strat', 'proposal', date)
                return (
                  <tr key={date} onClick={() => onOpenDay(date)}>
                    <td className="cv-mono">{date}</td>
                    <td>{day.a.headline}</td>
                    <td>{day.b.headline}</td>
                    <td><span className={deltaClass(day.delta)}>{DELTA_TEXT[day.delta]}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
          <div className="cv-verify-foot">
            <span className="cv-verify-note">
              ▣ 盘前 / 数据节点两侧输入完全相同 · 人工节点未参与（不代你拍板）
              {state.caseIds.length > 0 && <> · 已存测试案例 {state.caseIds.length} 个</>}
            </span>
            <button className="cv-tool" onClick={onSaveCase}>◫ 存为测试案例</button>
            <button className="cv-tool cv-run" onClick={onPublish} disabled={publishedElsewhere || Boolean(state.sealed)}>
              {publishLabel}
            </button>
          </div>
        </div>
      )}

      {!expanded && done && verdict && (
        <div className="cv-verify-slim">
          <span>{verdict.summary}</span>
          <button className="cv-tool cv-run" onClick={onPublish} disabled={publishedElsewhere || Boolean(state.sealed)}>
            {publishLabel}
          </button>
        </div>
      )}
    </section>
  )
}

/** 逐日对比：点验证表的一行，看到两侧当天的完整产物与证据引用 */
export function VerifyDayModal({ date, onClose, onSaveCase }: { date: string; onClose: () => void; onSaveCase: () => void }) {
  const day = dayOutcome('strat', 'proposal', date)
  return (
    <div className="modal-backdrop cv-backdrop" onMouseDown={onClose}>
      <div className="cv-day-modal" role="dialog" aria-modal="true" aria-labelledby="cv-day-title" onMouseDown={event => event.stopPropagation()}>
        <header className="cv-day-head">
          <span className="cv-delta-label">{date} · 短线策略</span>
          <span className={deltaClass(day.delta)}>{DELTA_TEXT[day.delta]}</span>
          <span style={{ flex: 1 }} />
          <button className="cv-ws-close" onClick={onClose} aria-label="关闭逐日对比">✕</button>
        </header>
        <p className="cv-day-note">{day.note}</p>
        <div className="cv-day-grid">
          {([['a', REVISION_A], ['b', REVISION_B]] as const).map(([side, rev]) => {
            const result = day[side]
            return (
              <article key={side} className={`cv-day-side ${side}`}>
                <div className="cv-day-side-head">
                  <b>{side.toUpperCase()} · {rev.label}</b>
                  <span className="cv-mono">{rev.rule}</span>
                </div>
                <strong>{result.headline}</strong>
                <p>{result.detail}</p>
                <div className="cv-day-evidence">
                  {result.evidence.map(item => <span key={item}>{item}</span>)}
                </div>
              </article>
            )
          })}
        </div>
        <div className="cv-day-foot">
          <span>两侧输入由构造保证相同 · 判定只针对当日判断，不外推到收益</span>
          <button className="cv-tool" onClick={onSaveCase}>◫ 存为测试案例</button>
          <button className="cv-tool" onClick={onClose}>关闭</button>
        </div>
      </div>
    </div>
  )
}

/** 发布审查：把验证证据带进发布，而不是发布完再补理由 */
export function PublishModal({ verdict, range, sealed, onClose, onConfirm }: {
  verdict: VerifyVerdict
  range: RangeKey
  sealed?: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <div className="modal-backdrop cv-backdrop" onMouseDown={onClose}>
      <div className="cv-pub-modal" role="dialog" aria-modal="true" aria-labelledby="cv-pub-title" onMouseDown={event => event.stopPropagation()}>
        <header className="cv-pub-head">
          <div>
            <span className="cv-eyebrow">发布审查 · v4</span>
            <h2 id="cv-pub-title">把「草稿 r8」固化成下一版</h2>
          </div>
          <button className="cv-ws-close" onClick={onClose} aria-label="关闭发布审查">✕</button>
        </header>

        <section className="cv-pub-evidence">
          <b>本次要解决的问题</b>
          <p>发布版 v3 在{RANGES[range].label}内出现 {verdict.falseB} 次假信号；量比阈值 2.2 偏松。</p>
          <div className="cv-pub-evidence-row">
            <span className="cv-pub-check">✓</span>
            <div>
              <b>同条件对比证据</b>
              <p>{RANGES[range].label} · {REVISION_A.label} vs {REVISION_B.label}：{verdict.summary}</p>
            </div>
          </div>
          <div className="cv-pub-evidence-row">
            <span className="cv-pub-check">✓</span>
            <div>
              <b>命中未被牺牲</b>
              <p>11-06 / 11-12 两个命中日两侧方向一致；少掉的建议全部是次日回落的假信号。</p>
            </div>
          </div>
        </section>

        <div className="cv-pub-grid">
          <div><span>冻结内容</span><b>4 个节点 · 3 条纪律 · 5 条触发</b><small>发布后不可原地修改</small></div>
          <div><span>已知副作用</span><b>建议数 -2</b><small>样本仅 {RANGES[range].label}，未覆盖极端行情</small></div>
          <div><span>回滚条件</span><b>漏掉 ≥ 2 次首板晋级</b><small>回滚到发布版 v3</small></div>
        </div>

        <p className="cv-pub-note">发布只创建不可变快照，不启动运行计划，也不会写入账户；对比证据随版本一起封存。</p>

        <footer className="cv-pub-foot">
          <button className="cv-tool" onClick={onClose}>返回验证</button>
          <button className="cv-tool cv-run" onClick={onConfirm} disabled={Boolean(sealed)}>
            {sealed ? `已发布 ${sealed}` : '确认发布 v4'}
          </button>
        </footer>
      </div>
    </div>
  )
}
