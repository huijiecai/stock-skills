/** 状态标签：与原型 status-tag 体系一致（good/waiting/paused/draft/bad）。 */
const TONE: Record<string, string> = {
  '已发布': 'good', '成功': 'good', '已应用': 'good',
  '有修改': 'waiting', '等待': 'waiting', '待确认': 'waiting',
  '已归档': 'paused', '已暂停': 'paused',
  '仅草稿': 'draft',
}

export function StatusTag({ status }: { status: string }) {
  const tone = TONE[status] ?? (status.includes('占用') ? 'bad' : 'draft')
  return <span className={`status-tag status-${tone}`}><span className="status-dot" />{status}</span>
}
