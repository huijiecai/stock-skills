import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRightOutlined, CloudServerOutlined, CodeOutlined, InfoCircleOutlined,
  PlayCircleOutlined, PlusOutlined, SaveOutlined,
} from '@ant-design/icons'
import { useEffect, useState } from 'react'
import { message } from 'antd'
import { systemsApi } from '../../../api/endpoints'
import type { Draft } from '../../../api/types'

/**
 * 策略开发：结构对齐原型 studio 布局——左侧阶段指令列表 + 右侧策略编辑器面板。
 * 保存只写入工作草稿（产生新修订）；切换阶段有未保存修改时确认。
 */
export function StrategyTab({ systemId, draft, onError, onTab, latestReleaseVersion, unpublishedChanges }: {
  systemId: string
  draft?: Draft
  onError: (e: Error) => void
  onTab?: (tab: string) => void
  latestReleaseVersion?: number | null
  unpublishedChanges?: number
}) {
  const qc = useQueryClient()
  const stages = [...(draft?.content.stages ?? [])].sort((a, b) => a.position - b.position)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const stage = stages.find((s) => s.stage_id === selectedId) ?? stages[0]

  const [text, setText] = useState('')
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    setText(stage?.strategy_text ?? '')
    setDirty(false)
  }, [stage?.stage_id])
  // AI 停靠栏应用提案后草稿刷新：无本地修改时跟随
  useEffect(() => {
    if (!dirty && stage) setText(stage.strategy_text ?? '')
  }, [stage?.strategy_text])  // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: () => systemsApi.patchDraft(systemId, draft!.lockRevision, {
      ops: stage
        ? [{ op: 'update', stage_id: stage.stage_id, fields: { strategy_text: text } }]
        : [],
      summary: `编辑阶段「${stage?.name}」策略`,
    }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['draft', systemId] })
      qc.invalidateQueries({ queryKey: ['system', systemId] })
      qc.invalidateQueries({ queryKey: ['revisions', systemId] })
      setDirty(false)
      message.success(result.changed
        ? `已保存为修订 v${result.revisionNo}（草稿）`
        : '内容没有变化，草稿保持原修订')
    },
    onError,
  })

  const select = (id: string) => {
    if (id === stage?.stage_id) return
    if (dirty && !window.confirm('当前阶段有未保存修改，仍要切换阶段吗？')) return
    setSelectedId(id)
  }

  if (stages.length === 0) {
    return (
      <section className="workspace-content">
        <div className="stage-empty">
          <CodeOutlined />
          <strong>还没有阶段</strong>
          <p>先创建一个阶段，再开始编写策略。</p>
          <button className="primary-button" onClick={() => onTab?.('stages')}>
            <PlusOutlined />添加第一个阶段
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="workspace-content strategy-content">
      <div className="content-heading">
        <div>
          <div className="eyebrow">策略开发</div>
          <h2>把判断过程写成可执行策略</h2>
          <p className="content-lead">
            直接编辑策略指令；AI 可以带着当前阶段上下文生成可审核的修改提案（右上角 AI 工作台）。
          </p>
        </div>
        <div className="heading-actions">
          <span className="version-state">
            <span className="status-dot" />{dirty ? '有未保存修改' : '当前内容已保存'}
          </span>
          <button className="secondary-button" onClick={() => onTab?.('trials')}>
            <PlayCircleOutlined />试跑当前阶段
          </button>
          <button className="primary-button" disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}>
            <SaveOutlined />保存草稿
          </button>
        </div>
      </div>

      <div className="draft-version-banner">
        <div>
          <span>当前发布版</span>
          <strong>{latestReleaseVersion != null ? `v${latestReleaseVersion}` : '尚未发布'}</strong>
        </div>
        <ArrowRightOutlined />
        <div>
          <span>工作草稿</span>
          <strong>包含 {unpublishedChanges ?? 0} 项未发布修改</strong>
        </div>
        <button className="secondary-button" onClick={() => onTab?.('releases')}>检查并发布下一版</button>
      </div>

      <div className="studio-layout">
        <aside className="studio-stage-list">
          <div className="studio-list-head">
            <span>阶段指令</span>
            <small>{stages.length} 个阶段 · 同属系统草稿</small>
          </div>
          {stages.map((item, index) => (
            <button key={item.stage_id}
              className={`studio-stage-item ${item.stage_id === stage?.stage_id ? 'selected' : ''}`}
              onClick={() => select(item.stage_id)}>
              <span className="stage-number">{String(index + 1).padStart(2, '0')}</span>
              <span>
                <b>{item.name}</b>
                <small>{item.code} · {item.outputs.length} 输出 · {item.triggers.length ? `${item.triggers.length} 条触发` : '手动运行'}</small>
              </span>
              {item.stage_id === stage?.stage_id && <ArrowRightOutlined />}
            </button>
          ))}
          <button className="studio-add-stage" onClick={() => onTab?.('stages')}>
            <PlusOutlined />添加阶段
          </button>
        </aside>

        <div className="prompt-editor-panel">
          <div className="editor-toolbar">
            <div>
              <b>{stage?.name}</b>
              <span>策略指令 · {stage?.code}</span>
            </div>
            <span className="editor-runtime"><CloudServerOutlined />运行时动态取数</span>
          </div>
          <div className="editor-hint">
            <InfoCircleOutlined />
            <span>描述判断过程即可；AI 会按上下文动态调用平台工具。需要修改建议时，打开右上角的「AI 工作台」。</span>
          </div>
          <textarea className="main-prompt-editor" value={text}
            onChange={(e) => { setText(e.target.value); setDirty(true) }}
            placeholder={'例如：\n观察：先查询基础事实（行情、板块、持仓）。\n分支：满足阈值后扩大查询范围。\n证据：结论附带来源和时点。\n结束：条件不满足时输出无信号。'} />
          <div className="editor-footer">
            <div className="editor-chips">
              <span>运行上下文自动注入</span>
              <span>平台工具可用</span>
              <span>输出：{stage?.outputs.map((o) => o.name || o.output_key).join('、') || '未定义'}</span>
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <span>{text.length} 字</span>
              <button className="primary-button" style={{ height: 30 }}
                disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
                <SaveOutlined />{dirty ? '保存草稿' : '已保存'}
              </button>
            </span>
          </div>
          <div className="editor-example">
            <span className="example-label">策略结构</span>
            <p>
              <b>观察：</b>先查询基础事实。<br />
              <b>分支：</b>满足阈值后扩大查询。<br />
              <b>证据：</b>结论附带来源和时点。<br />
              <b>结束：</b>条件不满足时输出无信号。
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
