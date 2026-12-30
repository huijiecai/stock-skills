import { GuardEditor, ScheduleRules, Preview } from "./RuleEditor";
import { validation } from "./rules";
import React, { useEffect, useRef, useState } from "react";
import { AtSign, X, Check, Clock, ArrowRight } from "lucide-react";
import {
  actions,
  bind,
  mentions,
  schedule,
  scheduleError,
  token,
  when,
} from "./workflow.js";
import { context } from "./dependencies";
export default function TaskDialog({ c, t, close, commit, initial }) {
  const modal = useRef(null),
    area = useRef(null);
  const [section, route] = useState(initial || "任务指令"),
    [name, rename] = useState(t.name),
    [body, write] = useState(t.body),
    [s, set] = useState(() => schedule(c, t));
  const [dynamic, allow] = useState(
    t.dynamic || { enabled: false, modify: false, cancel: false, max: 3 },
  );
  const [guards, setGuards] = useState(t.guards || []);
  const [picker, open] = useState(null),
    [action, choose] = useState("读取"),
    [q, search] = useState(""),
    [error, warn] = useState("");
  useEffect(() => warn(""), [s, name, body, guards, dynamic]);
  const patch = (change) => set({ ...s, ...change });
  useEffect(() => {
    modal.current.showModal();
  }, []);
  const refs = mentions(body, c.parts);
  const draft = { ...bind(t, body, c.parts), dynamic, guards };
  const list = c.parts.filter(
    (x) =>
      x.kind === actions[action] &&
      x.name.trim() &&
      x.enabled !== false &&
      x.name.includes(q.trim()),
  );
  function start(pos, end) {
    open([pos, end]);
    search("");
    choose("读取");
  }
  function insert(x) {
    const text = token(action, x.name),
      [start, end] = picker;
    write(body.slice(0, start) + text + body.slice(end));
    open(null);
    requestAnimationFrame(() => {
      area.current.focus();
      area.current.setSelectionRange(start + text.length, start + text.length);
    });
  }
  function save() {
    const err = !name.trim()
      ? "请填写任务名称"
      : c.parts.some(
            (x) => x.kind === "task" && x.id !== t.id && x.name === name.trim(),
          )
        ? "已有同名任务"
        : !body.trim()
          ? "请填写任务指令"
          : scheduleError(s) ||
            validation(draft, c.parts) ||
            (mentions(body, c.parts).some((r) => !r.id)
              ? "请检查指令中的失效引用"
              : "");
    if (err) {
      open(null);
      route(
        err === scheduleError(s)
          ? "调度与触发"
          : err === validation(draft, c.parts)
            ? "执行约束"
            : "任务指令",
      );
      warn(err);
      return;
    }
    commit({
      ...draft,
      name: name.trim(),
      schedule: { ...s, stage: s.stage.trim() },
      trigger: when(s),
    });
  }
  return (
    <dialog
      ref={modal}
      className="taskDialog"
      aria-label="配置任务"
      onCancel={(e) => {
        e.preventDefault();
        picker ? open(null) : close();
      }}
    >
      <div className="flex">
        <b>{t.name || "新建任务"}</b>
        <span />
        <button onClick={close} title="关闭配置">
          <X />
        </button>
      </div>
      <div className="tabs">
        {["任务指令", "调度与触发", "执行约束", "上下文与依赖"].map((x) => (
          <button
            key={x}
            className={x === section ? "selected" : ""}
            onClick={() => {
              open(null);
              route(x);
            }}
          >
            {x}
          </button>
        ))}
      </div>
      <div className="taskContent" key={section}>
        {section === "任务指令" ? (
          <>
            <label>
              任务名称
              <input value={name} onChange={(e) => rename(e.target.value)} />
            </label>
            <div className="flex">
              <b>执行指令</b>
              <span />
              <button
                onClick={() =>
                  start(area.current.selectionStart, area.current.selectionEnd)
                }
              >
                <AtSign />
                插入引用
              </button>
            </div>
            <div className="commandArea">
              <textarea
                ref={area}
                aria-label="执行指令"
                value={body}
                placeholder="说明要解决的问题。输入 @ 引用资料、工具、方法或约束。"
                onKeyDown={(e) => {
                  if (e.key === "@" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    start(e.target.selectionStart, e.target.selectionEnd);
                  }
                }}
                onChange={(e) => {
                  const next = e.target.value,
                    i = e.target.selectionStart;
                  if (next[i - 1] === "@" && next.length === body.length + 1)
                    start(i - 1, i - 1);
                  else write(next);
                }}
              />
              {picker && (
                <div className="mentionMenu">
                  <div className="flex">
                    {Object.keys(actions).map((a) => (
                      <button
                        key={a}
                        className={a === action ? "selected" : ""}
                        onClick={() => {
                          choose(a);
                          search("");
                        }}
                      >
                        {a}
                      </button>
                    ))}
                    <span />
                    <button onClick={() => open(null)} title="关闭引用">
                      <X />
                    </button>
                  </div>
                  <input
                    autoFocus
                    placeholder={
                      "搜索" +
                      {
                        读取: "输入资源",
                        写入: "输出资源",
                        调用: "工具",
                        参考: "判断方法",
                        遵守: "执行约束",
                      }[action]
                    }
                    value={q}
                    onChange={(e) => search(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.nativeEvent.isComposing &&
                        list.length
                      )
                        insert(list[0]);
                    }}
                  />
                  <div>
                    {list.map((x) => (
                      <button key={x.id} onClick={() => insert(x)}>
                        {x.name}
                        <span />
                        <small>{x.mode}</small>
                      </button>
                    ))}
                    {!list.length && <small>没有匹配的可用对象</small>}
                  </div>
                </div>
              )}
            </div>
            <small>
              输入 @
              插入引用。保存时同步更新读写关系和授权。移除指令中的最后一处引用会解除对应的直接关联。
            </small>
            {refs.length > 0 && (
              <div className="inlineRefs">
                {refs.map(({ action, id, text, offset: pos }, i) => {
                  const obj = c.parts.find((x) => x.id === id);
                  return (
                    <button
                      key={i}
                      className={id ? "" : "invalidRef"}
                      title={obj?.body || "未解析的引用"}
                      onClick={() => {
                        area.current.focus();
                        area.current.setSelectionRange(pos, pos + text.length);
                      }}
                    >
                      {obj ? action + " · " + obj.name : "检查 " + text}
                    </button>
                  );
                })}
              </div>
            )}
            <details className="quickRefs">
              <summary>已关联的资料和能力 · 点击插入指令</summary>
              <div>
                {["read", "write"].flatMap((k) =>
                  draft[k].map((id) => {
                    const x = c.parts.find((x) => x.id === id);
                    if (!x || x.enabled === false) return null;
                    const label =
                      k === "write"
                        ? "写入"
                        : Object.keys(actions).find(
                            (a) => actions[a] === x.kind,
                          );
                    if (!label) return null;
                    const text = token(label, x.name);
                    return (
                      <button
                        key={k + id}
                        title={x.body}
                        onClick={() => {
                          const { selectionStart: a, selectionEnd: b } =
                            area.current;
                          write(body.slice(0, a) + text + body.slice(b));
                          requestAnimationFrame(() => {
                            area.current.focus();
                            area.current.setSelectionRange(
                              a + text.length,
                              a + text.length,
                            );
                          });
                        }}
                      >
                        {label} · {x.name}
                      </button>
                    );
                  }),
                )}
              </div>
            </details>
            <button
              className="scheduleShortcut"
              onClick={() => route("调度与触发")}
            >
              <Clock />
              {s.stage} · {s.mode} · {when(s)}
              <span />
              <ArrowRight />
            </button>
          </>
        ) : section === "调度与触发" ? (
          <>
            <label>
              工作阶段
              <input
                list="stage-options"
                value={s.stage}
                onChange={(e) => patch({ stage: e.target.value })}
              />
            </label>
            <datalist id="stage-options">
              {[
                ...new Set(
                  c.parts
                    .filter((x) => x.kind === "task")
                    .map((x) => schedule(c, x).stage),
                ),
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </datalist>
            <ScheduleRules s={s} set={set} />
            <label>
              执行前提（选填）
              <input
                value={s.condition}
                onChange={(e) => patch({ condition: e.target.value })}
                placeholder="例如，存在尚待验证的修复预期"
              />
            </label>
            <small>
              阶段只用于分组。当前原型保存调度配置，尚未接入自动执行。
            </small>
          </>
        ) : section === "执行约束" ? (
          <GuardEditor
            c={c}
            draft={draft}
            dynamic={dynamic}
            allow={allow}
            guards={guards}
            set={setGuards}
          />
        ) : (
          <>
            <Preview
              c={c}
              draft={draft}
              s={s}
              dynamic={dynamic}
              guards={guards}
            />
            <p>
              包含全局继承、直接配置和本次指令引用。保存前可在这里检查变化。
            </p>
            {context(c, draft).map(([key, items]) => (
              <div className="refSummary" key={key}>
                <b>{key}</b>
                {items.map((x) => (
                  <details key={x.id}>
                    <summary>{x.name}</summary>
                    <p>{x.body}</p>
                  </details>
                ))}
              </div>
            ))}
            {!draft.write.length && (
              <small>尚未关联输出资源，冻结前需补充。</small>
            )}
          </>
        )}
      </div>
      <div className="flex taskFoot">
        <small role="alert">{error}</small>
        <span />
        <button onClick={close}>取消</button>
        <button className="primary" onClick={save}>
          <Check />
          保存任务
        </button>
      </div>
    </dialog>
  );
}
