export const signal = () => ({ field: "", op: "≥", limit: "", unit: "%" });
export function newRule(mode = "定时") {
  return {
    mode,
    time: "09:30",
    start: "09:30",
    end: "15:00",
    interval: 60,
    lunch: true,
    event: "",
    groups: [],
  };
}
export function describeGroups(groups) {
  return groups
    .map(
      (g) =>
        "(" +
        g
          .map((x) => x.field + " " + x.op + " " + x.limit + x.unit)
          .join(" 且 ") +
        ")",
    )
    .join(" 或 ");
}
export function matches(groups, values) {
  return groups.some(
    (g, i) =>
      g.length > 0 &&
      g.every(({ op, limit }, j) => {
        const val = values[i]?.[j];
        if (val == null || val === "" || limit === "" || !Number.isFinite(+val))
          return false;
        return op === "≥"
          ? +val >= +limit
          : op === "≤"
            ? +val <= +limit
            : op === ">"
              ? +val > +limit
              : +val < +limit;
      }),
  );
}
export function validation(t, parts) {
  for (const g of t.guards || []) {
    if (!g.requirement.trim()) return "请填写强制检查的要求";
    if (
      !g.source ||
      !t.read.includes(g.source) ||
      !parts.some(
        (x) =>
          x.id === g.source &&
          ["resource", "tool"].includes(x.kind) &&
          x.enabled !== false,
      )
    )
      return "请在指令中关联有效的检查证据，并在执行约束中选择来源";
  }
  if (
    t.dynamic?.enabled &&
    (!Number.isInteger(+t.dynamic.max) || +t.dynamic.max < 1)
  )
    return "临时关注数量上限必须为正整数";
  return "";
}
export function guardResult(guards, stage, evidence) {
  return guards
    .filter((g) => g.stage === "每次判断" || g.stage === stage)
    .map((g) => ({ ...g, pass: !!evidence[g.source] }));
}
export function example(c) {
  const find = (id) => c.parts.find((x) => x.id === id);
  if (
    c.origin !== "节点交易 · 研究样例" ||
    !["quotes", "breadth", "plan", "log", "repair", "market", "gate"].every(
      find,
    )
  )
    return null;
  const at = (label, id) => "@" + label + "「" + find(id).name + "」";
  const a = { ...signal(), field: "机器人板块 1 分钟涨幅", limit: "1" };
  return {
    id: crypto.randomUUID(),
    kind: "task",
    name: "盘中看盘",
    read: ["quotes", "breadth", "plan", "repair", "market", "gate"],
    write: ["log"],
    body: `1. ${at("读取", "market")}，对照 ${at("读取", "plan")} 明确今天要验证的问题。
2. ${at("调用", "quotes")} 检查指数和市场宽度，再 ${at("调用", "breadth")} 比较领涨股与固定组的反馈。
3. ${at("参考", "repair")}，检查是否只有核心走强。证据不足时继续等待，注明下次观察条件。
4. ${at("遵守", "gate")}，将判断、反证和待办 ${at("写入", "log")}。`,
    schedule: {
      ...newRule("轮询"),
      stage: "盘中",
      condition: "",
      extra: [
        {
          ...newRule("事件"),
          groups: [[a, { ...a, field: "固定组红盘比例", limit: "60" }]],
        },
      ],
    },
    dynamic: { enabled: true, modify: true, cancel: false, max: 3 },
    guards: [
      {
        stage: "每次判断",
        requirement: "检查指数和市场宽度",
        source: "quotes",
        failure: "要求补查",
      },
      {
        stage: "提交买入前",
        requirement: "核对固定组与核心表现",
        source: "breadth",
        failure: "阻止提交",
      },
    ],
  };
}
