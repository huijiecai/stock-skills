import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PrototypeApp } from './PrototypeApp'

function enterTrendSystem() {
  const nav = screen.getByRole('navigation', { name: '产品主导航' })
  fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
  fireEvent.click(screen.getByRole('button', { name: /趋势跟随系统捕捉中期趋势/ }))
}

function enterAccounts() {
  const nav = screen.getByRole('navigation', { name: '产品主导航' })
  fireEvent.click(within(nav).getByRole('button', { name: /账户/ }))
}

function enterRotationSystem() {
  const nav = screen.getByRole('navigation', { name: '产品主导航' })
  fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
  fireEvent.click(screen.getByRole('button', { name: /行业轮动系统基于相对强弱/ }))
}

function enterMarketResearch() {
  const nav = screen.getByRole('navigation', { name: '产品主导航' })
  fireEvent.click(within(nav).getByRole('button', { name: /行情研究/ }))
}


function typeIntoComposer(text: string) {
  const composer = screen.getByRole('textbox', { name: '向 AI 提问' })
  composer.textContent = text
  fireEvent.input(composer)
}

describe('交易系统经营平台原型', () => {
  it('平台首页是 AI 工作台，交易系统目录仍是独立入口', () => {
    render(<PrototypeApp />)

    expect(screen.getByRole('heading', { name: '和你的全部交易系统一起工作' })).toBeTruthy()
    expect(screen.getByRole('complementary', { name: '对话历史' })).toBeTruthy()
    expect(screen.queryByRole('tablist', { name: '历史筛选' })).toBeNull()
    expect(screen.getByRole('navigation', { name: '产品主导航' })).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
    expect(screen.getByRole('heading', { name: '你的交易系统目录' })).toBeTruthy()
  })

  it('交易系统目录搜索会同时匹配名称、短名和简介', () => {
    render(<PrototypeApp />)

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
    const search = screen.getByRole('textbox', { name: '搜索交易系统' })
    fireEvent.change(search, { target: { value: 'ROT' } })
    expect(screen.getByRole('button', { name: /行业轮动系统/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /趋势跟随系统 捕捉中期趋势/ })).toBeNull()
    fireEvent.change(search, { target: { value: '不存在的系统' } })
    expect(screen.getByText('没有匹配的交易系统')).toBeTruthy()
  })

  it('可以从左侧历史会话恢复上下文和结构化工作面板', () => {
    render(<PrototypeApp />)

    const history = screen.getByRole('complementary', { name: '对话历史' })
    fireEvent.click(within(history).getByRole('button', { name: /候选信号误报复盘/ }))

    expect(screen.getByRole('heading', { name: '候选信号生成' })).toBeTruthy()
    expect(screen.getByText(/分析最近一次候选信号运行/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '发送' })).toBeTruthy()
  })

  it('新建对话后会出现在历史列表中并成为当前会话', () => {
    render(<PrototypeApp />)

    fireEvent.click(screen.getByRole('button', { name: '新对话' }))

    const history = screen.getByRole('complementary', { name: '对话历史' })
    expect(within(history).getByRole('button', { name: /未命名对话/ })).toBeTruthy()
    expect(screen.getByText('新对话已开始。直接描述问题，或使用 / 和 @。')).toBeTruthy()
  })

  it('AI 创建提案也区分系统方法图标和阶段职能图标', () => {
    render(<PrototypeApp />)

    fireEvent.click(screen.getByRole('button', { name: /创建交易系统/ }))

    expect(screen.getByRole('button', { name: '系统图标：事件' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: '系统图标：信号' })).toBeNull()
    expect(screen.getByRole('button', { name: '阶段 1 图标：扫描' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: '阶段 1 图标：套利' })).toBeNull()
  })

  it('可以用斜杠发起修改策略，并在确认后写入工作草稿', () => {
    render(<PrototypeApp />)

    typeIntoComposer('/')
    const menu = screen.getByRole('menu', { name: '动作菜单' })
    fireEvent.click(within(menu).getByRole('menuitem', { name: /修改策略/ }))

    const inputContext = screen.getByLabelText('当前输入上下文')
    expect(within(inputContext).getByText('/修改策略')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '运行结果复核' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '引用对象' }))
    const referenceMenu = screen.getByRole('menu', { name: '引用菜单' })
    fireEvent.click(within(referenceMenu).getByRole('menuitem', { name: /趋势跟随系统 \/ 运行结果复核/ }))
    expect(within(screen.getByLabelText('当前输入上下文')).getByText('运行结果复核')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '运行结果复核' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    expect(screen.getByRole('heading', { name: '运行结果复核' })).toBeTruthy()
    expect(screen.getByText('等待确认')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /应用到工作草稿/ }))
    expect(screen.getByText('修改已写入工作草稿')).toBeTruthy()
    expect(screen.getByRole('button', { name: /运行一次验证/ })).toBeTruthy()
  })

  it('可以用 @ 引用交易对象，引用会决定右侧工作上下文', () => {
    render(<PrototypeApp />)

    typeIntoComposer('@')
    const menu = screen.getByRole('menu', { name: '引用菜单' })
    fireEvent.click(within(menu).getByRole('menuitem', { name: /趋势跟随系统 \/ 运行结果复核/ }))

    expect(within(screen.getByLabelText('当前输入上下文')).getByText('运行结果复核')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '运行结果复核' })).toBeTruthy()
    expect(screen.getAllByTitle(/阶段 · 未发布修改/).length).toBeGreaterThan(0)
  })

  it('引用和动作会按自然语言输入顺序混排在同一个编辑区', () => {
    render(<PrototypeApp />)

    const composer = screen.getByRole('textbox', { name: '向 AI 提问' })
    typeIntoComposer('这个文件@')
    fireEvent.click(within(screen.getByRole('menu', { name: '引用菜单' })).getByRole('menuitem', { name: /趋势跟随系统 \/ 运行结果复核/ }))
    composer.appendChild(document.createTextNode('分析下，然后使用/'))
    fireEvent.input(composer)
    fireEvent.click(within(screen.getByRole('menu', { name: '动作菜单' })).getByRole('menuitem', { name: /修改策略/ }))
    composer.appendChild(document.createTextNode('这个动作继续优化'))
    fireEvent.input(composer)
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    expect(screen.getByText(/这个文件@趋势跟随系统 \/ 运行结果复核分析下，然后使用\/修改策略这个动作继续优化/)).toBeTruthy()
  })

  it('停靠栏内从建议卡生成提案并完成草稿和验证闭环', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /策略开发/ }))
    expect(screen.queryByText('策略教练')).toBeNull()
    expect(screen.queryByLabelText('阶段 AI 对话')).toBeNull()
    expect(screen.queryByRole('button', { name: /AI 辅助编辑/ })).toBeNull()

    const bar = document.querySelector('.system-context-bar') as HTMLElement
    if (!bar) throw new Error('找不到系统上下文条')
    fireEvent.click(within(bar).getByRole('button', { name: /AI 工作台/ }))
    const dock = screen.getByRole('complementary', { name: 'AI 停靠栏' })
    fireEvent.click(within(dock).getByRole('button', { name: /为「市场环境扫描」生成修改提案/ }))
    expect(within(dock).queryByRole('button', { name: /生成修改提案/ })).toBeNull()
    expect(within(dock).getByText(/已带入“市场环境扫描”的当前草稿/)).toBeTruthy()
    expect(screen.getByRole('textbox', { name: '建议策略指令' })).toBeTruthy()

    typeIntoComposer('减少误报，但不要漏掉强势板块')
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    expect((screen.getByRole('textbox', { name: '建议策略指令' }) as HTMLTextAreaElement).value).toContain('减少误报，但不要漏掉强势板块')

    fireEvent.click(screen.getByRole('button', { name: /应用到工作草稿/ }))
    expect(within(dock).getByText('修改已写入工作草稿')).toBeTruthy()
    const editor = document.querySelector('.main-prompt-editor') as HTMLTextAreaElement
    expect(editor.value).toContain('如果前置条件不满足')

    fireEvent.click(within(dock).getByRole('button', { name: /运行一次验证/ }))
    expect(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /策略试跑/ }).getAttribute('class')).toContain('active')
    expect(screen.getByRole('complementary', { name: 'AI 停靠栏' })).toBeTruthy()
  })

  it('停靠栏可收起，回到平台 AI 工作台后继续同一会话', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    const bar = document.querySelector('.system-context-bar') as HTMLElement
    if (!bar) throw new Error('找不到系统上下文条')
    fireEvent.click(within(bar).getByRole('button', { name: /AI 工作台/ }))
    const dock = screen.getByRole('complementary', { name: 'AI 停靠栏' })
    expect(within(dock).getByText(/上午好。我已经连接你的交易系统/)).toBeTruthy()

    typeIntoComposer('检查最近的运行偏差')
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    expect(within(dock).getAllByText('检查最近的运行偏差').length).toBeGreaterThan(0)

    fireEvent.click(within(dock).getByRole('button', { name: '收起 AI 栏' }))
    expect(screen.queryByRole('complementary', { name: 'AI 停靠栏' })).toBeNull()

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /AI 工作台/ }))
    expect(screen.getByRole('heading', { name: '和你的全部交易系统一起工作' })).toBeTruthy()
    expect(screen.getAllByText('检查最近的运行偏差').length).toBeGreaterThan(0)
  })

  it('系统栏 AI 工作台只恢复最近会话，提案动作内置于停靠栏建议卡', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    const bar = document.querySelector('.system-context-bar') as HTMLElement
    if (!bar) throw new Error('找不到系统上下文条')
    fireEvent.click(within(bar).getByRole('button', { name: /AI 工作台/ }))
    const dock = screen.getByRole('complementary', { name: 'AI 停靠栏' })
    expect(within(dock).getByText(/上午好。我已经连接你的交易系统/)).toBeTruthy()
    expect(within(dock).queryByText(/已带入/)).toBeNull()
    expect(within(dock).getByRole('button', { name: /为「市场环境扫描」生成修改提案/ })).toBeTruthy()

    fireEvent.click(within(dock).getByRole('button', { name: '收起 AI 栏' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /策略开发/ }))
    expect(screen.queryByRole('button', { name: /AI 辅助编辑/ })).toBeNull()
  })

  it('停靠栏内可以切换历史会话', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    const bar = document.querySelector('.system-context-bar') as HTMLElement
    if (!bar) throw new Error('找不到系统上下文条')
    fireEvent.click(within(bar).getByRole('button', { name: /AI 工作台/ }))
    const dock = screen.getByRole('complementary', { name: 'AI 停靠栏' })

    fireEvent.click(within(dock).getByRole('button', { name: '会话列表' }))
    fireEvent.click(within(dock).getByRole('button', { name: /今天的系统复核/ }))
    expect(within(dock).getByText(/上午好。我已经连接你的交易系统/)).toBeTruthy()
  })

  it('只有阶段作者配置后才显示运行前补充', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    expect(screen.getByRole('heading', { name: '趋势跟随系统' })).toBeTruthy()
    expect(screen.getByRole('navigation', { name: '交易系统内部导航' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    expect(screen.queryByRole('heading', { name: '运行前补充' })).toBeNull()
    expect(screen.queryByText('本次研究范围')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /02候选信号生成/ }))
    expect(screen.getByRole('heading', { name: '运行前补充' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: /本次还有什么需要特别关注/ })).toBeTruthy()
    expect(screen.getByText(/阶段作者提示/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /开始当前阶段试跑/ })).toBeTruthy()
  })

  it('新建阶段时由作者决定是否向运行者提问', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    fireEvent.click(screen.getByRole('button', { name: /新建阶段/ }))

    const runtimeHelper = screen.getByText('默认不填写。只有这个阶段每次运行可能缺少关键信息时才开启。')
    expect(runtimeHelper).toBeTruthy()
    const runtimeInputSection = runtimeHelper.closest('.form-section')
    if (!runtimeInputSection) throw new Error('找不到运行前补充配置')
    fireEvent.click(within(runtimeInputSection as HTMLElement).getByRole('checkbox'))
    expect(screen.getByRole('textbox', { name: '向运行者提问' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: '填写提示' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: '运行前必须回答' })).toBeTruthy()
  })

  it('新建阶段开启自动运行后立即配置触发规则', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    fireEvent.click(screen.getByRole('button', { name: /新建阶段/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '阶段名称' }), { target: { value: '盘中风险检查' } })
    fireEvent.change(screen.getByRole('combobox', { name: '阶段英文短名' }), { target: { value: 'RSK' } })
    fireEvent.change(screen.getByRole('textbox', { name: '阶段说明' }), { target: { value: '检查盘中风险边界和异常状态' } })
    const autoRunSection = screen.getByText('自动运行').closest('.form-section')
    if (!autoRunSection) throw new Error('找不到自动运行配置')
    fireEvent.click(within(autoRunSection as HTMLElement).getByRole('checkbox'))

    expect(screen.getByLabelText('触发时间 1').getAttribute('value')).toBe('09:30')
    expect(screen.getByRole('combobox', { name: '重复规则 1' })).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: '触发类型 1' }), { target: { value: 'event' } })
    fireEvent.change(screen.getByRole('combobox', { name: '来源阶段 1' }), { target: { value: 'signal' } })
    fireEvent.click(screen.getByRole('button', { name: /建立阶段/ }))

    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    expect(screen.getByRole('heading', { name: '盘中风险检查' })).toBeTruthy()
    expect(screen.getByText(/事件：候选信号生成完成/)).toBeTruthy()
  })

  it('可以在阶段编排中编辑节点身份、触发规则和输出契约', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    const stageCard = screen.getByRole('heading', { name: '市场环境扫描' }).closest('article')
    if (!stageCard) throw new Error('找不到阶段节点')
    fireEvent.click(within(stageCard).getByRole('button', { name: /编辑阶段/ }))

    expect(screen.getByRole('heading', { name: '编辑阶段' })).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: '阶段名称' }), { target: { value: '盘前环境校验' } })
    fireEvent.change(screen.getByLabelText('触发时间 1'), { target: { value: '08:15' } })
    fireEvent.change(screen.getByLabelText('输出名称 1'), { target: { value: '盘前环境结论' } })
    fireEvent.click(screen.getByRole('button', { name: /保存阶段/ }))

    expect(screen.getByRole('heading', { name: '盘前环境校验' })).toBeTruthy()
    expect(screen.getByText(/08:15 每个交易日/)).toBeTruthy()
    expect(screen.getByText(/盘前环境结论 · environment/)).toBeTruthy()
    expect(screen.getByText(/风险说明 · risk_note/)).toBeTruthy()
    expect(screen.getByText(/事件：盘前环境校验完成/)).toBeTruthy()
  })

  it('系统和阶段图标可以在身份表单中选择并保存', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: '编辑系统信息' }))
    expect(screen.getByRole('heading', { name: '编辑交易系统' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '系统图标：信号' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '系统图标：套利' }))
    expect(screen.getByRole('button', { name: '系统图标：套利' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /保存系统信息/ }))

    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    const stageCard = screen.getByRole('heading', { name: '市场环境扫描' }).closest('article')
    if (!stageCard) throw new Error('找不到阶段节点')
    fireEvent.click(within(stageCard).getByRole('button', { name: /编辑阶段/ }))
    expect(screen.queryByRole('button', { name: '阶段图标：套利' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '阶段图标：信号' }))
    fireEvent.click(screen.getByRole('button', { name: /保存阶段/ }))

    const savedStageCard = screen.getByRole('heading', { name: '市场环境扫描' }).closest('article')
    if (!savedStageCard) throw new Error('找不到保存后的阶段节点')
    fireEvent.click(within(savedStageCard).getByRole('button', { name: /编辑阶段/ }))
    expect(screen.getByRole('button', { name: '阶段图标：信号' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('创建交易系统后直接进入工作区，空系统有明确引导', () => {
    render(<PrototypeApp />)

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
    fireEvent.click(screen.getByRole('button', { name: /新建交易系统/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '系统名称' }), { target: { value: '事件驱动系统' } })
    fireEvent.change(screen.getByRole('textbox', { name: '系统英文短名' }), { target: { value: 'EVT' } })
    fireEvent.click(screen.getByRole('button', { name: '系统图标：事件' }))
    fireEvent.click(screen.getByRole('button', { name: '创建系统' }))

    expect(screen.getByRole('heading', { name: '事件驱动系统' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '先创建第一个阶段' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /去阶段编排创建阶段/ }))
    expect(screen.getByRole('button', { name: /新建阶段/ })).toBeTruthy()

    fireEvent.click(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /策略试跑/ }))
    expect(screen.getByRole('heading', { name: '还没有可以试跑的阶段' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /去阶段编排创建阶段/ }))
    expect(screen.getByRole('button', { name: /新建阶段/ })).toBeTruthy()

    fireEvent.click(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /系统概览/ }))
    fireEvent.click(screen.getByRole('button', { name: /编辑系统信息/ }))
    expect(screen.getByRole('button', { name: '系统图标：事件' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('AI 创建系统的回执提供进入工作区的下一步', () => {
    render(<PrototypeApp />)

    fireEvent.click(screen.getByRole('button', { name: /创建交易系统/ }))
    fireEvent.click(screen.getByRole('button', { name: /确认创建到系统目录/ }))
    fireEvent.click(screen.getByRole('button', { name: /进入系统工作区/ }))
    expect(screen.getByRole('heading', { name: '事件反转系统' })).toBeTruthy()
    expect(screen.getByRole('complementary', { name: 'AI 停靠栏' })).toBeTruthy()
  })

  it('重复创建运行计划时落到计划页并说明未重复创建', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    fireEvent.click(screen.getByRole('button', { name: '创建运行计划' }))
    fireEvent.click(screen.getByRole('button', { name: /确认创建/ }))

    expect(screen.getByRole('tab', { name: /运行计划\s*2/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('已有运行计划')).toBeTruthy()
    expect(screen.getByText(/未重复创建/)).toBeTruthy()
  })

  it('账户工作台优先展示风险待办，并可在五个账本视图间切换', () => {
    render(<PrototypeApp />)

    enterAccounts()
    expect(screen.getByRole('heading', { name: '账户工作台' })).toBeTruthy()
    expect(screen.getByText('1 笔订单建议待确认')).toBeTruthy()
    expect(screen.getByText('1 个持仓接近退出线')).toBeTruthy()
    expect(screen.getAllByRole('tab')).toHaveLength(5)

    fireEvent.click(screen.getByRole('tab', { name: /订单与成交/ }))
    expect(screen.getByText('建议等待人确认，订单接受风控与撮合，成交才写入账本')).toBeTruthy()
    expect(screen.getByText('卖出 300 股')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /成交 3/ }))
    expect(screen.getByText('成交价')).toBeTruthy()
    expect(screen.getByText('TREND-260901-SIG-001')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: /运行计划\s*2/ }))
    expect(screen.getByText('只有已发布版本可以通过运行计划影响模拟账户')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '低波动套利系统' })).toBeTruthy()
  })

  it('聚合持仓可以展开查看多个成交来源批次', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getAllByRole('button', { name: /2 个来源/ })[0])

    expect(screen.getByRole('dialog', { name: '贵州茅台' })).toBeTruthy()
    expect(screen.getByText('趋势跟随系统 · v1.4')).toBeTruthy()
    expect(screen.getByText('用户操作')).toBeTruthy()
    expect(screen.getByText(/持仓是成交后的聚合事实/)).toBeTruthy()
  })

  it('模拟下单按用户输入生成订单，并先进入账户风控队列', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('button', { name: /模拟下单/ }))
    expect(screen.getByRole('dialog', { name: '提交模拟订单' })).toBeTruthy()
    expect(screen.getByText('预计账户影响')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: '标的' }), { target: { value: '000001 平安银行' } })
    fireEvent.change(screen.getByRole('combobox', { name: '方向' }), { target: { value: '卖出' } })
    fireEvent.change(screen.getByRole('textbox', { name: '数量' }), { target: { value: '300' } })
    fireEvent.click(screen.getByRole('button', { name: /提交至风控队列/ }))

    expect(screen.getByText('订单已进入账户风控队列')).toBeTruthy()
    expect(screen.getByText('刚刚')).toBeTruthy()
    expect(screen.getByText('卖出 300 股')).toBeTruthy()
    expect(screen.getByText('风控排队')).toBeTruthy()
    expect(screen.getAllByText('用户操作').length).toBeGreaterThan(0)
  })

  it('新建账户跨模块保留，并可用于试跑和创建运行计划', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('button', { name: /新建模拟账户/ }))
    const dialog = screen.getByRole('dialog', { name: '创建独立模拟账本' })
    fireEvent.change(within(dialog).getByRole('textbox', { name: '账户名称' }), { target: { value: '实验隔离账户' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '创建账户' }))
    expect(screen.getByRole('heading', { name: '实验隔离账户' })).toBeTruthy()

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /AI 工作台/ }))
    typeIntoComposer('@')
    expect(within(screen.getByRole('menu', { name: '引用菜单' })).getByRole('menuitem', { name: /实验隔离账户/ })).toBeTruthy()
    enterAccounts()
    expect(screen.getByRole('heading', { name: '实验隔离账户' })).toBeTruthy()

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    expect(screen.getByRole('option', { name: '复制“实验隔离账户”状态' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    fireEvent.click(screen.getByRole('button', { name: '创建运行计划' }))
    expect(screen.getByRole('option', { name: '实验隔离账户' })).toBeTruthy()
  })

  it('研究备注和自选状态在模块切换后继续保留', () => {
    render(<PrototypeApp />)

    enterMarketResearch()
    const note = screen.getByRole('textbox', { name: '贵州茅台研究备注' })
    fireEvent.change(note, { target: { value: '等待周线突破后再重新评估' } })
    fireEvent.click(screen.getByRole('button', { name: /已自选/ }))

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /AI 工作台/ }))
    enterMarketResearch()
    expect((screen.getByRole('textbox', { name: '贵州茅台研究备注' }) as HTMLTextAreaElement).value).toBe('等待周线突破后再重新评估')
    expect(screen.getByRole('button', { name: /加入自选/ })).toBeTruthy()
  })

  it('从账户进入 AI 工作台时自动携带当前账户快照', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('button', { name: /与 AI 分析/ }))

    expect(screen.getByRole('heading', { name: '和你的全部交易系统一起工作' })).toBeTruthy()
    expect(screen.getByText(/已带入“趋势主账户”的最新账户快照/)).toBeTruthy()
    expect(within(screen.getByLabelText('当前输入上下文')).getByText('趋势主账户')).toBeTruthy()
    expect(screen.getAllByRole('heading', { name: '趋势主账户' }).length).toBeGreaterThan(0)
  })

  it('AI 引用运行或产物时打开对应证据，而不是复用账户画布', () => {
    render(<PrototypeApp />)

    fireEvent.click(screen.getByRole('button', { name: '新对话' }))
    typeIntoComposer('@')
    const runReference = within(screen.getByRole('menu', { name: '引用菜单' })).getByText('运行 TREND-260901-SIG-001', { selector: 'b' }).closest('button')
    if (!runReference) throw new Error('找不到运行引用')
    fireEvent.click(runReference)
    expect(screen.getByRole('heading', { name: '运行 TREND-260901-SIG-001' })).toBeTruthy()
    expect(screen.getByText('阶段运行分析')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '新对话' }))
    typeIntoComposer('@')
    fireEvent.click(within(screen.getByRole('menu', { name: '引用菜单' })).getByRole('menuitem', { name: /盘中信号报告\.md/ }))
    expect(screen.getByRole('heading', { name: '盘中信号报告.md' })).toBeTruthy()
    expect(screen.getByText('运行产物分析')).toBeTruthy()
  })

  it('历史会话恢复引用对象和未完成的策略提案', () => {
    render(<PrototypeApp />)

    const history = screen.getByRole('complementary', { name: '对话历史' })
    fireEvent.click(within(history).getByRole('button', { name: /候选信号误报复盘/ }))
    const proposal = screen.getByRole('textbox', { name: '建议策略指令' })
    fireEvent.change(proposal, { target: { value: '只保留有成交额证据的候选，否则输出无信号。' } })
    fireEvent.click(screen.getByRole('button', { name: /应用到工作草稿/ }))
    fireEvent.click(within(history).getByRole('button', { name: /今天的系统复核/ }))
    fireEvent.click(within(history).getByRole('button', { name: /候选信号误报复盘/ }))

    expect((screen.getByRole('textbox', { name: '建议策略指令' }) as HTMLTextAreaElement).value).toBe('只保留有成交额证据的候选，否则输出无信号。')
    expect(screen.getByText('修改已写入工作草稿')).toBeTruthy()
    expect(within(screen.getByLabelText('当前输入上下文')).getByText('运行 TREND-260901-SIG-001')).toBeTruthy()
  })

  it('系统订单建议经用户确认后才进入订单风控队列', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('tab', { name: /订单与成交/ }))
    const tradingSection = screen.getByRole('heading', { name: '交易流水' }).closest('section')
    if (!tradingSection) throw new Error('找不到交易流水')
    expect(within(tradingSection as HTMLElement).getByText('等待确认')).toBeTruthy()
    fireEvent.click(within(tradingSection as HTMLElement).getByRole('button', { name: '确认生成订单' }))

    expect(screen.getByText('订单已进入账户风控队列')).toBeTruthy()
    expect(within(tradingSection as HTMLElement).getByText('风控排队')).toBeTruthy()
    const queuedOrder = within(tradingSection as HTMLElement).getByText('刚刚').closest('.account-ledger-row')
    if (!queuedOrder) throw new Error('找不到新生成的订单')
    expect(within(queuedOrder as HTMLElement).getByText('TREND-260901-SIG-001')).toBeTruthy()
    expect(screen.queryByText('0 笔订单建议待确认')).toBeNull()
  })

  it('新建账户使用用户填写的名称和初始资金', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('button', { name: /新建模拟账户/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '账户名称' }), { target: { value: '回撤观察账户' } })
    fireEvent.change(screen.getByRole('textbox', { name: '初始资金' }), { target: { value: '250000' } })
    fireEvent.click(screen.getByRole('button', { name: '创建账户' }))

    expect(screen.getByRole('heading', { name: '回撤观察账户' })).toBeTruthy()
    expect(screen.getAllByText('¥250,000').length).toBeGreaterThan(0)
    expect(screen.getByText('当前没有待确认建议或风险预警')).toBeTruthy()
  })

  it('删除阶段只修改工作草稿，并明确保留发布版本与历史运行', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    const stageCard = screen.getByRole('heading', { name: '市场环境扫描' }).closest('article')
    if (!stageCard) throw new Error('找不到阶段节点')
    fireEvent.click(within(stageCard).getByRole('button', { name: /编辑阶段/ }))
    fireEvent.click(screen.getByRole('button', { name: /删除阶段/ }))

    expect(screen.getByRole('heading', { name: /从工作草稿中删除/ })).toBeTruthy()
    expect(screen.getByText(/当前发布版本、已有阶段运行和运行产物不会被删除/)).toBeTruthy()
    expect(screen.getByText(/还会清理 1 个下游引用/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /确认删除阶段/ }))

    expect(screen.queryByRole('heading', { name: '市场环境扫描' })).toBeNull()
    expect(screen.queryByText(/事件：市场环境扫描有新结果时/)).toBeNull()
    expect(screen.getByText(/工作草稿已移除 1 个阶段/)).toBeTruthy()
    expect(screen.getByText('2 个阶段')).toBeTruthy()
  })

  it('没有依赖的阶段可以在编排中调整顺序', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    fireEvent.click(screen.getByRole('button', { name: /新建阶段/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '阶段名称' }), { target: { value: '盘中风险检查' } })
    fireEvent.change(screen.getByRole('combobox', { name: '阶段英文短名' }), { target: { value: 'RSK' } })
    fireEvent.change(screen.getByRole('textbox', { name: '阶段说明' }), { target: { value: '独立检查账户风险，不消费前序阶段输出' } })
    fireEvent.click(screen.getByRole('button', { name: /建立阶段/ }))
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))

    const board = screen.getByLabelText('阶段编排流程')
    fireEvent.click(within(board).getByRole('button', { name: '上移盘中风险检查' }))
    expect(within(board).getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual(['市场环境扫描', '候选信号生成', '盘中风险检查', '运行结果复核'])
  })

  it('发布后继续编辑草稿不会改写历史版本快照', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    fireEvent.click(screen.getByRole('button', { name: /检查并发布 v1\.5/ }))
    expect(screen.getByRole('dialog', { name: /确认整套系统快照 · v1\.5/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /确认发布 v1\.5/ }))

    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    const stageCard = screen.getByRole('heading', { name: '市场环境扫描' }).closest('article')
    if (!stageCard) throw new Error('找不到阶段节点')
    fireEvent.click(within(stageCard).getByRole('button', { name: /编辑阶段/ }))
    fireEvent.change(screen.getByRole('textbox', { name: '阶段名称' }), { target: { value: '新版市场环境扫描' } })
    fireEvent.click(screen.getByRole('button', { name: /保存阶段/ }))
    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    fireEvent.click(screen.getAllByRole('button', { name: '查看详情' })[0])

    const releaseDialog = screen.getByRole('dialog', { name: /v1\.4 · 趋势跟随系统/ })
    expect(within(releaseDialog).getByText('市场环境扫描')).toBeTruthy()
    expect(within(releaseDialog).queryByText('新版市场环境扫描')).toBeNull()
  })

  it('运行计划显式绑定发布版本、账户权限和账户级风控', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    fireEvent.click(screen.getByRole('button', { name: '创建运行计划' }))

    expect(screen.getByRole('heading', { name: '让发布版本在指定账户中运行' })).toBeTruthy()
    expect(screen.getByText('v1.4', { selector: 'strong' })).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: '目标账户' }), { target: { value: 'paper-b' } })
    fireEvent.change(screen.getByRole('combobox', { name: '账户权限' }), { target: { value: '只读观察' } })
    fireEvent.change(screen.getByRole('combobox', { name: '账户级风控' }), { target: { value: '严格回撤保护' } })
    fireEvent.click(screen.getByRole('button', { name: /确认创建/ }))

    expect(screen.getByRole('status').textContent).toContain('运行计划已创建')
    expect(screen.getByText('趋势跟随系统 v1.4 已绑定到策略观察账户')).toBeTruthy()
    expect(screen.getByText(/只读观察 · 严格回撤保护/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '前往账户查看' }))
    expect(screen.getByRole('heading', { name: '策略观察账户' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /运行计划\s*1/ }).getAttribute('aria-selected')).toBe('true')
    const planSection = screen.getByRole('heading', { name: '运行计划' }).closest('section')
    if (!planSection) throw new Error('找不到运行计划区域')
    expect(within(planSection).getByRole('heading', { name: '趋势跟随系统' })).toBeTruthy()
    expect(within(planSection).getByText('只读观察')).toBeTruthy()
    expect(within(planSection).getByText('严格回撤保护')).toBeTruthy()
  })

  it('同一系统和账户重复创建时进入现有运行计划', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    fireEvent.click(screen.getByRole('button', { name: '创建运行计划' }))
    expect((screen.getByRole('combobox', { name: '目标账户' }) as HTMLSelectElement).value).toBe('paper-a')
    fireEvent.click(screen.getByRole('button', { name: /确认创建/ }))

    expect(screen.getByRole('heading', { name: '趋势主账户' })).toBeTruthy()
    const planTab = screen.getByRole('tab', { name: /运行计划\s*2/ })
    fireEvent.click(planTab)
    expect(screen.getAllByRole('button', { name: /查看.*修订历史/ })).toHaveLength(2)
  })

  it('编辑运行计划会更新当前配置并追加不可变修订', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('tab', { name: /运行计划\s*2/ }))
    const planRow = screen.getByRole('heading', { name: '趋势跟随系统' }).closest('article')
    if (!planRow) throw new Error('找不到趋势运行计划')
    fireEvent.click(within(planRow).getByRole('button', { name: /编辑/ }))

    const editor = screen.getByRole('dialog', { name: '编辑趋势跟随系统' })
    fireEvent.change(within(editor).getByRole('combobox', { name: '编辑账户权限' }), { target: { value: '只读观察' } })
    fireEvent.change(within(editor).getByRole('combobox', { name: '编辑账户级风控' }), { target: { value: '严格回撤保护' } })
    fireEvent.click(within(editor).getByRole('button', { name: /保存新修订/ }))

    expect(screen.getByRole('status').textContent).toContain('账户权限与风控配置已更新')
    expect(within(planRow).getByText('只读观察')).toBeTruthy()
    expect(within(planRow).getByText('严格回撤保护')).toBeTruthy()
    fireEvent.click(within(planRow).getByRole('button', { name: '查看趋势跟随系统修订历史' }))
    const history = screen.getByRole('dialog', { name: '趋势跟随系统修订历史' })
    expect(within(history).getByText('当前修订 3')).toBeTruthy()
    expect(within(history).getByText('修改配置')).toBeTruthy()
    expect(within(history).getByText('账户权限与风控配置已更新')).toBeTruthy()
  })

  it('暂停和恢复只改变计划状态并分别记录修订', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('tab', { name: /运行计划\s*2/ }))
    const planRow = screen.getByRole('heading', { name: '趋势跟随系统' }).closest('article')
    if (!planRow) throw new Error('找不到趋势运行计划')
    fireEvent.click(within(planRow).getByRole('button', { name: /暂停/ }))
    expect(within(planRow).getByText('已暂停', { selector: 'i' })).toBeTruthy()
    fireEvent.click(within(planRow).getByRole('button', { name: /恢复/ }))
    expect(within(planRow).getByText('运行中', { selector: 'i' })).toBeTruthy()
    fireEvent.click(within(planRow).getByRole('button', { name: '查看趋势跟随系统修订历史' }))

    const history = screen.getByRole('dialog', { name: '趋势跟随系统修订历史' })
    expect(within(history).getByText('当前修订 4')).toBeTruthy()
    expect(within(history).getByText('暂停计划')).toBeTruthy()
    expect(within(history).getByText('恢复计划')).toBeTruthy()
  })

  it('切换发布版本需要单独确认且跨页面保留修订结果', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('tab', { name: /运行计划\s*2/ }))
    let planRow = screen.getByRole('heading', { name: '趋势跟随系统' }).closest('article')
    if (!planRow) throw new Error('找不到趋势运行计划')
    fireEvent.click(within(planRow).getByRole('button', { name: /编辑/ }))
    fireEvent.change(screen.getByRole('combobox', { name: '计划发布版本' }), { target: { value: 'release-trend-v1.3' } })
    fireEvent.click(screen.getByRole('button', { name: /审查版本切换/ }))

    const confirmation = screen.getByRole('dialog', { name: '确认切换到 v1.3？' })
    expect(within(confirmation).getByText(/已发生的运行继续引用 v1.4/)).toBeTruthy()
    fireEvent.click(within(confirmation).getByRole('button', { name: /确认切换版本/ }))
    expect(screen.getByRole('status').textContent).toContain('后续运行已切换到 v1.3')

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /AI 工作台/ }))
    enterAccounts()
    fireEvent.click(screen.getByRole('tab', { name: /运行计划\s*2/ }))
    planRow = screen.getByRole('heading', { name: '趋势跟随系统' }).closest('article')
    if (!planRow) throw new Error('找不到持久化后的趋势运行计划')
    expect(within(planRow).getByText('v1.3')).toBeTruthy()
    fireEvent.click(within(planRow).getByRole('button', { name: '查看趋势跟随系统修订历史' }))
    expect(screen.getByText('后续运行已切换到 v1.3')).toBeTruthy()
  })

  it('退役运行计划不可恢复但修订与运行归因继续保留', () => {
    render(<PrototypeApp />)

    enterAccounts()
    fireEvent.click(screen.getByRole('tab', { name: /运行计划\s*2/ }))
    const planRow = screen.getByRole('heading', { name: '趋势跟随系统' }).closest('article')
    if (!planRow) throw new Error('找不到趋势运行计划')
    fireEvent.click(within(planRow).getByRole('button', { name: /编辑/ }))
    fireEvent.click(screen.getByRole('button', { name: '退役计划' }))
    const confirmation = screen.getByRole('dialog', { name: '确认退役“趋势跟随系统”？' })
    expect(within(confirmation).getByText(/发布版本、历史运行、订单来源和账户账本全部保留/)).toBeTruthy()
    fireEvent.click(within(confirmation).getByRole('button', { name: /确认退役计划/ }))

    expect(within(planRow).getByText('已退役')).toBeTruthy()
    expect(within(planRow).queryByRole('button', { name: /编辑/ })).toBeNull()
    expect(within(planRow).queryByRole('button', { name: /恢复/ })).toBeNull()
    expect(screen.getByText('1 个有效 · 1 个退役')).toBeTruthy()
    fireEvent.click(within(planRow).getByRole('button', { name: '查看趋势跟随系统修订历史' }))
    const history = screen.getByRole('dialog', { name: '趋势跟随系统修订历史' })
    expect(within(history).getByText('退役计划')).toBeTruthy()
    expect(within(history).queryByRole('button', { name: /编辑当前计划/ })).toBeNull()
  })

  it('整套系统手动试跑立即串行，历史记录只作为测试输入', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))

    expect(screen.getByLabelText('试跑范围')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /交易日回放/ })).toBeNull()
    fireEvent.click(within(screen.getByLabelText("试跑范围")).getByRole("button", { name: /整套系统/ }))
    expect(screen.queryByText('手动整套试跑：上一阶段完成后立即运行下一阶段')).toBeNull()
    expect(screen.getByLabelText('查看自动触发规则').getAttribute('title')).toBe('定时、事件和条件触发只在发布版本的自动运行中生效。')

    fireEvent.click(screen.getByRole('button', { name: /复现历史交易会话/ }))
    expect(screen.queryByText(/试跑仍立即串行，不等待或模拟任何自动触发/)).toBeNull()
    expect(screen.getByRole('button', { name: /开始整套系统试跑/ })).toBeTruthy()
  })

  it('试跑完成后将参数和阶段产物写入独立运行记录', () => {
    vi.useFakeTimers()
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    fireEvent.click(screen.getByRole('button', { name: /开始当前阶段试跑/ }))
    act(() => vi.runAllTimers())
    fireEvent.click(screen.getByRole('button', { name: /用当前配置再跑一次/ }))
    act(() => vi.runAllTimers())

    fireEvent.click(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /运行记录/ }))
    expect(screen.getByRole('heading', { name: '一次执行，就是一条阶段运行' })).toBeTruthy()
    expect(screen.getAllByText(/TREND-260901-SCN-\d{3}/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/TREND-260901-SCN-002/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/TREND-260901-SCN-003/).length).toBeGreaterThan(0)
    expect(screen.getByText(/装配冻结/)).toBeTruthy()
    expect(screen.getByText('任务参数')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /02执行轨迹/ }))
    expect(screen.getByText(/4 个事件/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /03输出与产物/ }))
    expect(screen.getByRole('heading', { name: /产物文件/ })).toBeTruthy()
    vi.useRealTimers()
  })

  it('运行记录按交易系统隔离，无记录系统不借用其他系统历史', () => {
    render(<PrototypeApp />)

    enterRotationSystem()
    fireEvent.click(screen.getByRole('button', { name: /运行记录/ }))
    expect(screen.getByRole('heading', { name: '这套系统还没有阶段运行' })).toBeTruthy()
    expect(screen.queryByText('TREND-260901-SIG-001')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    const historyButton = screen.getByRole('button', { name: /复现历史阶段运行/ })
    expect((historyButton as HTMLButtonElement).disabled).toBe(true)
    expect(within(historyButton).getByText('当前阶段还没有历史运行')).toBeTruthy()
  })

  it('开发试跑记录在离开交易系统后仍可恢复', () => {
    vi.useFakeTimers()
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    fireEvent.click(screen.getByRole('button', { name: /开始当前阶段试跑/ }))
    act(() => vi.runAllTimers())
    fireEvent.click(screen.getByRole('button', { name: /用当前配置再跑一次/ }))
    act(() => vi.runAllTimers())

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
    fireEvent.click(screen.getByRole('button', { name: /趋势跟随系统捕捉中期趋势/ }))
    fireEvent.click(screen.getByRole('button', { name: /运行记录/ }))
    const runIds = new Set(screen.getAllByText(/TREND-260901-SCN-\d{3}/).map(node => node.textContent))
    expect(runIds.size).toBeGreaterThanOrEqual(2)
    vi.useRealTimers()
  })

  it('全局搜索和运行产物预览均可完成交互', () => {
    render(<PrototypeApp />)

    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    const searchDialog = screen.getByRole('dialog', { name: '全局搜索' })
    fireEvent.change(within(searchDialog).getByRole('textbox'), { target: { value: '贵州茅台' } })
    fireEvent.click(within(searchDialog).getByRole('button', { name: /贵州茅台 600519/ }))
    expect(screen.getByRole('heading', { name: '研究标的，不混入账户账本' })).toBeTruthy()

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /运行记录/ }))
    fireEvent.click(screen.getByRole('button', { name: /03输出与产物/ }))
    fireEvent.click(screen.getByRole('button', { name: /预览文件内容/ }))
    expect(screen.getByRole('dialog', { name: /候选标的清单\.xlsx/ })).toBeTruthy()
    expect(screen.getByText('原始产物已封存')).toBeTruthy()
  })

  it('从运行记录发起版本对比，重跑写回记录并出现在发布页', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    expect(screen.queryByRole('button', { name: /验证实验/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    expect(screen.getAllByText(/上一发布版 v1\.3/).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /运行记录/ }))
    fireEvent.click(screen.getByRole('button', { name: /对比另一版本/ }))
    expect(screen.getByRole('heading', { name: '用另一个版本重跑此案例' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /开始对比/ }))
    expect(screen.getAllByText(/表现更好/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /查看重跑记录/ }))
    expect(screen.getAllByText(/TREND-260901-SIG-002/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('↔ 对方').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /发布版本/ }))
    expect(screen.getByText(/最近同条件对比/)).toBeTruthy()
  })

  it('选择上一发布版时，试跑预览显示那个版本的策略内容', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    fireEvent.click(screen.getByRole('button', { name: /02候选信号生成/ }))
    expect(screen.getByText(/若有板块达到 5 个/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /上一发布版 v1\.3/ }))
    expect(screen.getByText(/找出领涨板块的代表性标的/)).toBeTruthy()
    expect(screen.queryByText(/若有板块达到 5 个/)).toBeNull()
  })

  it('活动中心聚合待处理事项，并能跳回对应工作区', () => {
    render(<PrototypeApp />)

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /活动中心/ }))
    expect(screen.getByText('1 笔订单建议等待确认')).toBeTruthy()
    expect(screen.getByText('平安银行持仓接近退出线')).toBeTruthy()
    expect(screen.getByText('低波动套利系统 运行计划已暂停')).toBeTruthy()
    expect(screen.getByText('趋势跟随系统 有 1 项未发布修改')).toBeTruthy()
    expect(screen.getByText('行业轮动系统 有 1 项未发布修改')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /1 笔订单建议等待确认/ }))
    expect(screen.getByRole('tab', { name: /订单与成交/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('建议等待人确认，订单接受风控与撮合，成交才写入账本')).toBeTruthy()

    fireEvent.click(within(nav).getByRole('button', { name: /活动中心/ }))
    fireEvent.click(screen.getByRole('button', { name: /趋势跟随系统 有 1 项未发布修改/ }))
    expect(screen.getByRole('heading', { name: '发布的是整套系统快照' })).toBeTruthy()
  })

  it('试跑完成后进入活动中心的最近结果并可跳回运行记录', () => {
    vi.useFakeTimers()
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    fireEvent.click(screen.getByRole('button', { name: /开始当前阶段试跑/ }))
    act(() => vi.runAllTimers())

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /活动中心/ }))
    expect(screen.getByText(/市场环境扫描 · 开发试跑/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /最近试跑/ }))
    expect(screen.getByRole('heading', { name: '一次执行，就是一条阶段运行' })).toBeTruthy()
    vi.useRealTimers()
  })

  it('可以切换界面语言而不改变当前工作区', () => {
    render(<PrototypeApp />)

    fireEvent.click(screen.getByRole('button', { name: 'EN' }))
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Systems/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: '中' })).toBeTruthy()
  })

  it('目录与概览只展示真实状态，不出现静态验证结论', () => {
    render(<PrototypeApp />)

    const nav = screen.getByRole('navigation', { name: '产品主导航' })
    fireEvent.click(within(nav).getByRole('button', { name: /交易系统/ }))
    expect(screen.getAllByText('最近活动').length).toBeGreaterThan(1)
    expect(screen.getByText('今天 09:30')).toBeTruthy()
    expect(screen.queryByText('最近验证')).toBeNull()
    expect(screen.queryByText('通过', { exact: true })).toBeNull()
    expect(screen.queryByText('待验证')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /趋势跟随系统/ }))
    expect(screen.getByRole('heading', { name: '开发状态' })).toBeTruthy()
    expect(screen.getByText('1 项')).toBeTruthy()
    expect(screen.getByText('3 / 3')).toBeTruthy()
    expect(screen.getByText('尚未进行')).toBeTruthy()
    expect(screen.queryByText('系统就绪度')).toBeNull()
  })

  it('顶栏通知来自真实待办聚合并可跳转', () => {
    render(<PrototypeApp />)

    const bell = screen.getByRole('button', { name: '通知' })
    expect(bell.querySelector('i')?.getAttribute('data-count')).toBe('5')
    fireEvent.click(bell)
    const popover = screen.getByRole('dialog', { name: '通知中心' })
    expect(within(popover).getByText('5')).toBeTruthy()
    fireEvent.click(within(popover).getByRole('button', { name: /1 笔订单建议等待确认/ }))
    expect(screen.getByRole('heading', { name: '账户工作台' })).toBeTruthy()
  })

  it('阶段编排使用统一术语并提供运行入口', () => {
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /阶段编排/ }))
    expect(screen.getAllByRole('button', { name: /运行此阶段/ }).length).toBe(3)
    expect(screen.queryByText(/运行节点/)).toBeNull()
  })

  it('平台首页聚合真实待办，点击直达对应处理位置', () => {
    render(<PrototypeApp />)

    const canvas = screen.getByRole('region', { name: 'AI 工作画布' })
    expect(within(canvas).getByText('1 笔订单建议等待确认')).toBeTruthy()
    expect(within(canvas).getByText('平安银行持仓接近退出线')).toBeTruthy()
    expect(within(canvas).getByText('5 项待处理')).toBeTruthy()

    fireEvent.click(within(canvas).getByRole('button', { name: /1 笔订单建议等待确认/ }))
    expect(screen.getByRole('tab', { name: /订单与成交/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('建议等待人确认，订单接受风控与撮合，成交才写入账本')).toBeTruthy()
  })

  it('平台首页继续改进进入系统并直接打开 AI 停靠栏', () => {
    render(<PrototypeApp />)

    const canvas = screen.getByRole('region', { name: 'AI 工作画布' })
    fireEvent.click(within(canvas).getByRole('button', { name: '进入趋势跟随系统工作区' }))
    expect(screen.getByRole('heading', { name: '趋势跟随系统' })).toBeTruthy()
    expect(screen.getByRole('complementary', { name: 'AI 停靠栏' })).toBeTruthy()
  })

  it('试跑编号与对比重跑共用同一池，不产生重复运行编号', () => {
    vi.useFakeTimers()
    render(<PrototypeApp />)

    enterTrendSystem()
    fireEvent.click(screen.getByRole('button', { name: /运行记录/ }))
    fireEvent.click(screen.getByRole('button', { name: /对比另一版本/ }))
    fireEvent.click(screen.getByRole('button', { name: /开始对比/ }))
    expect(screen.getAllByText(/TREND-260901-SIG-002/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /查看重跑记录/ }))

    fireEvent.click(screen.getByRole('button', { name: /策略试跑/ }))
    fireEvent.click(screen.getByRole('button', { name: /02候选信号生成/ }))
    fireEvent.click(screen.getByRole('button', { name: /开始当前阶段试跑/ }))
    act(() => vi.runAllTimers())
    fireEvent.click(within(screen.getByRole('navigation', { name: '交易系统内部导航' })).getByRole('button', { name: /运行记录/ }))
    expect(screen.getAllByText(/TREND-260901-SIG-003/).length).toBeGreaterThan(0)
    const signalIds = Array.from(document.querySelectorAll('.run-index-panel .record-list-copy small')).map(node => node.textContent).filter(id => /^TREND-260901-SIG-\d{3}$/.test(id ?? ''))
    if (signalIds.length < 3) throw new Error('collected ids: ' + signalIds.join(', '))
    expect(new Set(signalIds).size).toBe(signalIds.length)
    vi.useRealTimers()
  })
})
