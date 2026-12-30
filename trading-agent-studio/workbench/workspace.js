import { system, upgrade } from "./systems.js";
import { examples } from "./engine.js";
export const questions = "指数企稳后，是否重新检查了先前逆势走强的机器人方向？";
export const HISTORY = 6;
export function workspace(state) {
  const items = (state?.items || []).map((it) => ({
    ...it,
    c: upgrade(it.c),
    ...(it.undo ? { undo: upgrade(it.undo) } : {}),
    vs: it.vs.map(upgrade),
  }));
  if (state?.nodeHome) return { ...state, items };
  // Only migrate once. Existing definitions, experimental results and snapshots stay recoverable.
  let idx = items.findIndex(
    (it) =>
      !it.archived &&
      it.c.origin === "节点交易 · 研究样例" &&
      it.c.title === "节点交易系统",
  );
  if (idx < 0)
    idx = items.findIndex(
      (it) => !it.archived && it.c.origin === "节点交易 · 研究样例",
    );
  if (idx < 0)
    idx =
      items.push({
        c: system(examples[0]),
        vs: [],
        m: -1,
        s: 0,
        q: questions,
        results: [],
        chat: [
          "节点交易系统",
          "从判断方法查看规则，或在「案例回放」逐步核对机器人方向的历史表现。",
        ],
      }) - 1;
  return {
    nodeHome: true,
    items: items.map((it, i) => (i === idx ? it : { ...it, archived: true })),
    idx,
    page: state?.page === 2 ? HISTORY : 0,
  };
}
