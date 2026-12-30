export const systems = ["预期驱动交易系统", "节点交易系统"];
export const dates = ["2026-08-21 09:18", "2026-10-19 15:30"];
export const skillsets = [
  [
    "指数环境分析",
    "八维催化扫描",
    "活跃预期交叉",
    "持仓逻辑检查",
    "交易预案生成",
  ],
  ["指数环境分析", "赚钱效应分析", "主线识别", "节点识别", "次日预期推演"],
];
const answers = [
  [
    "上证 +0.24%，深成指 +0.59%，创业板 +0.64%，科创 50 −0.87%。修复分化。",
    "外围、公告、业绩、产业、政策等八维见原始报告。美光 +3.97%，存储外部催化偏强，公告检索不完整。",
    "外盘仅改变核验顺序。CRO 与存储均待 A 股固定池验证。",
    "昭衍新药核验 CRO 广度与承接，太极实业核验存储领导股与相对强度。",
    "09:25 记录竞价，09:30 后分两次观察。市场宽度缺失，不能推断全市场强弱。",
  ],
  [
    "案例使用市场相对强度，缺少指数分时，不推断共振。",
    "昨日首板组今日中位数，5G +5.73%，人形机器 −0.05%。",
    "暂以人形机器作为主线假设，相对市场 +1.58 个百分点。",
    "记作延续，尚无充分证据识别重新选择。",
    "下一交易日观察人形机器、工业互联相对市场强度。若未跑赢，记录反证。",
  ],
];
export function seed(i) {
  const skills = skillsets[i].map((name, k) => ({
    name,
    required: true,
    method:
      "# " +
      name +
      "\n\n" +
      [
        "核对指数表现及成交额。注明缺失字段，区分指数与市场宽度。",
        i
          ? "比较昨日首板组反馈，同时记录奖励与惩罚。"
          : "逐项核验外围、公告、业绩、产业、政策、事件、风险和持仓相关催化。保留来源与缺口。",
        i
          ? "比较多个方向，给出主线候选、替代解释和失效条件。"
          : "将催化映射至活跃方向，区分外部催化与盘面确认。",
        i
          ? "先识别原有共识，再检查分歧是否真的要求市场重新选择。"
          : "逐只检查持仓，区分方向弱化与个股失强。",
        "为每条预期写出前提、反证、观察时间与待核验对象。",
      ][k] +
      "\n\n## 输出\n结论、支持证据、反对证据、尚未确认的问题。",
  }));
  return {
    goal: i
      ? "复核市场奖励的行为，比较主线与竞争方向，形成次日可验证的预期。"
      : "结合隔夜催化与昨日市场状态，逐项检查活跃预期和持仓，制定今日交易预案。",
    skills,
    model: "DeepSeek V4 Flash",
    budget: 18000,
    ctx: [
      [
        "交易系统思想",
        i
          ? "分歧时观察承接，修复时观察领涨。允许没有主线。"
          : "识别预期，等待盘面确认。催化只改变观察顺序，不直接产生交易指令。",
      ],
      [
        "市场记忆",
        i
          ? "10 月 16 日判断校验失败，保留未知。"
          : "CRO 处于确认期，存储处于持仓观察期。",
      ],
      [
        "行情快照",
        i
          ? "人形机器相对市场 +1.58 个百分点。5G 昨日首板反馈 +5.73%。"
          : "8 月 20 日上证 +0.24%，深成指 +0.59%，创业板 +0.64%，科创 50 −0.87%。市场宽度缺失。",
      ],
      [
        i ? "方向观察池" : "当前持仓",
        i
          ? "人形机器、PCB、工业互联、5G。"
          : "昭衍新药 100 股，太极实业 400 股。",
      ],
    ].map(([name, text]) => ({ name, text, on: true })),
    positions: {},
  };
}
export function simulate(i, c, mode) {
  let used = 0,
    steps = [],
    result = [],
    blocked = false;
  const context = c.ctx
    .filter((x, k) => x.on && !(mode === 2 && k === 2))
    .map((x) => x.text)
    .join("\n");
  function add(title, input, output, t = 0, status = "完成") {
    if (blocked) return;
    const tin = t ? Math.ceil(input.length * 1.5) : 0;
    const tout = t ? Math.ceil(output.length * 1.5) : 0;
    t = tin + tout;
    if (used + t > c.budget) {
      blocked = true;
      steps.push({
        title: "预算不足",
        input,
        output: "下一次模拟调用将超出预算，停止运行。",
        t: 0,
        status: "阻断",
      });
      return;
    }
    used += t;
    steps.push({ title, input, output, t, tin, tout, status });
  }
  add("装配上下文", dates[i] + " · " + c.model, context);
  add(
    "工具 · 行情快照",
    "读取本地案例 · " + dates[i],
    mode === 2 || !c.ctx[2].on ? "未取得指数快照" : c.ctx[2].text,
    0,
    mode === 2 || !c.ctx[2].on ? "缺失" : "完成",
  );
  const missing = c.ctx.find((x) => !x.on);
  if (mode === 2 || missing) {
    add(
      "必需证据缺失",
      missing?.name || "行情快照",
      "缺少" +
        (missing?.name || "指数报价") +
        "，不能沿用旧结论。补齐资源后重新运行。",
      0,
      "阻断",
    );
    blocked = true;
  } else {
    let order = c.skills.map((_, k) => k);
    if (mode === 1) {
      order.shift();
      if (c.skills[0].required) {
        add(
          "前置检查未通过",
          "AI 尝试跳过指数环境分析",
          "拦截后续分析，要求补做指数检查。",
          0,
          "纠正",
        );
        order.unshift(0);
      }
    }
    for (const k of order) {
      let s = c.skills[k];
      if (!s.required) {
        add("按需 · " + s.name, "固定演示分支", "未调用，不生成对应结论。");
        continue;
      }
      add(
        s.name,
        c.goal +
          "\n" +
          context +
          "\n" +
          s.method +
          "\n" +
          result.map((r) => r.output).join("\n"),
        answers[i][k],
        1,
      );
      if (!blocked) result.push({ name: s.name, output: answers[i][k] });
    }
    add(
      "验收任务",
      c.skills
        .filter((s) => s.required)
        .map((s) => s.name)
        .join(" · "),
      "必需项已提交。仅核对完整性，历史材料缺口仍保留。",
    );
  }
  return {
    steps,
    result,
    blocked,
    used,
    model: c.model,
    mode,
    when: new Date().toLocaleString(),
    context,
  };
}
