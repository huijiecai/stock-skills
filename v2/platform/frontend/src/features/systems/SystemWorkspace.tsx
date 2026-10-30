import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftOutlined, EditOutlined, ExperimentOutlined, FolderOpenOutlined,
  HistoryOutlined, MessageOutlined, NodeIndexOutlined, PlayCircleOutlined,
  RocketOutlined, SettingOutlined } from '@ant-design/icons'
import { Button, message, Modal } from 'antd'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { systemsApi } from '../../api/endpoints'
import { AiDock } from '../../features/ai/AiDock'
import { useDock } from '../../features/ai/dockContext'
import { OverviewTab } from './tabs/OverviewTab'
import { StrategyTab } from './tabs/StrategyTab'
import { StagesTab } from './tabs/StagesTab'
import { ReleasesTab } from './tabs/ReleasesTab'
import { IdentityDrawer } from './IdentityDrawer'
import { StatusTag } from '../../shared/StatusTag'
import { directoryStatus, systemIcon } from '../../shared/systemIcons'

const WORKSPACE_TABS = [
  { id: 'overview', zh: '系统概览', Icon: SettingOutlined },
  { id: 'strategy', zh: '策略开发', Icon: NodeIndexOutlined },
  { id: 'stages', zh: '阶段编排', Icon: FolderOpenOutlined },
  { id: 'trials', zh: '策略试跑', Icon: PlayCircleOutlined },
  { id: 'runs', zh: '运行记录', Icon: HistoryOutlined },
  { id: 'releases', zh: '发布版本', Icon: RocketOutlined },
]

