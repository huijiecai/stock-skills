import { validation } from "./rules.js";
import { syncInstructions, mentions, scheduleError } from "./workflow.js";
import { nodeTemplate } from "./nodeTemplate.js";
import { draft, examples } from "./engine.js";
export const groups = {
  doc: "判断方法",
  study: "研究笔记",
  resource: "资源流转",
  task: "工作任务",
  tool: "工具授权",
  policy: "执行约束",
};
export const modes = ["文档", "快照", "集合", "追加日志"];
export const V0 =
  "依据 V0 预期驱动体系，围绕催化研究、盘面确认与账户风险管理组织交易。";
export function object(kind, id, name, body = "", extra = {}) {
  return {
    kind,
    id,
    name,
    body,
    ...{
      task: { trigger: "手动", read: [], write: [] },
      resource: { mode: "集合" },
      tool: { enabled: true },
    }[kind],
    ...extra,
  };
}
export function system(prompt, legacy = false) {
  const old = prompt === V0 || /预期驱动|V0/i.test(prompt);
  const c = prompt
    ? draft(prompt)
    : { ...draft(""), title: "未命名系统", thought: "", task: "" };
  const list = [];
  const add = (...args) => list.push(object(...args));
  const doc = (id, name, body) => add("doc", id, name, body);
  const res = (id, name, mode, body) =>
    add("resource", id, name, body, { mode });
  const task = (id, name, trigger, body, read, write) =>
    add("task", id, name, body, {
      trigger,
      read: read.split(" "),
      write: write.split(" "),
    });
  const full = !legacy && prompt === examples[0];
  if (prompt) {
    if (!full) {
      doc(
        "base",
        old ? "预期驱动框架" : "市场第一性原理",
        old
          ? "# 预期研究\n方向或事件需要可核验的催化。区分产业逻辑是否有效、资金是否确认、个股能否参与。\n\n# 账户排序\n机会并发时先比较风险暴露与可执行性，记录放弃原因。"
          : "# 市场需求\n价格变化可能来自新增需求或供给减少。观察参与者在不同价格下的真实反馈。\n\n# 反证\n已有参与者盈利不代表新参与者有同样机会。",
      );
      doc(
        "method",
        old ? "八维催化扫描" : "节点识别方法",
        old
          ? "# 盘前覆盖\n- 外围市场\n- 晚间公告\n- 个股业绩\n- 产业链上下游\n- 行业事件与政策\n- 监管动态\n- 公司行为\n- 持仓与观察股专项\n\n逐项记录来源及可见时间，缺失单列。"
          : "# 需要重新选择的时刻\n先还原市场此前持续奖励的行为。再识别挑战它的新证据。\n\n- 比较原主线与新方向\n- 检查普通轮动、普涨和避险解释\n- 同一次分歧延用原事件编号",
      );
      doc(
        "risk",
        "持仓与退出",
        old
          ? "# 两个出口\n分别核对原预期失效和交易确认失败。用方向固定池和多时点承接证据复查。\n\n同一信号只能消费一次。"
          : "# 复核持仓\n逐项核对原始买入理由和新增反证。升级预期时保留原有判断，记录新证据。",
      );
      doc(
        "review",
        "复盘方法",
        old
          ? "检查快扫覆盖、深析响应与逐笔账本。区分合规亏损和违规盈利。"
          : "分别列出奖励、惩罚、主线、规律变化和待验证的问题。记录方向持续性和实际参与者的反馈。",
      );
    }
    res(
      "market",
      "市场认知",
      "快照",
      "交易日、市场环境、主线假设、反例、未解决问题",
    );
    res(
      "active",
      "活跃预期",
      "集合",
      "对象、原始依据、触发条件、反证、期限、验证状态",
    );
    res(
      "plan",
      "每日预案",
      "快照",
      "可见时间、场景、观察对象、等待条件、放弃条件",
    );
    res(
      "pool",
      old ? "固定受益池" : "核心观察池",
      "集合",
      "方向、股票代码、纳入时间、依据、有效期",
    );
    res(
      "ledger",
      old ? "信号账本" : "节点跟踪",
      "追加日志",
      old
        ? "信号编号、日期、方向、证据指纹、消费状态"
        : "事件编号、原有共识、触发证据、后续反馈",
    );
    res("close", "每日复盘", "文档", "交易日、数据覆盖、已验证判断、次日问题");
    res(
      "positions",
      "持仓复核记录",
      "追加日志",
      "标的、原买入逻辑、退出条件、处置和依据",
    );
    for (const [id, name, body] of [
      ["quotes", "指数与市场行情", "读取当时可见的指数、市场宽度和成交额"],
      ["breadth", "方向与个股快照", "按指定名单返回有效报价、涨跌和缺失率"],
      ["account", "账户只读查询", "读取可用资金、持仓和成交回报"],
      ["history", "历史记录查询", "只查询时钟允许的历史资源"],
    ])
      add("tool", id, name, body);
    add(
      "policy",
      "coverage",
      "数据完整性",
      "每次查询记录时点与覆盖率。缺少必要报价时标注缺口并暂停依赖该数据的结论。",
    );
    add(
      "policy",
      "each",
      "逐项检查",
      "所有持仓与到期预期都要明确记录处理状态，未触发与失败分开记录。",
    );
    if (full) {
      res(
        "log",
        c.resource,
        "追加日志",
        "事件编号、时点、指数与市场分布、固定组红盘数和中位数、核心、竞争组、证据缺口与下次观察条件。",
      );
      return nodeTemplate({ doc, res, task, add, list, c });
    }
    if (old)
      add(
        "policy",
        "unique",
        "信号去重",
        "按日期和证据指纹查重。消费前核对执行回执，禁止重复减仓。",
      );
    task(
      "pre",
      "盘前分析",
      "交易日 08:50",
      old
        ? "逐项扫描八维催化，交叉检查活跃预期和昨日逐股归因，列出尚未验证的方向。"
        : "核对昨日判断和隔夜增量，形成指数强弱两种情景。",
      "method market close active quotes coverage",
      "plan",
    );
    task(
      "research",
      old ? "预期研究" : "主线与节点分析",
      "方向异动",
      old
        ? "Mode A 建档，Mode B 跟踪。维护固定受益池和预期更新记录。"
        : "比较分歧前后核心、低位扩散和竞争方向，允许未知。",
      "method base market breadth history",
      "active pool" + (old ? "" : " ledger"),
    );
    task(
      "scan",
      "市场快扫",
      "盘中周期",
      "扫描指数、持仓、全市场异动与板块，检查覆盖后再产生深析待办。",
      "quotes breadth account coverage",
      "log",
    );
    task(
      "live",
      "盘中异常深析",
      "观察事项触发",
      old
        ? "核对具体预期、固定池联动与领导股，再做账户级机会排序。"
        : "检查指数企稳前后的相对表现，并记录替代解释与下一次观察条件。",
      "plan log pool breadth quotes base coverage",
      "log",
    );
    task(
      "hold",
      "持仓检查",
      "持仓异动",
      "逐只核对退出依据、风险暴露和新证据，记录等待或放弃的理由。",
      "risk active ledger account each" + (old ? " unique" : ""),
      "positions" + (old ? " ledger" : ""),
    );
    task(
      "post",
      "盘后复盘",
      "交易日 15:30",
      "验证到期预期，逐股复查市场反馈，保留数据缺口与次日问题。",
      "review log active positions quotes each",
      "market close",
    );
  }
  if (prompt || legacy)
    res(
      "log",
      c.resource,
      "追加日志",
      "时间、对象、当前证据、反例、决定、后续观察条件",
    );
  if (legacy) task("live", "盘中异常深析", "手动", "", "log", "log");
  return {
    ...c,
    title: old ? "预期驱动交易系统" : c.title,
    description: "",
    origin: old ? "V0 方法节选" : prompt ? "节点方法模板" : "空白创建",
    parts: list,
    resource: prompt || legacy ? c.resource : "",
    task: list.find((x) => x.id === "live")?.body ?? "",
    global: prompt ? ["base"] : [],
  };
}
export function update(c, patch) {
  const next = { ...c, ...patch };
  if (next.parts) {
    next.parts = next.parts.map((x) =>
      x.id === "live" && "task" in patch
        ? { ...x, body: patch.task }
        : x.id === "log" && "resource" in patch
          ? { ...x, name: patch.resource }
          : x,
    );
    next.parts = syncInstructions(c.parts, next.parts);
    next.task = next.parts.find((x) => x.id === "live")?.body ?? "";
    next.resource = next.parts.find((x) => x.id === "log")?.name ?? "";
  }
  return next;
}
export function upgrade(c) {
  if (!c || c.parts) return c;
  const base = system("", true);
  return update({ ...base, origin: "旧版草稿" }, c);
}
export function references(c, id) {
  return c.parts.filter(
    (p) => p.kind === "task" && [...p.read, ...p.write].includes(id),
  );
}
export function check(c) {
  const errors = [],
    names = new Set();
  if (!c.title.trim() || !c.thought.trim())
    errors.push("补齐系统名称与交易思想");
  if (!c.parts.some((x) => x.kind === "task"))
    errors.push("请新增工作任务并关联输出资源");
  const ids = new Set(c.parts.map((p) => p.id));
  if (ids.size !== c.parts.length) errors.push("对象编号重复，请检查引用");
  for (const id of c.global)
    if (
      !c.parts.some(
        (x) => x.id === id && ["doc", "resource", "policy"].includes(x.kind),
      )
    )
      errors.push("全局上下文引用无效");
  for (const p of c.parts) {
    const label = p.kind + p.name.trim();
    if (names.has(label)) errors.push("同类对象重名 · " + p.name);
    names.add(label);
    if (
      p.kind === "study" &&
      (c.global.includes(p.id) || references(c, p.id).length)
    )
      errors.push(p.name + " 研究笔记不能作为任务输入");
    if (!p.name.trim() || !p.body.trim())
      errors.push((p.name || groups[p.kind]) + " 缺少名称或内容");
    if (p.kind === "task") {
      if (validation(p, c.parts))
        errors.push(p.name + " · " + validation(p, c.parts));
      if (p.schedule && scheduleError(p.schedule))
        errors.push(p.name + " · " + scheduleError(p.schedule));
      if (
        mentions(p.body, c.parts).some(
          (ref) => !ref.id || !p[ref.key].includes(ref.id),
        )
      )
        errors.push(p.name + " 的指令引用无效");
    }
    if (p.kind === "task" && (!p.trigger.trim() || !p.write.length))
      errors.push(p.name + " 缺少触发或输出");
    if (
      [...(p.read || []), ...(p.write || []), ...(p.related || [])].some(
        (k) => !ids.has(k),
      )
    )
      errors.push(p.name + " 存在失效引用");
    if (p.kind === "tool" && !p.enabled && references(c, p.id).length)
      errors.push(p.name + " 已禁用但仍被引用");
  }
  return errors;
}

// Older local samples have no purpose field. Use matching template copy only
// for display so opening them cannot rewrite a draft or a frozen version.
let sample;
export function resourcePurpose(c, p) {
  if (p.purpose !== undefined) return p.purpose;
  if (c.origin !== "节点交易 · 研究样例") return "";
  sample ??= system(examples[0]);
  return (
    sample.parts.find(
      (x) =>
        x.kind === "resource" &&
        x.id === p.id &&
        x.name === p.name &&
        x.body === p.body,
    )?.purpose || ""
  );
}
