import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, message, Modal } from 'antd'
import { useState } from 'react'
import { systemsApi } from '../../api/endpoints'
import type { SystemSummary } from '../../api/types'

/**
 * 归档 / 恢复（PRD §9.1 / 前端 §4.2：高影响确认用 Modal）。
 * 文案对齐正本：归档不删除历史；恢复只重开定义入口。
 */
export function ArchiveSection({ system }: { system: SystemSummary }) {
  const qc = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const archived = system.archivedAt != null

  const act = useMutation({
    mutationFn: (next: boolean) => systemsApi.setArchived(system.id, next, system.lockRevision ?? 0),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['system', system.id] })
      qc.invalidateQueries({ queryKey: ['systems'] })
      message.success(s.archivedAt ? '系统已归档，历史全部保留' : '系统已恢复，可以继续编辑定义')
    },
    onError: (e: Error) => message.error(e.message),
  })

  if (archived) {
    return (
      <div className="p-card" style={{ padding: '16px 18px', maxWidth: 1180, borderColor: 'var(--p-orange)' }}>
        <div className="p-card-title" style={{ marginBottom: 8 }}>系统已归档</div>
        <div style={{ color: 'var(--p-muted)', fontSize: 13, marginBottom: 12 }}>
          归档于 {system.archivedAt ? new Date(system.archivedAt).toLocaleString('zh-CN') : '—'}。
          修订、发布与试跑已被拒绝；历史修订、发布版本与运行证据全部保留。
          恢复只重新开放定义入口，不会自动恢复任何已退役的运行计划。
        </div>
        <Button loading={act.isPending} onClick={() => act.mutate(false)}>恢复这套系统</Button>
      </div>
    )
  }

  return (
    <div className="p-card" style={{ padding: '16px 18px', maxWidth: 1180,
      border: '1px solid #f2cdbf', background: 'rgba(196,61,53,0.03)' }}>
      <div className="p-card-title" style={{ marginBottom: 8, color: 'var(--p-red)' }}>危险操作</div>
      <div style={{ color: 'var(--p-muted)', fontSize: 13, marginBottom: 12 }}>
        归档后系统从目录默认视图移出，不能再修改定义；所有历史与证据保持不变，随时可恢复。
      </div>
      <Button danger onClick={() => setConfirming(true)}>归档这套系统</Button>

      <Modal open={confirming} title="归档交易系统？" okText="确认归档" cancelText="取消"
        okButtonProps={{ danger: true }} confirmLoading={act.isPending}
        onOk={() => act.mutateAsync(true).then(() => setConfirming(false))}
        onCancel={() => setConfirming(false)}>
        <div style={{ fontSize: 13.5, lineHeight: 1.8 }}>
          <p style={{ margin: 0 }}>归档「{system.name}（{system.code}）」：</p>
          <p style={{ margin: 0, color: 'var(--p-muted)' }}>
            会删除——无。归档不删除任何修订、发布版本或运行证据。<br />
            会拒绝——新的修订、发布与试跑请求，直到恢复系统。<br />
            可以恢复——恢复只重新开放定义入口，不自动恢复已退役的运行计划。
          </p>
        </div>
      </Modal>
    </div>
  )
}
