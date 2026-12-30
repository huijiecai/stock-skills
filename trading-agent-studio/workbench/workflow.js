import { describeGroups } from "./rules.js";
export const modes = ["定时", "轮询", "事件", "手动"];
export const actions = {
  读取: "resource",
  写入: "resource",
  调用: "tool",
  参考: "doc",
  遵守: "policy",
};
export function schedule(c, t) {
  if (t.schedule) return t.schedule;
  const builtIn = c.origin === "节点交易 · 研究样例" && defaults[t.id];
  const [stage, mode, time] = builtIn || [
    "未分组",
    t.trigger === "手动" ? "手动" : "事件",
  ];
  return {
    stage,
    mode,
    time: time || "09:00",
    event: t.trigger,
    interval: t.id === "scan" ? 30 : 60,
    start: "09:30",
    end: "15:00",
    lunch: true,
    condition: builtIn && mode !== "事件" ? t.trigger : "",
  };
}
const defaults = {
  pre: ["盘前", "定时", "08:50"],
  scan: ["盘中", "轮询"],
  research: ["盘中", "事件"],
  live: ["盘中", "事件"],
  entry: ["盘中", "事件"],
  hold: ["盘中", "事件"],
  auditTask: ["盘后", "定时", "15:10"],
  post: ["盘后", "定时", "15:30"],
};
export function when(s) {
  return [s, ...(s.extra || [])].map(description).join(" 或 ");
}
function description(s) {
  return {
    定时: "交易日 " + s.time,
    事件: s.groups?.length ? describeGroups(s.groups) : s.event,
    轮询:
      s.start +
      "–" +
      s.end +
      " · 每 " +
      s.interval +
      " 秒" +
      (s.lunch ? " · 跳过午休" : ""),
    手动: "手动启动",
  }[s.mode];
}
export function scheduleError(s) {
  if (!s.stage.trim()) return "请填写工作阶段";
  for (const extra of s.extra || []) {
    const err = scheduleError({ ...extra, stage: s.stage });
    if (err) return err;
  }
  if (s.mode === "事件" && s.groups?.length) {
    if (
      s.groups.some(
        (g) =>
          !g.length ||
          g.some(
            (x) =>
              !x.field.trim() || x.limit === "" || !Number.isFinite(+x.limit),
          ),
      )
    )
      return "请补全组合条件的指标与阈值";
    return "";
  }
  if (s.mode === "定时" && !s.time) return "请选择执行时间";
  if (
    s.mode === "轮询" &&
    (!s.start ||
      !s.end ||
      s.start >= s.end ||
      !Number.isInteger(+s.interval) ||
      +s.interval < 1)
  )
    return "请设置有效的轮询时段和正整数秒数";
  if (s.mode === "事件" && !s.event.trim()) return "请填写触发事件";
  return "";
}
export const token = (label, name) => "@" + label + "「" + name + "」";
const pattern = /@(读取|写入|调用|参考|遵守)「([^」\n]*)」/gu;
export function mentions(body, parts) {
  return Array.from(body.matchAll(pattern), (match) => {
    const [text, action, name] = match;
    const matches = parts.filter(
      (x) => x.kind === actions[action] && x.name === name,
    );
    return {
      offset: match.index,
      text,
      action,
      key: action === "写入" ? "write" : "read",
      id: matches.length === 1 ? matches[0].id : null,
    };
  });
}
// Explicit instruction references and manually configured permissions share task edges.
export function bind(t, body, parts) {
  const before = mentions(t.body, parts),
    after = mentions(body, parts);
  const result = { ...t, body };
  for (const key of ["read", "write"]) {
    const ids = new Set(t[key]);
    for (const ref of before) if (ref.key === key) ids.delete(ref.id);
    for (const ref of after) if (ref.key === key && ref.id) ids.add(ref.id);
    result[key] = [...ids];
  }
  return result;
}
export function syncInstructions(prev, parts) {
  return parts.map((t) => {
    if (t.kind !== "task") return t;
    const old = prev.find((x) => x.id === t.id);
    if (!old) return t;
    if (t.body !== old.body)
      return bind({ ...t, body: old.body }, t.body, parts);
    const body = t.body.replace(pattern, (text, action, name) => {
      const item = prev.find(
        (x) => x.name === name && x.kind === actions[action],
      );
      const next = item && parts.find((x) => x.id === item.id);
      if (!next) return text;
      if (!t[action === "写入" ? "write" : "read"].includes(item.id))
        return next.name;
      return token(action, next.name);
    });
    return body === t.body ? t : { ...t, body };
  });
}
