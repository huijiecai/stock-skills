import { useQuery } from '@tanstack/react-query'
import { Button } from 'antd'
import { useNavigate } from 'react-router'
import { systemsApi } from '../../../api/endpoints'
import { ArchiveSection } from '../ArchiveSection'

/** 概览：只展示可从真实状态推导的信息（PRD §25 状态真实性）——无评分、无徽章。 */
export function OverviewTab({ systemId }: { systemId: string }) {
  const navigate = useNavigate()
  const system = useQuery({ queryKey: ['system', systemId], queryFn: () => systemsApi.get(systemId) })
  const draft = useQuery({ queryKey: ['draft', systemId], queryFn: () => systemsApi.draft(systemId) })
  const releases = useQuery({ queryKey: ['releases', systemId], queryFn: () => systemsApi.releases(systemId) })

  const stages = draft.data?.content.stages ?? []
  const s = system.data

  return (
    <div style={{ display: 'grid', gap: 14, maxWidth: 860 }}>
      <div className="p-card" style={{ padding: '16px 18px' }}>
        <div className="p-card-title" style={{ marginBottom: 12 }}>开发状态</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14 }}>
          <Metric label="未发布修改" value={`${s?.unpublishedChanges ?? '…'} 处`}
            hint={s?.unpublishedChanges ? '整套确认后在「发布版本」发布' : '草稿与最新发布一致'} />
          <Metric label="阶段" value={`${stages.length} 个`}
            hint="均未运行（试跑随 M2 开放）" />
          <Metric label="最近同条件对比" value="暂无"
            hint="同条件对比随 M3 开放" />
        </div>
      </div>

      <div className="p-card" style={{ padding: '16px 18px' }}>
        <div className="p-card-title" style={{ marginBottom: 6 }}>阶段摘要</div>
        {stages.length === 0 ? (
          <div className="p-empty" style={{ padding: '28px 16px' }}>
            <div className="p-empty-icon">🧱</div>
            <div className="p-empty-title">先创建第一个阶段</div>
            <div className="p-empty-sub">把方法拆成可独立运行的步骤，例如：扫描 → 信号 → 复核</div>
            <Button type="primary" onClick={() => navigate(`/systems/${systemId}`)}>
              去阶段编排
            </Button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 0 }}>
            {stages.map((st, i) => (
              <div key={st.stage_id}
                style={{ display: 'flex', alignItems: 'center', gap: 10,
                  padding: '10px 0', borderTop: i === 0 ? 'none' : '1px solid var(--p-line)' }}>
                <span style={{ width: 20, height: 20, borderRadius: 6, flex: 'none',
                  background: 'var(--p-blue-soft)', color: 'var(--p-blue)',
                  fontSize: 12, display: 'inline-flex', alignItems: 'center',
                  justifyContent: 'center' }}>{i + 1}</span>
                <strong style={{ fontSize: 13.5 }}>{st.name}</strong>
                <span className="p-chip p-chip-gray">{st.code}</span>
                <span style={{ color: 'var(--p-muted)', fontSize: 12.5, flex: 1,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {st.description || '（无说明）'}
                </span>
                <span className="p-chip p-chip-gray">{st.outputs.length} 输出</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="p-card" style={{ padding: '16px 18px' }}>
        <div className="p-card-title" style={{ marginBottom: 10 }}>发布版本</div>
        {(releases.data?.length ?? 0) === 0 ? (
          <div style={{ color: 'var(--p-muted)', fontSize: 13 }}>
            还没有发布版本。草稿阶段可以自由修改；发布会冻结整套系统为不可变版本，只有发布版本能部署到账户。
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {releases.data!.map((r) => (
              <span key={r.id} className="p-chip p-chip-blue" title={r.problemStatement}>
                v{r.version} · {new Date(r.publishedAt).toLocaleDateString('zh-CN')}
              </span>
            ))}
          </div>
        )}
      </div>

      {s && <ArchiveSection system={s} />}
    </div>
  )
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--p-muted)', marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 600 }}>{value}</div>
      {hint && <div style={{ fontSize: 11.5, color: 'var(--p-soft)', marginTop: 2 }}>{hint}</div>}
    </div>
  )
}
