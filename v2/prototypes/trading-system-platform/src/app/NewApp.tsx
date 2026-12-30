import { useState } from 'react'
import {
  AppstoreOutlined, CheckCircleFilled, CloseOutlined, DownOutlined, FileTextOutlined,
  FolderOpenOutlined, HistoryOutlined, PlusOutlined, QuestionCircleOutlined, RobotOutlined,
  SendOutlined, SettingOutlined, SwapOutlined,
} from '@ant-design/icons'
import './flowstate.css'

type Task = { id: string; title: string; io: string; note?: string }

const PRE_TASKS: Task[] = [
  { id: 'prep', title: '整理盘前信息', io: '昨日表现、当日资讯 → 盘前材料' },
  { id: 'brief', title: '形成预案与观察池', io: '盘前材料、交易方法 → 今日预案' },
]

const MID_LEFT: Task[] = [
  { id: 'quote', title: '获取行情与持仓', io: '股票池、当前时点 → 行情与账户快照', note: '工具读取 · 不生成虚构数据' },
  { id: 'index', title: '分析指数强弱', io: '市场快照 → 指数结论' },
  { id: 'leaders', title: '分析领涨个股', io: '市场快照 → 领涨结论' },
]

const MID_RIGHT: Task[] = [
  { id: 'resonance', title: '识别市场与板块共振', io: '三项结论、预案 → 候选计划包' },
  { id: 'risk', title: '交易条件与风控检查', io: '候选计划、持仓 → 通过 / 拒绝原因' },
  { id: 'plan', title: '整理计划并提醒', io: '通过核验的计划 → 记录、通知' },
]

const POST_TASKS: Task[] = [
  { id: 'review', title: '汇总判断与交易', io: '当日运行记录 → 复盘材料' },
  { id: 'improve', title: '提出改进建议', io: '预案与实际表现 → 待确认建议' },
]

function TaskCard({ task, selected, onClick }: { task: Task; selected?: boolean; onClick: () => void }) {
  return (
    <button className={`fs-task ${selected ? 'selected' : ''}`} onClick={onClick}>
      <div className="fs-task-head"><b>{task.title}</b>{selected && <span>编辑中</span>}</div>
      <p>{task.io}</p>
      {task.note && <small>{task.note}</small>}
      <i className="fs-task-dot left" /><i className="fs-task-dot right" />
    </button>
  )
}

