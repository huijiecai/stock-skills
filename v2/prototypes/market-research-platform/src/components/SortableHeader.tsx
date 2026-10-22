import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

export type SortDirection = 'asc' | 'desc'

type SortableHeaderProps = {
  label: string
  active: boolean
  direction: SortDirection
  onClick: () => void
}

export default function SortableHeader({ label, active, direction, onClick }: SortableHeaderProps) {
  const Icon = active ? direction === 'asc' ? ArrowUp : ArrowDown : ArrowUpDown
  return <button className={active ? 'sort-header-button is-active' : 'sort-header-button'} onClick={onClick}>{label}<Icon size={12} /></button>
}
