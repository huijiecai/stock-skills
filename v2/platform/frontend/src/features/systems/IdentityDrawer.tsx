import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Drawer, Form, Input, message } from 'antd'
import { useEffect } from 'react'
import { systemsApi } from '../../api/endpoints'
import type { Draft, SystemSummary } from '../../api/types'
import { SYSTEM_ICONS } from '../../shared/systemIcons'

/**
 * 系统身份编辑（前端设计 §4.2：单一对象小范围编辑用 Drawer）。
 * 名称/短码/简介/图标全部经工作草稿修订（后端 §14.1：根 PATCH 只管归档）。
 * 短码规则：首跑前可改（防撞校验排除自身），首跑后冻结（M2 落地冻结写入）。
 */
export function IdentityDrawer({ open, onClose, system, draft, onError }: {
  open: boolean
  onClose: () => void
  system: SystemSummary
  draft: Draft | undefined
  onError: (e: Error) => void
}) {
  const qc = useQueryClient()
  const [form] = Form.useForm<{ name: string; code: string; description?: string; icon_key?: string }>()

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        name: system.name, code: system.code,
        description: system.description, icon_key: system.iconKey,
      })
    }
  }, [open, system, form])

  const code = Form.useWatch('code', form)
  const iconKey = Form.useWatch('icon_key', form)
  const codeChanged = (code ?? '').toUpperCase() !== system.code
  const codeCheck = useQuery({
    queryKey: ['code-available', code, system.id],
    queryFn: () => systemsApi.codeAvailable(code!, system.id),
    enabled: codeChanged && /^[A-Z][A-Z0-9]{1,5}$/.test(code ?? ''),
  })

  const save = useMutation({
    mutationFn: (v: { name: string; code: string; description?: string; icon_key?: string }) =>
      systemsApi.patchDraft(system.id, draft?.lockRevision ?? 0, {
        system: {
          name: v.name, code: v.code,
          description: v.description ?? '', icon_key: v.icon_key ?? 'folder',
        },
        summary: '编辑系统信息',
      }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['system', system.id] })
      qc.invalidateQueries({ queryKey: ['draft', system.id] })
      qc.invalidateQueries({ queryKey: ['systems'] })
      onClose()
      message.success(result.changed ? '系统信息已保存，产生新修订' : '内容没有变化')
    },
    onError,
  })

  return (
    <Drawer title="编辑系统信息" open={open} onClose={onClose} width={440}
      destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={v => save.mutate(v)}>
        <Form.Item name="name" label="系统名称" rules={[{ required: true, message: '请输入名称' }]}>
          <Input placeholder="例如：首板接力" />
        </Form.Item>
        <Form.Item name="code" label="英文短码（进入运行编号，首次运行后冻结）"
          rules={[
            { required: true, message: '请输入短码' },
            { pattern: /^[A-Z][A-Z0-9]{1,5}$/, message: '2–6 位，大写字母开头，可含数字',
              transform: (v: string) => v?.toUpperCase() },
          ]}
          normalize={(v: string) => v?.toUpperCase()}
          extra={codeChanged ? undefined : '当前短码未变化，保持原值'}>
          <Input placeholder="MOMO" maxLength={6} />
        </Form.Item>
        {codeChanged && /^[A-Z][A-Z0-9]{1,5}$/.test(code ?? '') && (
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
              <button key={key} type="button" className="system-icon" aria-label={`图标 ${key}`}
                aria-pressed={iconKey === key}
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
        <Button type="primary" htmlType="submit" block loading={save.isPending}
          disabled={codeChanged && codeCheck.data !== true}>
          保存（写入工作草稿）
        </Button>
      </Form>
    </Drawer>
  )
}
