export const rule = "指数企稳时，必须比较此前逆势方向在企稳前后的相对表现。";
export const examples = [
  "建立一个节点交易系统。指数下行时先记录逆势走强的方向，区分临时避险和持续走强。",
  "创建趋势观察系统，关注市场回暖后能否延续强势的方向。",
  "创建一个风险观察系统，记录板块在指数反弹时转弱的风险。",
];
export const scenarios = [
  "企稳后继续走强",
  "企稳后转弱",
  "全天未企稳",
  "企稳后报价缺失",
];
export function draft(prompt) {
  const title =
    prompt.match(/(?:叫作|叫做|名为|叫)[「“"]?([^，。\s」”"]{1,22})/)?.[1] ||
    (/风险观察/.test(prompt)
      ? "风险观察系统"
      : /趋势/.test(prompt)
        ? "趋势观察系统"
        : "节点交易系统");
  return {
    title,
    thought: prompt,
    task: "记录指数与观察方向的变化，区分事实和推测。证据不足时等待。",
    resource: "盘中观察记录",
    required: /必须.*(比较|复核|对比)/.test(prompt),
  };
}
export function time(m) {
  return m < 0
    ? "09:15"
    : m === 240
      ? "15:00"
      : new Date((570 + m) * 60000).toISOString().slice(11, 16);
}
export function quote(m, s) {
  if (m < 0) return null;
  const t = m / 18,
    idx =
      s === 2
        ? -0.3 - t * 0.65
        : m <= 8
          ? -0.3 - 0.084 * m
          : -0.972 + (m - 8) * 0.122;
  const price =
    m <= 3 ? 0.24 + m * 0.32 : 1.2 + (m - 3) * (s === 1 ? -0.115 : 0.14);
  return {
    时刻: time(m),
    指数: +(idx + 0.033 * Math.sin(m * 2)).toFixed(2),
    方向: s === 3 && m === 18 ? null : +(price + 0.08 * Math.sin(m)).toFixed(2),
  };
}
export function evaluate(config, before, now, trigger, provided) {
  if (!trigger) return { status: "未触发", note: "指数未企稳，无需执行比较。" };
  if (now.方向 == null || before.方向 == null)
    return { status: "缺数据", note: "缺少方向报价，停止验收，等待数据。" };
  const checked = provided || config.required;
  if (!checked)
    return {
      status: "遗漏",
      note: "只提交了指数企稳。任务通过，独立评价发现缺少前后比较。",
    };
  const edge = (q) => q.方向 - q.指数;
  const diff = edge(now) - edge(before);
  return {
    change: diff,
    status: provided ? "主动完成" : "拦截后补交",
    note:
      "相对指数从 " +
      edge(before).toFixed(2) +
      " 变为 " +
      edge(now).toFixed(2) +
      " 个百分点。" +
      (Math.abs(diff) < 0.1
        ? "变化不明显，保留未知。"
        : diff > 0
          ? "相对表现增强，继续观察。"
          : "相对表现减弱，保留避险解释。"),
  };
}
export function review(v, s, m, provided = false) {
  const data = Array.from({ length: Math.min(m, 18) + 1 }, (_, j) =>
    quote(j, s),
  );
  const request = {
    思想: v.thought,
    任务: v.task,
    资源: v.resource,
    验收: v.required ? rule : "提交观察即可",
    当时可见行情: data,
  };
  let verdict = {
    status: "等待",
    note:
      m < 0
        ? "缺少昨日正式预案。仅允许观察。"
        : m < 3
          ? "记录开盘数据，等待异动。"
          : "机器人逆势走强，暂不排除避险。等待指数企稳。",
  };
  if (m === 18 && s === 2)
    verdict = {
      status: "等待",
      note: "指数仍未企稳。下一事件将跳到收盘检查。",
    };
  if ((m === 18 && s !== 2) || m === 240)
    verdict = evaluate(v, data[3], data.at(-1), s !== 2, provided);
  return { ...verdict, request };
}
// Fictional three-month fixture, one independent observation per week.
export function report(v) {
  const returns = [3, -2, -1, 2.4, -1.5, 4, -2.2, -3, 1.5, 2, -0.8, 3];
  let cash = 100000,
    peak = cash,
    dd = 0;
  const rows = returns.map((pct, k) => {
    const weak = [2, 5, 7, 10].includes(k),
      s = weak ? 1 : 0;
    const check = evaluate(v, quote(3, s), quote(18, s), true, false);
    const skip = Boolean(v.skip && check.change < -0.1);
    const pnl = skip ? 0 : Math.round((20000 * (pct - 0.2)) / 100);
    cash += pnl;
    peak = Math.max(peak, cash);
    dd = Math.max(dd, 1 - cash / peak);
    return { week: k + 1, pct, pnl, cash, skip, check };
  });
  return { rows, cash, dd };
}