export function NewApp() {
  const [selected, setSelected] = useState('sector')
  const [configOpen, setConfigOpen] = useState(false)
  const [testOpen, setTestOpen] = useState(false)
  const [backtestOpen, setBacktestOpen] = useState(false)
  const [deployOpen, setDeployOpen] = useState(false)
  const [recordsOpen, setRecordsOpen] = useState(false)
  const [applied, setApplied] = useState(false)
  const [toast, setToast] = useState('')

  function notify(text: string) {
    setToast(text)
    window.setTimeout(() => setToast(''), 2200)
  }

  return (
    <div className="fs-root">
      <header className="fs-top">
        <div className="fs-brand"><b>序策</b><span>FLOWSTATE</span></div>
        <div className="fs-crumb">工作空间 <span>/</span> 我的交易系统</div>
        <nav><button>系统库</button><button>运行中心</button><button>个人工作空间</button><button><SettingOutlined /> 设置</button></nav>
      </header>

      <section className="fs-system-head">
        <div>
          <div className="fs-title-line"><h1>超短交易 · 市场共振</h1><span className="fs-version fs-draft-pill">当前草稿</span></div>
          <p>从市场环境出发，等待板块与个股的共同确认</p>
        </div>
        <div className="fs-head-actions">
          <span className="fs-saved">已保存 14:32</span>
          <button className="fs-ghost" onClick={() => notify('系统设置')}>系统设置</button>
          <button className="fs-ghost" onClick={() => setRecordsOpen(true)}>测试记录</button>
          <button className="fs-ghost" onClick={() => setDeployOpen(true)}>部署管理</button>
          <button className="fs-primary" onClick={() => setBacktestOpen(true)}>运行回测</button>
          <button className="fs-ghost" onClick={() => notify('已创建发布草稿')}>发布版本</button>
        </div>
      </section>

      <div className="fs-layout">
        <aside className="fs-rail">
          <button className="add"><PlusOutlined /></button>
          <button><AppstoreOutlined /><span>添加</span></button>
          <button><FileTextOutlined /><span>模板</span></button>
          <button><FolderOpenOutlined /><span>资源</span></button>
          <button><HistoryOutlined /><span>版本</span></button>
          <button className="rail-help"><QuestionCircleOutlined /></button>
        </aside>

        <main className="fs-canvas">
          <div className="fs-canvas-head"><h2>系统编排</h2><span>一张画布 · 3 个任务组 · 11 项工作</span><div className="fs-canvas-actions"><button className="fs-primary"><PlusOutlined /> 添加工作</button><button className="fs-ghost"><PlusOutlined /> 创建任务组</button><button className="fs-ghost"><SwapOutlined /> 适应画布</button><span>100%</span></div></div>

          <section className="fs-group">
            <header><div><b>盘前准备</b><span>2 项工作</span></div><span className="fs-pill">交易日 09:00 · 运行一次</span></header>
            <div className="fs-group-body pre">
              {PRE_TASKS.map((task, index) => (
                <div className="fs-task-wrap" key={task.id}>
                  <TaskCard task={task} selected={selected === task.id} onClick={() => setSelected(task.id)} />
                  {index === 0 && <span className="fs-arrow">→</span>}
                </div>
              ))}
              <div className="fs-outputs"><span>输出资源</span><b>今日预案</b><b>重点股票池</b><small>当日版本供需工作引用</small></div>
            </div>
          </section>

          <section className="fs-group mid">
            <header><div><b>盘中观察</b><span>7 项工作</span></div><span className="fs-pill">交易日 · 每 60 秒一轮</span><small>09:30–11:30 / 13:00–15:00</small><button className="fs-run-setting">运行设置</button></header>
            <div className="fs-group-caption">循环范围 = 框内全部工作；每轮重新读数，上轮未完成不叠加启动。</div>
            <div className="fs-mid-grid">
              <div className="fs-column">
                {MID_LEFT.map(task => <TaskCard key={task.id} task={task} selected={selected === task.id} onClick={() => setSelected(task.id)} />)}
              </div>
              <div className="fs-column center">
                <div className="fs-selected-task">
                  <div className="fs-task-head"><b>分析板块强度</b><span>编辑中</span></div>
                  <p>市场快照 → 板块分析结果</p>
                  <div className="fs-config">
                    <div className="fs-config-title">任务提示词 <span>收起配置</span></div>
                    <p>结合 @市场快照 与 @今日盘前预案，按 @我的交易方法，比较板块的相对强度、活跃度及上涨覆盖面。需要历史对比时用 @板块日线查询、@个股日线查询，可用 @指标计算；只读取本轮时点之前的数据。按板块输出 Markdown：名称、强度、依据、来源、时间。缺失或冲突时说明「无法判断」及原因，不补造事实。</p>
                    <div className="fs-ref-line"><span>输入</span>@引用结果、资源或工具 <b>已引用 3 项资源 · 3 项工具</b></div>
                    <div className="fs-output-line"><span>输出</span><b>板块分析结果</b><small>文本 · 自动保存</small></div>
                    <div className="fs-test-line"><span>节点测试</span><small>离线样例 · 非真实运行</small><b>示例板块 A：走强</b><button onClick={() => setTestOpen(true)}>查看结果</button><button onClick={() => setTestOpen(true)}>重新测试</button></div>
                  </div>
                </div>
              </div>
              <div className="fs-column">
                {MID_RIGHT.map(task => <TaskCard key={task.id} task={task} selected={selected === task.id} onClick={() => setSelected(task.id)} />)}
              </div>
            </div>
            <div className="fs-group-note">每轮结果写入当日运行记录；跨轮保留持仓、去重状态与交易次数。收盘、手动暂停或日亏损达限时停止；框内连线决定依赖顺序。</div>
          </section>

          <section className="fs-group">
            <header><div><b>盘后复盘</b><span>2 项工作</span></div><span className="fs-pill">交易日 15:10 · 运行一次</span></header>
            <div className="fs-group-body post">
              {POST_TASKS.map((task, index) => (
                <div className="fs-task-wrap" key={task.id}>
                  <TaskCard task={task} selected={selected === task.id} onClick={() => setSelected(task.id)} />
                  {index === 0 && <span className="fs-arrow">→</span>}
                </div>
              ))}
              <p className="fs-post-note">生成复盘与改进建议，不自动改动运行中的系统。</p>
            </div>
          </section>

          <div className="fs-result-bar"><b>回测结果</b><span>示例</span><span>2025.01.02–03.31</span><em>收益 +12.64%</em><em>回撤 -4.28%</em><em>胜率 56.8%</em><em>盈亏比 1.72</em><span>44 笔交易 · 含手续费与滑点</span><button>展开验证结果 ↑</button></div>
        </main>

        <aside className="fs-assistant">
          <header><div><RobotOutlined /><b>AI 助手</b></div><div className="fs-ai-actions"><button>◷</button><button>↺</button><button>▣</button></div></header>
          <div className="fs-ai-scope"><span>优化盘中交易规则</span><small>当前会话</small></div>
          <div className="fs-ai-body">
            <span className="fs-ai-time">今天 14:28</span>
            <div className="fs-bubble user">{recordsOpen ? '按上次相同的条件，测试修改后的系统，并让我查看每天的执行过程。' : '我不想盘中反复追涨。只有指数和板块一起走强才考虑，而且同一只股票不要重复提醒。'}</div>
            <div className="fs-ai-copy">{recordsOpen ? <>选择记录后，先核对测试条件，再看差异：<br />1. R-002 与 R-001 可作同条件版本对比<br />2. 日期只重叠的记录，标记为区间对照</> : <>我建议保留现有流程，补上两道约束：<br />1. 共振确认：指数与板块同时转强<br />2. 信号去重：同一标的 30 分钟内不重复</>}</div>
            {recordsOpen ? <div className="fs-record-separation"><span>记录与草稿分离</span><p>每次测试绑定固定的整体系统快照<br />修改草稿不会覆盖旧记录<br />测试过程不关联真实账号</p></div> : <div className={`fs-pending ${applied ? 'applied' : ''}`}>
              <div className="fs-pending-head"><b>{applied ? '已应用到草稿' : '待确认的修改'}</b><span>{applied ? '已应用' : '2 处'}</span></div>
              <p>修改 识别市场与板块共振</p><p>新增 30 分钟信号去重条件</p>
              <small>只更新草稿，不影响运行中的版本</small>
              <div className="fs-pending-actions"><button onClick={() => setConfigOpen(true)}>查看修改</button><button className="fs-primary" onClick={() => { setApplied(true); notify('已应用到草稿') }}>确认并应用</button></div>
            </div>}
            <div className="fs-ai-context"><span>当前上下文</span><b>盘中观察</b><small>分析板块强度 · 2025-03-31 10:30</small></div>
          </div>
          <div className="fs-ai-composer"><div className="fs-composer-tag">▣ {recordsOpen ? '测试记录' : '盘中观察'} <span>×</span></div><textarea placeholder="输入消息，@引用，/调用技能…" /><div className="fs-composer-foot"><span>+</span><span>◎</span><button><SendOutlined /></button></div></div>
        </aside>
      </div>

      <footer className="fs-footer"><span>● 所有修改已保存</span><span>全局约束：仅做多 · 总仓位 ≤ 50% · 单日亏损上限 2%</span><span>原型预览 · 数据与收益均为示例，未连接交易账户</span></footer>

      {configOpen && <TaskConfig onClose={() => setConfigOpen(false)} onTest={() => setTestOpen(true)} />}
      {testOpen && <TaskTest onClose={() => setTestOpen(false)} />}
      {backtestOpen && <Backtest onClose={() => setBacktestOpen(false)} onStart={() => { setBacktestOpen(false); setRecordsOpen(true) }} />}
      {deployOpen && <Deploy onClose={() => setDeployOpen(false)} onSave={() => { setDeployOpen(false); notify('部署已保存，待启动') }} />}
      {recordsOpen && <Records onClose={() => setRecordsOpen(false)} />}
      {toast && <div className="fs-toast"><CheckCircleFilled /> {toast}</div>}
    </div>
  )
}