export function SystemWorkspace() {
  const { systemId = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const dock = useDock()
  const [tab, setTab] = useState('overview')
  const [identityOpen, setIdentityOpen] = useState(false)
  const [aiConversationId, setAiConversationId] = useState<string | null>(
    () => localStorage.getItem(`platform.aiConv.${systemId}`),
  )

  const system = useQuery({ queryKey: ['system', systemId], queryFn: () => systemsApi.get(systemId) })
  const draft = useQuery({ queryKey: ['draft', systemId], queryFn: () => systemsApi.draft(systemId) })

  const conflictModal = useMutation({
    mutationFn: async () => { await qc.invalidateQueries({ queryKey: ['draft', systemId] }) },
  })

  const handleDraftError = (e: Error) => {
    if (e.message.includes('已被更新') || e.message.includes('DRAFT_REVISION_CONFLICT')) {
      Modal.warning({
        title: '工作草稿已被更新',
        content: '有人在另一个窗口修改了草稿。点击"加载最新"查看最新内容，再重做你的修改。',
        okText: '加载最新',
        onOk: () => conflictModal.mutate(),
      })
    } else {
      message.error(e.message)
    }
    qc.invalidateQueries({ queryKey: ['draft', systemId] })
  }

  if (system.isError) {
    return <main className="page-shell"><div className="empty-state">
      系统不存在或无权访问
      <Button style={{ marginLeft: 12 }} onClick={() => navigate('/systems')}>返回目录</Button>
    </div></main>
  }

  const { Icon: SysIcon, color } = systemIcon(system.data?.iconKey ?? 'folder')
  const stageCount = draft.data?.content.stages.length ?? 0
  const status = system.data
    ? directoryStatus({ latestReleaseVersion: system.data.latestReleaseVersion,
                        unpublishedChanges: system.data.unpublishedChanges })
    : ''
  const rightInset = dock.open ? dock.width + 14 : 0

  return (
    <>
      <main className="workspace-shell workspace-shell-v3"
        style={{ height: 'calc(100vh - 56px)', paddingRight: rightInset || undefined }}>
        <section className="system-context-bar">
          <button className="system-back-button" aria-label="返回交易系统目录"
            onClick={() => navigate('/systems')}>
            <ArrowLeftOutlined />
          </button>
          <span className="system-context-icon" style={{ background: `${color}12`, color }}>
            <SysIcon />
          </span>
          <div className="system-context-name">
            <h1>{system.data?.name ?? '…'}
              <i className="system-code-chip" title="系统短名 · 首次运行后冻结，用于运行编号">
                {system.data?.code}
              </i>
              {status && <span className="system-title-status"><StatusTag status={status} /></span>}
            </h1>
            <small>交易系统工作区</small>
          </div>
          <span className="system-context-fact">
            <small>发布版</small>
            <b>{system.data?.latestReleaseVersion != null
              ? `v${system.data.latestReleaseVersion}` : '草稿'}</b>
          </span>
          <span className="system-context-fact optional">
            <small>阶段</small><b>{stageCount}</b>
          </span>
          <div className="system-context-actions">
            {!system.data?.archivedAt && (
              <button className="secondary-button compact" onClick={() => setIdentityOpen(true)}>
                <EditOutlined />编辑信息
              </button>
            )}
            <button className="secondary-button compact"
              onClick={() => dock.setOpen(!dock.open)}>
              <MessageOutlined />AI 工作台
            </button>
          </div>
        </section>

        <nav className="workspace-tabs" aria-label="交易系统内部导航">
          {WORKSPACE_TABS.map(item => (
            <button key={item.id} className={tab === item.id ? 'active' : ''}
              onClick={() => setTab(item.id)}>
              <item.Icon />{item.zh}
            </button>
          ))}
        </nav>

        {system.data?.archivedAt && (
          <div className="p-card" style={{ marginBottom: 0, padding: '10px 16px',
            borderColor: 'var(--p-orange)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="status-tag status-paused">已归档</span>
            <span style={{ color: 'var(--p-muted)', fontSize: 13, flex: 1 }}>
              这套系统已归档：修订、发布与试跑被拒绝，历史与证据全部保留。可在「系统概览」恢复。
            </span>
          </div>
        )}

        <div className="workspace-tab-body">
          {tab === 'overview' && <OverviewTab systemId={systemId} onTab={setTab} />}
          {tab === 'strategy' && (
            <StrategyTab systemId={systemId} draft={draft.data} onError={handleDraftError}
              onTab={setTab}
              latestReleaseVersion={system.data?.latestReleaseVersion ?? null}
              unpublishedChanges={system.data?.unpublishedChanges ?? 0} />
          )}
          {tab === 'stages' && (
            <StagesTab systemId={systemId} draft={draft.data}
              unpublishedChanges={system.data?.unpublishedChanges ?? 0} onError={handleDraftError} />
          )}
          {tab === 'trials' && (
            <div className="empty-state">
              <ExperimentOutlined style={{ fontSize: 26, color: 'var(--p-soft)' }} />
              <div style={{ marginTop: 8 }}>试跑能力随 M2 开放——到时可选当前数据或历史记录，立即执行并留下完整证据</div>
            </div>
          )}
          {tab === 'runs' && (
            <div className="empty-state">
              <HistoryOutlined style={{ fontSize: 26, color: 'var(--p-soft)' }} />
              <div style={{ marginTop: 8 }}>还没有运行记录。M2 试跑开放后，每条运行都能打开完整证据</div>
            </div>
          )}
          {tab === 'releases' && (
            <ReleasesTab systemId={systemId} draft={draft.data} onError={handleDraftError} />
          )}
        </div>
      </main>

      {system.data && (
        <IdentityDrawer open={identityOpen} onClose={() => setIdentityOpen(false)}
          system={system.data} draft={draft.data} onError={handleDraftError} />
      )}

      <AiDock
        systemId={systemId}
        systemName={system.data?.name}
        stageOptions={(draft.data?.content.stages ?? []).map(s => ({
          id: s.stage_id, name: s.name, code: s.code,
        }))}
        conversationId={aiConversationId}
        onConversationCreated={id => {
          setAiConversationId(id)
          localStorage.setItem(`platform.aiConv.${systemId}`, id)
        }}
        onApplied={() => {
          qc.invalidateQueries({ queryKey: ['draft', systemId] })
          qc.invalidateQueries({ queryKey: ['system', systemId] })
        }}
      />
    </>
  )
}
