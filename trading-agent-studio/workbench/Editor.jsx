import Stages from "./Stages";
import TaskDialog from "./TaskDialog";
import { schedule, when } from "./workflow.js";
import { Resource, Catalog, Methods } from "./Operations";
import { Writing } from "./Writing";
import React, { useState, useEffect } from "react";
import {
  Plus,
  Copy,
  Archive,
  ArchiveRestore,
  Search,
  ChevronRight,
  RotateCcw,
  Trash2,
  Layers,
  ArrowRight,
  BookOpen,
  Database,
  ListChecks,
  ShieldCheck,
  Wrench,
  Settings2,
  FileText,
  GitBranch,
} from "lucide-react";
import {
  resourcePurpose,
  groups,
  modes,
  object,
  references,
  check,
} from "./systems";
import { rule } from "./engine";
import { Links, Guide, Flow, Impact, TaskInputs } from "./Guide";
import Relations from "./Relations";
import "./editor.css";
const icons = {
  doc: BookOpen,
  study: FileText,
  resource: Database,
  task: ListChecks,
  policy: ShieldCheck,
  tool: Wrench,
};
export function Library({ items, create, open, archive, copy }) {
  const [q, search] = useState(""),
    [filter, choose] = useState("全部");
  const list = items
    .map((a, k) => ({
      ...a,
      k,
      status: a.archived
        ? "已归档"
        : JSON.stringify(a.c) === JSON.stringify(a.vs.at(-1))
          ? "已冻结"
          : "草稿",
    }))
    .filter((a) => (filter === "全部" ? !a.archived : a.status === filter))
    .filter((a) => a.c.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="home">
      <div className="flex wrap">
        <h2>交易系统</h2>
        <span />
        <button className="primary" onClick={() => create("")}>
          <Plus />
          空白系统
        </button>
      </div>
      <div className="flex wrap filters">
        {["全部", "草稿", "已冻结", "已归档"].map((f) => (
          <button
            key={f}
            className={filter === f ? "selected" : ""}
            onClick={() => choose(f)}
          >
            {f}
          </button>
        ))}
        <span />
        <input
          type="search"
          placeholder="搜索系统名称"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {!list.length && <div className="empty">当前没有匹配的系统</div>}
      {list.map(({ k, c, vs, status, archived, results }) => (
        <div className="box sys" key={k}>
          <div className="flex wrap">
            <Layers />
            <b>{c.title || "未命名系统"}</b>
            <em>{status}</em>
            <small>{vs.length} 个版本</small>
          </div>
          <p>{c.description || c.thought || "尚未填写交易思想"}</p>
          <div className="flex wrap">
            <small>
              {c.parts.filter((p) => p.kind === "task").length} 项任务 ·{" "}
              {c.parts.filter((p) => p.kind === "resource").length} 种资源 ·{" "}
              {results.length} 次合成测试
            </small>
            <span />
            <button onClick={() => copy(k)}>
              <Copy />
              复制
            </button>
            <button
              onClick={() => {
                archive(k);
                if (archived) choose("全部");
              }}
            >
              {archived ? <ArchiveRestore /> : <Archive />}
              {archived ? "恢复" : "归档"}
            </button>
            {!archived && (
              <button className="primary" onClick={() => open(k)}>
                编辑
                <ArrowRight />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
function Field({ name, value, set, long = false }) {
  return (
    <label>
      {name}
      {long ? (
        <textarea value={value} onChange={(e) => set(e.target.value)} />
      ) : (
        <input value={value} onChange={(e) => set(e.target.value)} />
      )}
    </label>
  );
}
function Choices({ title, options, ids, set }) {
  return (
    <details open>
      <summary>
        {title} · {ids.length}
      </summary>
      <div className="opts">
        {options.map((p) => (
          <label className="check" key={p.id}>
            <input
              type="checkbox"
              checked={ids.includes(p.id)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...ids, p.id]
                    : ids.filter((id) => id !== p.id),
                )
              }
            />
            {p.name}
          </label>
        ))}
      </div>
      {!options.length && <small>从左侧添加后可选</small>}
    </details>
  );
}
export function Editor({
  a,
  save,
  change,
  notify,
  freeze,
  go,
  dirty,
  tab,
  selectTab,
  focus,
  select,
}) {
  const { c, vs } = a,
    v = vs.at(-1),
    parts = c.parts,
    p = parts.find((x) => x.id === focus),
    errors = check(c);
  const hasGuide = parts.some((x) => x.kind === "task");
  const [editObject, setEditObject] = useState(false);
  const [filters, setFilters] = useState({ mode: "", q: "", role: "" });
  const [trail, remember] = useState([]);
  const [diagram, setDiagram] = useState(true);
  const [editing, configure] = useState(null);
  const [active, pick] = useState(null);
  function edit(t, initial) {
    pick(t.id);
    configure({ t, initial });
  }
  function graph(id) {
    pick(id);
    setDiagram(true);
    selectTab(2);
  }
  function newTask() {
    edit(object("task", crypto.randomUUID(), ""));
  }
  const [query, search] = useState("");
  const [preview, toggle] = useState(false);
  const [checked, checking] = useState(false),
    [confirm, remove] = useState(null);
  useEffect(() => {
    if (!query && tab === 0)
      document
        .querySelector(".tree .selected")
        ?.scrollIntoView({ block: "nearest" });
  }, [focus, query, tab]);
  function show(id, back = false) {
    if (!back)
      remember(
        id === "overview" ||
          groups[id] ||
          (!p && focus !== "resource" && focus !== "doc")
          ? []
          : [...trail, focus].slice(-12),
      );
    setEditObject(!parts.some((x) => x.id === id));

    search("");
    toggle(parts.some((x) => x.id === id && ["study", "doc"].includes(x.kind)));
    select(id);
    selectTab(0);
    remove(null);
  }
  function set(field, value) {
    change({
      parts: parts.map((x) => (x === p ? { ...x, [field]: value } : x)),
    });
  }
  function add(kind, source) {
    const reserved = { resource: "log", task: "live" }[kind];
    const id =
      reserved && !parts.some((p) => p.id === reserved)
        ? reserved
        : crypto.randomUUID();
    const root = source
      ? source.name + " · 副本"
      : "新" + (kind === "resource" ? "资源" : groups[kind]);
    let name = root,
      j = 1;
    while (parts.some((x) => x.kind === kind && x.name === name))
      name = root + " " + ++j;
    const fresh = source ? { ...source, id, name } : object(kind, id, name);
    change({ parts: [...parts, fresh] });
    show(id);
  }
  const refs = p ? references(c, p.id) : [];
  const studies = parts.filter(
    (x) => x.kind === "study" && x.related?.includes(p?.id),
  );

  const global = p && c.global.includes(p.id);
  const nav = (id, label, I) => (
    <button
      key={id}
      className={
        tab === 0 &&
        (focus === id ||
          (!query &&
            (p?.kind === id ||
              (p?.kind === "task" && id === "overview" && hasGuide))))
          ? "selected"
          : ""
      }
      onClick={() => show(id)}
      title={label}
    >
      <I />
      {label || "未命名"}
    </button>
  );
  return (
    <div className="studio">
      {editing && (
        <TaskDialog
          c={c}
          t={editing.t}
          initial={editing.initial}
          close={() => configure(null)}
          commit={(next) => {
            change({
              parts: parts.some((x) => x.id === next.id)
                ? parts.map((x) => (x.id === next.id ? next : x))
                : [...parts, next],
            });
            configure(null);
            notify("任务已保存到草稿");
          }}
        />
      )}
      <div className="flex wrap editorHead">
        <button onClick={() => go(5)}>系统列表</button>
        <ChevronRight />
        <b>{c.title || "未命名系统"}</b>
        <span />
        {a.undo && (
          <button
            onClick={() => {
              save({ c: a.undo, undo: null });
              show("overview");
            }}
          >
            <RotateCcw />
            撤销
          </button>
        )}
        <button
          className="primary"
          onClick={() => {
            if (errors.length) {
              show("overview");
              checking(true);
              notify(errors[0]);
              return;
            }
            dirty ? freeze() : go(2);
          }}
        >
          {dirty
            ? "冻结 v" + (vs.length + 1) + " 并做合成测试"
            : "合成规则测试"}
          <ArrowRight />
        </button>
      </div>
      <div className="tabs">
        {[
          [3, "阶段视图"],
          [2, "关系画布"],
          [0, "系统设计"],
          [1, "版本记录"],
        ].map(([k, t]) => (
          <button
            key={k}
            className={tab === k ? "selected" : ""}
            onClick={() => {
              if (k === 2) {
                if (tab === 0 && p) pick(p.id);
                setDiagram(true);
              }
              selectTab(k);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 3 ? (
        <Stages c={c} edit={edit} graph={graph} active={active} add={newTask} />
      ) : tab === 2 ? (
        <>
          <div
            className="flex wrap"
            style={{ padding: "10px 20px", background: "white" }}
          >
            <button
              className={!diagram ? "selected" : ""}
              onClick={() => setDiagram(false)}
            >
              任务与信息流
            </button>
            <button
              className={diagram ? "selected" : ""}
              onClick={() => setDiagram(true)}
            >
              读写画布
            </button>
          </div>
          {diagram ? (
            <Relations
              config={c}
              active={active}
              pick={pick}
              edit={edit}
              show={show}
            />
          ) : (
            <Flow c={c} show={show} initial={active || focus} />
          )}
        </>
      ) : tab === 1 ? (
        <div className="box">
          {!vs.length && "冻结后可查看历史版本。"}
          {[...vs].reverse().map((x) => (
            <details key={x.id}>
              <summary>
                v{x.id} · {x.title}
              </summary>
              <p>与当前草稿的差异</p>
              {[...new Set([...Object.keys(x), ...Object.keys(c)])]
                .filter(
                  (k) =>
                    k !== "id" &&
                    k !== "parts" &&
                    JSON.stringify(x[k]) !== JSON.stringify(c[k]),
                )
                .map((k) => (
                  <p key={k}>
                    {k}　{String(x[k])} → {String(c[k])}
                  </p>
                ))}
              {[...new Set([...x.parts, ...parts].map((z) => z.id))].map(
                (id) => {
                  let old = x.parts.find((z) => z.id === id),
                    next = parts.find((z) => z.id === id);
                  return (
                    JSON.stringify(old) !== JSON.stringify(next) && (
                      <details key={id}>
                        <summary>
                          {!old ? "新增" : !next ? "移除" : "修改"} ·{" "}
                          {(next || old).name}
                        </summary>
                        <pre>
                          {JSON.stringify(old, null, 2)} →{" "}
                          {JSON.stringify(next, null, 2)}
                        </pre>
                      </details>
                    )
                  );
                },
              )}
              <button
                onClick={() => {
                  save({ c: { ...x, id: v.id }, undo: c });
                  show("overview");
                }}
              >
                复制到当前草稿
              </button>
            </details>
          ))}
        </div>
      ) : (
        <div className="designPane">
          <div className="tree">
            <div className="treeSearch">
              <Search size={14} />
              <input
                aria-label="搜索系统对象"
                placeholder="搜索系统对象"
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            {query ? (
              parts
                .filter((x) =>
                  x.name.toLowerCase().includes(query.trim().toLowerCase()),
                )
                .map((x) => nav(x.id, x.name, icons[x.kind]))
            ) : (
              <>
                {nav("overview", "系统概览", Settings2)}
                {!hasGuide && nav("task", "工作任务", icons.task)}
                {nav("resource", "资源流转", icons.resource)}
                {nav("doc", "判断方法", icons.doc)}
                <small className="navSection">运行设置</small>
                {nav("global", "全局上下文", Layers)}
                {nav("policy", "执行约束", icons.policy)}
                {nav("tool", "工具授权", icons.tool)}
                <small className="navSection">研究与验证</small>
                {nav("study", "研究笔记", icons.study)}
                {parts.length > 0 && nav("demo", "演示案例验收", ShieldCheck)}
              </>
            )}
          </div>
          <div className="document" key={focus}>
            {focus === "global" ? (
              <>
                <h3>全局上下文</h3>
                <p>
                  所有任务继承所选判断方法、资源和约束。任务内可追加引用。本阶段仅编辑定义。
                </p>
                <Choices
                  title="全局引用"
                  options={parts.filter((x) =>
                    ["doc", "resource", "policy"].includes(x.kind),
                  )}
                  ids={c.global}
                  set={(global) => change({ global })}
                />
              </>
            ) : focus === "resource" ? (
              <Catalog
                c={c}
                show={show}
                add={add}
                filters={filters}
                update={setFilters}
              />
            ) : focus === "doc" ? (
              <Methods c={c} show={show} add={add} />
            ) : groups[focus] ? (
              <>
                <h2>{groups[focus]}</h2>
                <p>
                  {
                    {
                      study:
                        "只用于研究和设计。历史结果和案例答案不提供给交易任务。",
                      doc: "保存你分析市场的方法，供不同任务引用。",
                      resource:
                        "定义任务需要读取或写入的信息，例如每日预案和观察日志。",
                      task: "说明系统何时要做什么、参考哪些信息，以及交付什么结果。",
                      tool: "登记任务允许使用的数据接口。原型只保存说明，不会调用接口。",
                      policy: "记录需要遵守的限制，以及缺少证据时如何处理。",
                    }[focus]
                  }
                </p>
                <button className="primary" onClick={() => add(focus)}>
                  新建{groups[focus]}
                </button>
                {parts
                  .filter((x) => x.kind === focus)
                  .map((x) => (
                    <button
                      key={x.id}
                      className="ref"
                      onClick={() => show(x.id)}
                    >
                      {x.name || "未命名"}
                      <span />
                      <small>{x.mode || x.trigger}</small>
                      <ChevronRight />
                    </button>
                  ))}
              </>
            ) : focus === "demo" ? (
              <>
                <h3>演示案例验收</h3>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={c.required}
                    onChange={(e) => change({ required: e.target.checked })}
                  />
                  {rule}
                </label>
                <p>
                  冻结保存全部定义。当前机器人演示只执行此项验收，其他配置尚未连接运行器。
                </p>
              </>
            ) : !p ? (
              <>
                <div className="flex">
                  <small>草稿自动保存在本机</small>
                  <span />
                  <small>{c.origin}</small>
                </div>
                <details className="identity">
                  <summary>
                    {hasGuide ? "编辑基本信息与交易思想" : "编辑基本信息"}
                  </summary>
                  <label>
                    系统名称
                    <input
                      id="edit-title"
                      value={c.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </label>
                  <Field
                    name="简介（选填）"
                    value={c.description || ""}
                    set={(description) => change({ description })}
                  />
                  {hasGuide && (
                    <Writing
                      value={c.thought}
                      change={(thought) => change({ thought })}
                    />
                  )}
                </details>
                {hasGuide ? (
                  <Guide
                    add={add}
                    c={c}
                    show={show}
                    flow={() => {
                      setDiagram(false);
                      selectTab(2);
                    }}
                  />
                ) : (
                  <Writing
                    value={c.thought}
                    change={(thought) => change({ thought })}
                  />
                )}
                {!parts.length && (
                  <p>
                    写好交易思想后，在「资源流转」里说明要保存什么，再到「工作任务」中指定谁来生成它。
                  </p>
                )}
                {checked && errors.length > 0 && (
                  <details open>
                    <summary>冻结前需完善 {errors.length} 项</summary>
                    {errors.map((err, k) => (
                      <p key={k}>{err}</p>
                    ))}
                  </details>
                )}
              </>
            ) : (
              <>
                <div className="flex wrap">
                  {trail.length &&
                  (parts.some((x) => x.id === trail.at(-1)) ||
                    groups[trail.at(-1)]) ? (
                    <button
                      className="trail"
                      onClick={() => {
                        remember(trail.slice(0, -1));
                        show(trail.at(-1), true);
                      }}
                    >
                      ← 返回
                      {parts.find((x) => x.id === trail.at(-1))?.name ||
                        groups[trail.at(-1)]}
                    </button>
                  ) : (
                    <button
                      onClick={() =>
                        show(p.kind === "task" ? "overview" : p.kind)
                      }
                    >
                      ← {p.kind === "task" ? "系统概览" : groups[p.kind]}
                    </button>
                  )}
                  <span />
                  <button onClick={() => add(p.kind, p)}>
                    <Copy />
                    复制
                  </button>
                  {
                    <button onClick={() => remove(p.id)}>
                      <Trash2 />
                      删除
                    </button>
                  }
                </div>
                {confirm === p.id && (
                  <div className="patch">
                    {studies.length ? (
                      <p>
                        请先解除研究笔记关联。
                        {studies.map((x) => (
                          <button key={x.id} onClick={() => show(x.id)}>
                            {x.name}
                          </button>
                        ))}
                      </p>
                    ) : refs.length || global ? (
                      "请先在下方关联任务或全局上下文中解除引用。"
                    ) : (
                      <button
                        onClick={() => {
                          change({ parts: parts.filter((z) => z !== p) });
                          show("overview");
                        }}
                      >
                        确认删除
                      </button>
                    )}
                    <button onClick={() => remove(null)}>取消</button>
                  </div>
                )}
                {p.kind === "resource" && (
                  <Resource
                    c={c}
                    p={p}
                    change={change}
                    show={show}
                    edit={editObject}
                    setEdit={setEditObject}
                  />
                )}
                {p.kind === "task" && (
                  <div className="taskSummary">
                    <div className="flex wrap">
                      <h2>{p.name}</h2>
                      <span />
                      <button onClick={() => edit(p)}>配置任务</button>
                      <button onClick={() => setEditObject(!editObject)}>
                        {editObject ? "完成编辑" : "编辑任务"}
                      </button>
                    </div>
                    {!editObject && (
                      <>
                        <small>触发条件　{when(schedule(c, p))}</small>
                        <p>{p.body}</p>
                      </>
                    )}
                  </div>
                )}
                {(!["task", "resource"].includes(p.kind) || editObject) && (
                  <>
                    <Field
                      name="名称"
                      value={p.name}
                      set={(val) => set("name", val)}
                    />
                    {p.kind === "resource" && (
                      <Field
                        name="用途（选填）"
                        value={resourcePurpose(c, p)}
                        set={(val) => set("purpose", val)}
                      />
                    )}
                    {p.kind === "resource" && (
                      <label>
                        管理方式
                        <select
                          value={p.mode}
                          onChange={(e) => set("mode", e.target.value)}
                        >
                          {modes.map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {p.kind === "task" && (
                      <button onClick={() => edit(p, "调度与触发")}>
                        调度 · {when(schedule(c, p))}
                      </button>
                    )}
                    {["doc", "study"].includes(p.kind) && (
                      <div className="flex wrap">
                        <button onClick={() => toggle(!preview)}>
                          {preview ? "编辑正文" : "预览正文"}
                        </button>
                        {p.kind === "doc" && (
                          <button
                            onClick={() =>
                              document
                                .querySelector(".document .impact")
                                ?.scrollIntoView({ block: "center" })
                            }
                          >
                            查看修改影响
                          </button>
                        )}
                      </div>
                    )}
                    {p.kind === "study" && preview && p.related?.length > 0 && (
                      <>
                        <h3>对照系统定义</h3>
                        <Links
                          items={parts.filter((x) => p.related.includes(x.id))}
                          show={show}
                        />
                      </>
                    )}
                    {preview && ["doc", "study"].includes(p.kind) ? (
                      <div className="readme">
                        {p.body
                          .split("\n")
                          .map((line, j) =>
                            /^#+ /.test(line) ? (
                              <h3 key={j}>{line.replace(/^#+ /, "")}</h3>
                            ) : (
                              <p key={j}>{line.replace(/^- /, "• ")}</p>
                            ),
                          )}
                      </div>
                    ) : (
                      <label>
                        {
                          {
                            doc: "正文",
                            study: "研究笔记正文",
                            resource: "字段与更新说明",
                            task: "任务目标与完成要求",
                            tool: "工具说明与权限范围",
                            policy: "约束条件与处置方式",
                          }[p.kind]
                        }
                        <textarea
                          id={p.id === "live" ? "edit-task" : "edit-body"}
                          className={
                            ["doc", "study"].includes(p.kind) ? "tall" : ""
                          }
                          value={p.body}
                          onChange={(e) => set("body", e.target.value)}
                        />
                      </label>
                    )}
                  </>
                )}
                {p.kind === "study" && !preview && (
                  <Choices
                    title="关联定义"
                    ids={p.related || []}
                    options={parts.filter((x) => x.kind !== "study")}
                    set={(val) => set("related", val)}
                  />
                )}
                {p.kind === "tool" && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => set("enabled", e.target.checked)}
                    />
                    允许任务使用
                  </label>
                )}
                {p.kind === "task" ? (
                  <>
                    <h3>任务上下文与输出</h3>
                    <TaskInputs c={c} p={p} show={show} />
                    <Impact c={c} p={p} show={show} />
                    {editObject && (
                      <>
                        {" "}
                        <Choices
                          title="输入与授权"
                          options={parts.filter(
                            (x) => !["study", "task"].includes(x.kind),
                          )}
                          ids={p.read}
                          set={(x) => set("read", x)}
                        />
                        <Choices
                          title="输出资源"
                          options={parts.filter((x) => x.kind === "resource")}
                          ids={p.write}
                          set={(x) => set("write", x)}
                        />
                      </>
                    )}{" "}
                  </>
                ) : (
                  <>
                    <h3>{p.kind === "study" ? "使用范围" : "修改影响"}</h3>
                    <Impact c={c} p={p} show={show} />
                    {global && (
                      <button onClick={() => show("global")}>
                        编辑全局上下文
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