function TaskConfig({ onClose, onTest }: { onClose: () => void; onTest: () => void }) {
  return (
    <div className="fs-overlay" onMouseDown={onClose}>
      <aside className="fs-config-drawer" onMouseDown={event => event.stopPropagation()}>
        <header><div><span>AI 分析任务</span><h2>识别市场与板块共振</h2><p>把你的判断方法变成一份可验证的任务契约</p></div><button onClick={onClose}><CloseOutlined /></button></header>
        <div className="fs-tabs"><button className="on">任务指令</button><button>输入与输出</button><button>测试记录</button></div>
        <div className="fs-config-body">
          <span className="fs-label">输入上下文</span>
          <div className="fs-context-chips"><span>市场快照</span><span>盘前交易预案</span><span>持仓与今日交易</span></div>
          <p className="fs-source-note">来自「读取市场上下文」 · 数据超过 60 秒时暂停判断</p>
          <span className="fs-label">任务提示词 <button className="fs-ai-improve">让 AI 完善</button></span>
          <div className="fs-prompt">你是一名遵循盘前预案的交易观察员。<br />1. 先判断指数方向、市场宽度与风险偏好。<br />2. 对照预案，检查重点板块是否与指数共同转强。<br />3. 检查领涨个股的持续性，不因单票拉升追涨。<br />4. 条件不足时输出「继续观察」，并说明缺少的确认。<br /><br />只输出信号与依据，不越权风控，不直接下单。</div>
          <span className="fs-label">输出约定</span>
          <div className="fs-output-table"><div><b>信号</b><span>继续观察 / 候选机会</span><em>枚举</em></div><div><b>判断依据</b><span>引用数据与盘前预案</span><em>文本 + 来源</em></div><div><b>数据时间</b><span>本次判断使用的快照时间</span><em>时间戳</em></div></div>
          <div className="fs-warning">异常处理：数据不足或分析失败 → 继续观察，不触发交易。</div>
          <button className="fs-test-button" onClick={onTest}>使用快照测试</button>
        </div>
        <footer><span>修改仅作用于草稿</span><button className="fs-ghost" onClick={onClose}>取消</button><button className="fs-primary" onClick={onClose}>保存配置</button></footer>
      </aside>
    </div>
  )
}

