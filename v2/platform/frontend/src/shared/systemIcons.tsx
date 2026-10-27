/** 系统身份图标：icon_key → (antd 图标, 主色)。主色来自原型系统配色习惯。 */
import {
  AppstoreOutlined, AuditOutlined, BellOutlined, BulbOutlined, DashboardOutlined,
  FolderOpenOutlined, FundOutlined, LineChartOutlined, GoldOutlined,
  SyncOutlined, ThunderboltOutlined,
} from '@ant-design/icons'

export const SYSTEM_ICONS: Record<string, { Icon: typeof LineChartOutlined; color: string }> = {
  folder: { Icon: FolderOpenOutlined, color: '#697586' },
  trend: { Icon: LineChartOutlined, color: '#2457d6' },
  rotate: { Icon: SyncOutlined, color: '#0f9f9b' },
  event: { Icon: ThunderboltOutlined, color: '#b96905' },
  arbitrage: { Icon: GoldOutlined, color: '#12805c' },
  combo: { Icon: AppstoreOutlined, color: '#7c5cd6' },
}

/** 阶段职能图标（与系统方法图标是两套独立候选，PRD §25「对象图标」）。 */
export const STAGE_ICONS: Record<string, { Icon: typeof LineChartOutlined; color: string; zh: string }> = {
  stage: { Icon: FundOutlined, color: '#697586', zh: '通用' },
  scan: { Icon: DashboardOutlined, color: '#2457d6', zh: '扫描' },
  signal: { Icon: BellOutlined, color: '#b96905', zh: '信号' },
  review: { Icon: AuditOutlined, color: '#0f9f9b', zh: '复核' },
  risk: { Icon: ThunderboltOutlined, color: '#c43d35', zh: '风控' },
  judge: { Icon: BulbOutlined, color: '#7c5cd6', zh: '判断' },
}

export function stageIcon(iconKey: string) {
  return STAGE_ICONS[iconKey] ?? STAGE_ICONS.stage
}

export function systemIcon(iconKey: string) {
  return SYSTEM_ICONS[iconKey] ?? SYSTEM_ICONS.folder
}

/** 目录定义状态（PRD §25：仅草稿/已发布/有修改，由真实状态派生） */
export function directoryStatus(s: {
  latestReleaseVersion: number | null; unpublishedChanges: number; archivedAt?: string | null
}): string {
  if (s.archivedAt) return '已归档'
  if (s.unpublishedChanges > 0) return '有修改'
  return s.latestReleaseVersion != null ? '已发布' : '仅草稿'
}
