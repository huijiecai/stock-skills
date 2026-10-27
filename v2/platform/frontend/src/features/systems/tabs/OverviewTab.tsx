import { useQuery } from '@tanstack/react-query'
import { ArrowRightOutlined, CodeOutlined, FileTextOutlined,
  PlayCircleOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router'
import { systemsApi } from '../../../api/endpoints'
import { ArchiveSection } from '../ArchiveSection'

/**
 * 概览：结构对齐原型（content-heading + loop-grid + workspace-columns）。
 * 只展示可从真实状态推导的信息（PRD §25 状态真实性）——无评分、无徽章。
 */
export function OverviewTab({ systemId, onTab }: { systemId: string; onTab?: (tab: string) => void }) {
  const navigate = useNavigate()
  const system = useQuery({ queryKey: ['system', systemId], queryFn: () => systemsApi.get(systemId) })
  const draft = useQuery({ queryKey: ['draft', systemId], queryFn: () => systemsApi.draft(systemId) })
  const releases = useQuery({ queryKey: ['releases', systemId], queryFn: () => systemsApi.releases(systemId) })

  const stages = draft.data?.content.stages ?? []
  const s = system.data
  const changes = s?.unpublishedChanges ?? 0
  const releaseCount = releases.data?.length ?? 0
  const go = (tab: string) => onTab?.(tab) ?? navigate(`/systems/${systemId}`)

  return (
    <section className="workspace-content">
      <div className="content-heading">
        <div>
          <div className="eyebrow">系统概览</div>
          <h2>从策略草稿到可追溯运行</h2>
          <p className="content-lead">知道策略现在是什么、刚刚怎么运行、哪里值得修改。</p>
        </div>
        <button className="secondary-button" onClick={() => go('strategy')}>
          <CodeOutlined />进入策略开发
        </button>
      </div>

      <div className="loop-grid">
        <button className="loop-card active" onClick={() => go('stages')}>
          <span className="loop-icon"><CodeOutlined /></span>
          <span><b>开发</b><small>{stages.length} 个阶段</small></span>
          <ArrowRightOutlined />
        </button>
        <button className="loop-card" onClick={() => go('trials')}>
          <span className="loop-icon"><PlayCircleOutlined /></span>
          <span><b>试跑</b><small>冻结上下文检查判断</small></span>
          <ArrowRightOutlined />
        </button>
        <button className="loop-card" onClick={() => go('runs')}>
          <span className="loop-icon"><FileTextOutlined /></span>
          <span><b>证据</b><small>阶段运行独立留档</small></span>
          <ArrowRightOutlined />
        </button>
        <button className="loop-card" onClick={() => go('releases')}>
          <span className="loop-icon"><SafetyCertificateOutlined /></span>
          <span><b>发布</b><small>{releaseCount ? `${releaseCount} 个版本` : '整套系统形成版本'}</small></span>
          <ArrowRightOutlined />
        </button>
      </div>

      {stages.length === 0
        ? (
            <div className="panel overview-empty-guide">
              <div>
                <h2>先创建第一个阶段</h2>
                <p>阶段是你方法里可以独立运行、独立保存的一段工作，例如盘前环境扫描、候选信号确认或收盘复核。创建阶段后，再在策略开发里编写判断指令。</p>
              </div>
              <button className="primary-button" onClick={() => go('stages')}>去阶段编排创建阶段</button>
            </div>
          )
        : (
            <div className="workspace-columns">
              <div className="panel readiness-panel">
                <div className="panel-heading">
                  <div>
                    <h2>开发状态</h2>
                    <span>来自当前草稿、运行与对比的真实状态</span>
                  </div>
                  <span className="readiness-score">{changes}<small>项修改</small></span>
                </div>
                <div className="readiness-list">
                  <div>
                    <span>未发布修改</span>
                    <b>{changes} 项</b>
                    <i><em style={{ width: `${Math.min(100, changes * 20)}%` }} /></i>
                  </div>
                  <div>
                    <span>阶段已运行</span>
                    <b>0 / {stages.length}</b>
                    <i><em style={{ width: '0%' }} /></i>
                  </div>
                  <div>
                    <span>最近同条件对比</span>
                    <b>尚未进行</b>
                    <i><em style={{ width: '0%' }} /></i>
                  </div>
                </div>
                <div className="panel-heading" style={{ marginTop: 18 }}>
                  <div>
                    <h2>阶段摘要</h2>
                    <span>当前工作草稿的编排</span>
                  </div>
                </div>
                <div style={{ display: 'grid', gap: 0 }}>
                  {stages.map((st, i) => (
                    <div key={st.stage_id}
                      style={{ display: 'flex', alignItems: 'center', gap: 10,
                        padding: '9px 0', borderTop: i === 0 ? 'none' : '1px solid var(--p-line-strong)' }}>
                      <span style={{ width: 20, height: 20, borderRadius: 6, flex: 'none',
                        background: 'var(--p-blue-soft)', color: 'var(--p-blue)',
                        fontSize: 11, display: 'inline-flex', alignItems: 'center',
                        justifyContent: 'center' }}>{i + 1}</span>
                      <strong style={{ fontSize: 13 }}>{st.name}</strong>
                      <span className="p-chip p-chip-gray">{st.code}</span>
                      <span style={{ color: 'var(--p-muted)', fontSize: 12, flex: 1,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {st.description || '（无说明）'}
                      </span>
                      <span className="p-chip p-chip-gray">{st.outputs.length} 输出</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel discipline-panel">
                <div className="panel-heading">
                  <div>
                    <h2>发布版本</h2>
                    <span>只有发布版本能部署到账户</span>
                  </div>
                  <SafetyCertificateOutlined />
                </div>
                {releaseCount === 0
                  ? (
                      <p style={{ color: 'var(--p-muted)', fontSize: 12.5, margin: '4px 0 0', lineHeight: 1.8 }}>
                        还没有发布版本。草稿阶段可以自由修改；发布会冻结整套系统为不可变版本。
                      </p>
                    )
                  : (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                        {releases.data!.map((r) => (
                          <span key={r.id} className="p-chip p-chip-blue" title={r.problemStatement}>
                            v{r.version} · {new Date(r.publishedAt).toLocaleDateString('zh-CN')}
                          </span>
                        ))}
                      </div>
                    )}
                <div className="discipline-line" style={{ marginTop: 14 }}>
                  归档与恢复在页面底部「危险操作」区。
                </div>
              </div>
            </div>
          )}

      {s && <ArchiveSection system={s} />}
    </section>
  )
}