function TaskTest({ onClose }: { onClose: () => void }) {
  return (
    <div className="fs-overlay" onMouseDown={onClose}>
      <div className="fs-modal large" onMouseDown={event => event.stopPropagation()}>
        <header><div><span>单节点测试</span><h2>分析板块强度 <small>定义 v0.3</small></h2></div><div><button className="fs-ghost" onClick={onClose}>返回定义</button><button className="fs-primary" onClick={onClose}>重新测试</button></div></header>
        <div className="fs-tabs"><button>任务定义</button><button className="on">测试结果</button></div>
        <div className="fs-test-note">展示样例结果 · 使用离线样例，不调用真实工具或账户；以下不是实际运行结果。</div>
        <div className="fs-test-grid">
          <section><span className="fs-label">引用数据快照</span><div className="fs-snapshot"><b>离线样本：正常数据</b><p>市场快照 · 示例 A</p><small>时点 2025-03-31 10:32:00 +08:00</small><small>范围 2 个板块快照，12 只成分股</small><div><span>@引用加载的资源</span><b>交易方法 v2</b><b>今日预案</b></div><em>仅使用该时点可获得的数据。</em></div><span className="fs-label">执行过程 · 离线示例</span><div className="fs-steps"><p><b>1</b> 板块日线查询 <span>读取该板块的近期数据</span></p><p><b>2</b> 个股日线查询 <span>读取成分股数据，保留来源与时间</span></p><p><b>3</b> 指标计算与 AI 归纳 <span>比较强度与覆盖面，生成结论</span></p></div></section>
          <section><div className="fs-output-preview"><div className="fs-output-preview-head"><span>可引用的文本结果</span><button>@ 引用此结果</button></div><h3>板块强度观察</h3><small>数据时点：2025-03-31 10:32:00 +08:00</small><p><b>示例板块 A</b>：走强，活跃度与上涨覆盖面同步抬升，继续观察持续性。</p><p><b>示例板块 B</b>：分化，领涨集中、其他成分股跟随不足，暂不确认共振。</p><small>与本轮输入关联 · 自动保存（样例）</small></div></section>
        </div>
        <footer><span>结果均已脱敏 · 与实盘无关</span><button className="fs-ghost" onClick={onClose}>关闭</button></footer>
      </div>
    </div>
  )
}

