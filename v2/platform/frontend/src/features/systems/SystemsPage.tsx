import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Drawer, Form, Input, message } from 'antd'
import { ArrowRightOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { systemsApi } from '../../api/endpoints'
import type { SystemSummary } from '../../api/types'
import { SYSTEM_ICONS, directoryStatus, systemIcon } from '../../shared/systemIcons'
import { StatusTag } from '../../shared/StatusTag'

type Filter = '全部' | '已发布' | '有修改' | '仅草稿' | '已归档'

export function SystemsPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [filter, setFilter] = useState<Filter>('全部')
  const [query, setQuery] = useState('')
  const [form] = Form.useForm<{ name: string; code: string; description?: string; icon_key?: string }>()

  // 拉全量（含已归档）供筛选计数；后端 status=all
  const systems = useQuery({
    queryKey: ['systems', 'all'],
    queryFn: () => systemsApi.list('all'),
  })

  const counts = useMemo(() => {
    const list = systems.data ?? []
    return {
      '全部': list.length,
      '已发布': list.filter(s => directoryStatus(s) === '已发布').length,
      '有修改': list.filter(s => directoryStatus(s) === '有修改').length,
      '仅草稿': list.filter(s => directoryStatus(s) === '仅草稿').length,
      '已归档': list.filter(s => directoryStatus(s) === '已归档').length,
    } as Record<Filter, number>
  }, [systems.data])

  const visible = useMemo(() => {
    const list = systems.data ?? []
    const q = query.trim()
    return list.filter(s => (filter === '全部' || directoryStatus(s) === filter)
      && (!q || s.name.includes(q) || s.code.includes(q.toUpperCase())
        || (s.description ?? '').includes(q)))
  }, [systems.data, filter, query])

  const create = useMutation({
    mutationFn: (v: { name: string; code: string; description?: string; icon_key?: string }) =>
      systemsApi.create(v),
    onSuccess: (system) => {
      qc.invalidateQueries({ queryKey: ['systems'] })
      setCreateOpen(false)
      form.resetFields()
      message.success('系统已创建，先创建第一个阶段')
      navigate(`/systems/${system.id}`)
    },
    onError: (e: Error) => message.error(e.message),
  })

  const code = Form.useWatch('code', form)
  const iconKey = Form.useWatch('icon_key', form)
  const codeCheck = useQuery({
    queryKey: ['code-available', code],
    queryFn: () => systemsApi.codeAvailable(code),
    enabled: /^[A-Z][A-Z0-9]{1,5}$/.test(code ?? ''),
  })

  return (
    <main className="page-shell">
      <div className="page-intro">
        <div>
          <div className="eyebrow">交易系统</div>
          <h1>你的交易系统目录</h1>
          <p>每套系统拥有独立的策略、运行、证据和版本履历。</p>
        </div>
        <button className="primary-button" onClick={() => setCreateOpen(true)}>
          <PlusOutlined />新建交易系统
        </button>
      </div>

      <div className="directory-toolbar">
        <label className="search-box">
          <SearchOutlined />
          <input value={query} onChange={e => setQuery(e.target.value)}
            placeholder="搜索交易系统" aria-label="搜索交易系统" />
        </label>
        <div className="filter-tabs">
          {(['全部', '已发布', '有修改', '仅草稿', '已归档'] as Filter[]).map(item => (
            <button key={item} className={filter === item ? 'selected' : ''}
              onClick={() => setFilter(item)}>
              {item}<span>{counts[item]}</span>
            </button>
          ))}
        </div>
      </div>

      <section className="panel directory-panel">
        <div className="directory-head">
          <span>交易系统</span><span>定义状态</span><span>版本</span><span>最近活动</span><span />
        </div>
        {visible.map(s => <SystemRow key={s.id} system={s} onOpen={() => navigate(`/systems/${s.id}`)} />)}
        {visible.length === 0 && (
          <div className="empty-state">
            {systems.data?.length === 0
              ? '还没有交易系统——点击右上角「新建交易系统」创建第一套'
              : '没有匹配的交易系统'}
          </div>
        )}
      </section>

      <Drawer title="新建交易系统" open={createOpen} onClose={() => setCreateOpen(false)} width={440}>
        <Form form={form} layout="vertical" onFinish={v => create.mutate(v)}
          initialValues={{ icon_key: 'trend' }}>
          <Form.Item name="name" label="系统名称" rules={[{ required: true }]}>
            <Input placeholder="例如：首板接力" />
          </Form.Item>
          <Form.Item name="code" label="英文短码（进入运行编号，首次运行后冻结）"
            rules={[
              { required: true },
              { pattern: /^[A-Z][A-Z0-9]{1,5}$/, message: '2–6 位，大写字母开头，可含数字',
                transform: (v: string) => v?.toUpperCase() },
            ]}
            normalize={(v: string) => v?.toUpperCase()}>
            <Input placeholder="MOMO" maxLength={6} />
          </Form.Item>
          {code && /^[A-Z][A-Z0-9]{1,5}$/.test(code) && (
            <div style={{ marginBottom: 16 }}>
              {codeCheck.data === false
                ? <span className="status-tag status-bad">短码已被占用</span>
                : codeCheck.data === true
                  ? <span className="status-tag status-good">短码可用</span>
                  : <span className="status-tag status-draft">检查中…</span>}
            </div>
          )}
          <Form.Item name="icon_key" label="方法类型图标">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {Object.entries(SYSTEM_ICONS).map(([key, { Icon, color }]) => (
                <button key={key} type="button" className="system-icon"
                  style={{ border: iconKey === key ? `2px solid ${color}` : '1px solid var(--p-line)',
                    background: iconKey === key ? `${color}12` : '#fff', cursor: 'pointer' }}
                  onClick={() => form.setFieldValue('icon_key', key)}>
                  <Icon />
                </button>
              ))}
            </div>
          </Form.Item>
          <Form.Item name="description" label="一句话描述">
            <Input.TextArea rows={3} placeholder="这套系统在什么市场里做什么判断" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={create.isPending}
            disabled={codeCheck.data === false}>
            创建
          </Button>
        </Form>
      </Drawer>
    </main>
  )
}

function SystemRow({ system: s, onOpen }: { system: SystemSummary; onOpen: () => void }) {
  const { Icon, color } = systemIcon(s.iconKey)
  return (
    <button className="system-row" onClick={onOpen}>
      <span className="system-icon" style={{ background: `${color}12`, color }}><Icon /></span>
      <span className="system-main">
        <strong>{s.name}</strong>
        <small>{s.description || `${s.stageCount} 个阶段 · ${s.code}`}</small>
      </span>
      <span><StatusTag status={directoryStatus(s)} /></span>
      <span className="system-version">
        <b>{s.latestReleaseVersion != null ? `v${s.latestReleaseVersion}` : '尚未发布'}</b>
        <small>{s.latestReleaseVersion != null ? '当前发布版' : '工作草稿'}</small>
      </span>
      <span className="system-validation">
        <b>{formatTime(s.lastActivityAt)}</b>
        <small>最近活动</small>
      </span>
      <span className="row-arrow"><ArrowRightOutlined /></span>
    </button>
  )
}

function formatTime(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('zh-CN',
    { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
