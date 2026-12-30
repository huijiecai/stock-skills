export interface AiTraceStep {
  stage: string
  label: string
  status: 'running' | 'done' | 'error'
}

/** 展示真实的后端处理阶段，不伪装模型隐藏思维链。 */
export function AiTrace({ steps, active }: { steps: AiTraceStep[]; active: boolean }) {
  if (steps.length === 0) return null
  return (
    <div className={`ai-trace ${active ? 'active' : ''}`} aria-label="AI 处理过程">
      <div className="ai-trace-title">
        <span>{active ? '处理中' : '处理过程'}</span>
        {active && <span className="ai-trace-pulse" />}
      </div>
      {steps.map(step => (
        <div className={`ai-trace-step ${step.status}`} key={step.stage}>
          <span className="ai-trace-dot" />
          <span>{step.label}</span>
        </div>
      ))}
    </div>
  )
}