function Backtest({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  return (
    <div className="fs-overlay" onMouseDown={onClose}>
      <div className="fs-modal large" onMouseDown={event => event.stopPropagation()}>
        <header><div><h2>新建回测</h2><p>直接测试当前草稿，开始时自动固定整套系统配置。</p></div><button onClick={onClose}><CloseOutlined /></button></header>
        <div className="fs-tabs"><button className="on">整套系统</button><button>任务组</button><button>单节点</button></div>
        <div className="fs-form-grid">
          <label><span>条件来源</span><div className="fs-input">复用 R-001 的条件（示例） <DownOutlined /></div></label>
          <div className="fs-date"><label><span>开始日期</span><input defaultValue="2025-01-02" /></label><label><span>结束日期</span><input defaultValue="2025-03-31" /></label></div>
          <label><span>执行方式</span><div className="fs-input">按任务组调度 · 历史时钟 <DownOutlined /></div></label>
          <label><span>数据与执行设置</span><div className="fs-input">历史数据集 DS-2025Q1-v1 · 预烧规则沿用基准 <DownOutlined /></div></label>
          <label><span>交易处理</span><div className="fs-subblock">仅分析、计划与提醒<br /><small>未引用 @提交委托；不模拟买卖、不计算交易收益。</small></div></label>
          <div className="fs-side-summary"><span>本次测试</span><b>当前草稿 · 尚未发布</b><p>开始时生成整套系统快照。</p><b>对比基准</b><p>R-001 · 系统快照 S-001</p><div>同样的日期、数据与执行设置</div></div>
        </div>
        <footer><span className="fs-muted">每次测试保存独立记录；继续编辑不影响本次回测。</span><button className="fs-ghost" onClick={onClose}>取消</button><button className="fs-primary" onClick={onStart}>开始回测</button></footer>
      </div>
    </div>
  )
}

function Deploy({ onClose, onSave }: { onClose: () => void; onSave: () => void }) {
  return (
    <div className="fs-overlay" onMouseDown={onClose}>
      <div className="fs-modal" onMouseDown={event => event.stopPropagation()}>
        <header><div><h2>新建部署</h2><p>选择正式版本、账号与权限；保存为待启动，不会立即调度。</p></div><button onClick={onClose}><CloseOutlined /></button></header>
        <div className="fs-deploy-grid">
          <section>
            <label><span>系统版本</span><div className="fs-input">v0.3 · 已发布（示例） <DownOutlined /></div></label>
            <label><span>部署名称</span><input defaultValue="盘中观察 · 账户 A" /></label>
            <label><span>部署绑定账户</span><div className="fs-input">账户 A · 示例证券账号 <DownOutlined /></div><small>@当前持仓、@可用资金跟随部署绑定，不在提示词里写死账号。</small></label>
            <span className="fs-label">能力授权</span>
            <div className="fs-capabilities"><label><input type="checkbox" defaultChecked /> 查询市场数据 <small>允许节点查询行情与历史数据</small></label><label><input type="checkbox" defaultChecked /> 读取资金与持仓 <small>仅访问本次绑定的账户 A</small></label><label><input type="checkbox" disabled /> 提交委托 / 撤单 <small>系统未引用能力，当前不可启用</small></label></div>
          </section>
          <aside className="fs-deploy-side"><span className="fs-label">部署确认</span><b>保存后状态：待启动</b><p>部署固定引用所选版本；发布新版本不会自动更新本部署。</p><b>系统交易能力</b><p>可提交委托节点：0 个</p><b>保存不会启动系统</b><p>保存仅记录版本、账号与权限关联；需在部署详情中单独启动。</p></aside>
        </div>
        <footer><span className="fs-muted">保存部署不会启动调度，也不会提交任何交易委托。</span><button className="fs-ghost" onClick={onClose}>取消</button><button className="fs-primary" onClick={onSave}>保存部署</button></footer>
      </div>
    </div>
  )
}

function Records({ onClose }: { onClose: () => void }) {
  const rows = [
    { id: 'R-002', time: '04-01 14:32', scope: '整套系统', detail: '3 个任务组 · 11 个节点', range: '2025-01-02—03-31', condition: '与 R-001 同条件', snapshot: 'S-002', snapshotNote: '本次修订', status: '已完成', checked: true },
    { id: 'R-001', time: '04-01 11:08', scope: '整套系统', detail: '3 个任务组 · 11 个节点', range: '2025-01-02—03-31', condition: '同条件基准', snapshot: 'S-001', snapshotNote: '基准版本', status: '已完成', checked: true },
    { id: 'N-014', time: '03-31 16:25', scope: '单节点', detail: '分析板块强度', range: '2025-03-31 10:30', condition: '复用该轮上游输入', snapshot: 'S-002', snapshotNote: '固定草稿', status: '已完成', checked: false },
    { id: 'G-006', time: '03-31 15:40', scope: '任务组', detail: '盘中观察', range: '2025-03-31', condition: '输入数据缺失', snapshot: 'S-001', snapshotNote: '固定草稿', status: '失败', checked: false },
    { id: 'R-000', time: '03-01 18:20', scope: '整套系统', detail: '3 个任务组 · 11 个节点', range: '2024-12-02—2025-02-28', condition: '与本次仅作区间对照', snapshot: 'S-000', snapshotNote: '早期版本', status: '已完成', checked: false },
  ]
  return (
    <div className="fs-overlay fs-records-overlay" onMouseDown={onClose}>
      <div className="fs-modal fs-records" onMouseDown={event => event.stopPropagation()}>
        <header className="fs-records-head">
          <div><h2>测试记录</h2><p>选择记录查看执行过程；列表与详情在同一弹窗切换，不离开画布。</p></div>
          <div className="fs-records-actions">
            <button className="fs-ghost">对比已选 (2)</button>
            <button className="fs-primary">新建回测</button>
            <button className="fs-close-text" onClick={onClose}>关闭</button>
          </div>
        </header>
        <div className="fs-record-filters">
          <div className="fs-input">搜索记录编号、节点或任务组</div>
          <div className="fs-input">全部测试范围 <DownOutlined /></div>
          <div className="fs-input">全部状态 <DownOutlined /></div>
        </div>
        <div className="fs-selected-hint">已选 2 条 · 日期、数据与执行设置一致，可作版本对比 <button>清除选择</button></div>
        <div className="fs-record-table">
          <div className="fs-record-head"><span /><span>记录</span><span>测试范围</span><span>历史区间 / 时点</span><span>系统快照</span><span>状态</span><span>操作</span></div>
          {rows.map(row => (
            <div className={`fs-record-row ${row.checked ? 'checked' : ''}`} key={row.id}>
              <input type="checkbox" defaultChecked={row.checked} aria-label={`选择 ${row.id}`} />
              <span><b>{row.id}</b><small>{row.time}</small></span>
              <span><b>{row.scope}</b><small className={row.checked ? 'green' : ''}>{row.detail}</small></span>
              <span><b>{row.range}</b><small className={row.checked ? 'green' : ''}>{row.condition}</small></span>
              <span><b>{row.snapshot}</b><small>{row.snapshotNote}</small></span>
              <span><em className={row.status === '失败' ? 'failed' : ''}>{row.status}</em></span>
              <button>查看详情 <span>›</span></button>
            </div>
          ))}
        </div>
        <div className="fs-record-note"><b>对比前提</b><p>同条件对比需日期、初始状态、数据及执行设置一致；系统版本差异单独展示。<br />条件不同的记录仅作区间对照，时间重叠不代表同条件。当前列表均为示例记录。</p></div>
        <footer><span className="fs-muted">共 5 条示例记录</span><span className="fs-close-hint">关闭后回到原画布位置，保留选中节点与编辑状态。</span><button className="fs-ghost" onClick={onClose}>关闭</button></footer>
      </div>
    </div>
  )
}
