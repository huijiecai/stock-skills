// Follow resource dependencies, including feedback into the next trading day.
// The graph describes possible information flow, never a guaranteed execution.
export function trace(config, id) {
  const tasks = config.parts.filter((x) => x.kind === "task");
  const resourceIds = new Set(
    config.parts.filter((x) => x.kind === "resource").map((x) => x.id),
  );
  const reads = (t, key) => config.global.includes(key) || t.read.includes(key);
  const writers = tasks.filter((t) => t.write.includes(id));
  const direct = tasks.filter((t) => reads(t, id));
  const source = tasks.find((t) => t.id === id);
  const seen = new Set(source ? [source] : direct);
  const queue = [...seen],
    downstream = [];
  for (const current of queue) {
    for (const key of current.write) {
      if (!resourceIds.has(key)) continue;
      for (const next of tasks) {
        if (seen.has(next) || !reads(next, key)) continue;
        seen.add(next);
        queue.push(next);
        downstream.push({ task: next, via: key, from: current.id });
      }
    }
  }
  return { writers, direct, downstream };
}
export function context(config, task) {
  const pick = (ids) =>
    config.parts.filter((x) => x.kind !== "study" && ids.includes(x.id));
  const local = pick(task.read.filter((id) => !config.global.includes(id)));
  return [
    ["全局继承", pick(config.global)],
    ["判断方法", local.filter((x) => x.kind === "doc")],
    ["读取记录", local.filter((x) => x.kind === "resource")],
    ["可用工具", local.filter((x) => x.kind === "tool" && x.enabled)],
    ["已禁用", local.filter((x) => x.kind === "tool" && !x.enabled)],
    ["执行约束", local.filter((x) => x.kind === "policy")],
    ["写入记录", pick(task.write)],
  ].filter(([, items]) => items.length);
}

// Reading and writing are independent edges. Global reads stay inherited.
export function setAccess(c, id, taskId, edge, enabled) {
  if (
    !["read", "write"].includes(edge) ||
    !c.parts.some((x) => x.kind === "resource" && x.id === id)
  )
    throw Error("无效的资源或读写方式");
  if (edge === "read" && c.global.includes(id))
    throw Error("请先修改全局上下文");
  return c.parts.map((t) => {
    if (t.id !== taskId || t.kind !== "task") return t;
    const ids = new Set(t[edge]);
    if (enabled) ids.add(id);
    else ids.delete(id);
    return { ...t, [edge]: [...ids] };
  });
}
