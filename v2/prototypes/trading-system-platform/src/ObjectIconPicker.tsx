import {
  AimOutlined,
  AlertOutlined,
  ApartmentOutlined,
  AppstoreOutlined,
  FileTextOutlined,
  LineChartOutlined,
  RadarChartOutlined,
  SafetyCertificateOutlined,
  StockOutlined,
  SwapOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'

export type ObjectIcon = typeof LineChartOutlined
export type ObjectIconKind = 'system' | 'stage'

export const systemIcons = {
  trend: LineChartOutlined,
  rotation: ApartmentOutlined,
  arbitrage: SwapOutlined,
  event: AlertOutlined,
  portfolio: AppstoreOutlined,
  general: RadarChartOutlined,
} as const

export const stageIcons = {
  scan: RadarChartOutlined,
  signal: ThunderboltOutlined,
  review: FileTextOutlined,
  risk: SafetyCertificateOutlined,
  market: StockOutlined,
  decision: AimOutlined,
} as const

const iconOptions: Record<ObjectIconKind, Array<{ id: string; label: string; icon: ObjectIcon }>> = {
  system: [
    { id: 'trend', label: '趋势', icon: systemIcons.trend },
    { id: 'rotation', label: '轮动', icon: systemIcons.rotation },
    { id: 'arbitrage', label: '套利', icon: systemIcons.arbitrage },
    { id: 'event', label: '事件', icon: systemIcons.event },
    { id: 'portfolio', label: '组合', icon: systemIcons.portfolio },
    { id: 'general', label: '通用', icon: systemIcons.general },
  ],
  stage: [
    { id: 'scan', label: '扫描', icon: stageIcons.scan },
    { id: 'signal', label: '信号', icon: stageIcons.signal },
    { id: 'review', label: '复核', icon: stageIcons.review },
    { id: 'risk', label: '风控', icon: stageIcons.risk },
    { id: 'market', label: '行情', icon: stageIcons.market },
    { id: 'decision', label: '判断', icon: stageIcons.decision },
  ],
}

export function ObjectIconPicker({ kind, label, value, onChange, compact = false }: { kind?: ObjectIconKind; label: string; value: ObjectIcon; onChange: (icon: ObjectIcon) => void; compact?: boolean }) {
  const resolvedKind = kind ?? (label.startsWith('系统') ? 'system' : 'stage')
  return <fieldset className={`object-icon-field ${compact ? 'compact' : ''}`}>
    <legend>{label}</legend>
    <div className="object-icon-picker" role="group" aria-label={label}>
      {iconOptions[resolvedKind].map(option => {
        const Icon = option.icon
        const selected = value === option.icon
        return <button type="button" key={option.id} className={selected ? 'selected' : ''} aria-label={`${label}：${option.label}`} aria-pressed={selected} title={option.label} onClick={() => onChange(option.icon)}><Icon />{!compact && <span>{option.label}</span>}</button>
      })}
    </div>
  </fieldset>
}
