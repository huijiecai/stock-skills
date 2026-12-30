import React, { useState } from "react";
import {
  ArrowRight,
  ArrowDown,
  ChevronRight,
  PenLine,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { trace, setAccess } from "./dependencies";
import { modes, resourcePurpose } from "./systems";
import "./operations.css";

const meanings = {
  快照: "按时点保存当时的状态",
  集合: "按对象逐项维护，跟踪变化",
  追加日志: "每次追加新记录，保留先后顺序",
  文档: "保存一份完整的分析或报告",
};
const resources = (c) => c.parts.filter((x) => x.kind === "resource");
const tasks = (c) => c.parts.filter((x) => x.kind === "task");
function Line({ title, items, show, blank, output = false }) {
  return (
    <div className={"route " + (output ? "out" : "")}>
      <small>{title}</small>
      <div>
        {items.length ? (
          items.map((x) => (
            <button key={x.id} onClick={() => show(x.id)}>
              {x.name || "未命名"}
            </button>
          ))
        ) : (
          <small>{blank}</small>
        )}
      </div>
    </div>
  );
}
export function Workflow({ c, show, add, flow }) {
  const list = tasks(c);
  const [open, pick] = useState(null);
  return (
    <section className="process">
      <div className="flex wrap">
        <h3>工作任务</h3>
        <span />
        <button onClick={flow}>查看关系图</button>
        <button onClick={() => add("task")}>
          <Plus />
          新建工作任务
        </button>
      </div>
      {!list.length && (
        <p>先创建一项任务，说明触发时机、要做的判断和要留下的记录。</p>
      )}
      {list.map((t, i) => {
        const active = t.id === open;
        const reads = resources(c).filter(
          (x) => t.read.includes(x.id) || c.global.includes(x.id),
        );
        const writes = resources(c).filter((x) => t.write.includes(x.id));
        const docs = c.parts.filter(
          (x) =>
            x.kind === "doc" &&
            (c.global.includes(x.id) || t.read.includes(x.id)),
        );
        return (
          <div key={t.id} className={"stage " + (active ? "current" : "")}>
            <button
              className="stageHead"
              onClick={() => pick(active ? null : t.id)}
              aria-expanded={active}
            >
              <i>{String(i + 1).padStart(2, "0")}</i>
              <b>{t.name || "未命名"}</b>
              <small>{t.trigger || "待设置触发条件"}</small>
              <ChevronRight />
            </button>
            {active && (
              <>
                <p>{t.body || "待补充任务目标"}</p>
                <Line
                  title="读取"
                  items={reads}
                  show={show}
                  blank="无输入记录"
                />
                {docs.length > 0 && (
                  <Line title="判断依据" items={docs} show={show} />
                )}
              </>
            )}
            <Line
              title="写入"
              output
              items={writes}
              show={show}
              blank="还没有指定输出"
            />
            {active && (
              <button className="detailLink" onClick={() => show(t.id)}>
                查看与编辑任务 <ArrowRight />
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
export function Catalog({ c, show, add, filters, update }) {
  const { q, mode, role } = filters;
  const rows = resources(c).map((x) => ({ x, ...trace(c, x.id) }));
  const matches = rows.filter(
    ({ x, writers, direct }) =>
      (!mode || mode === x.mode) &&
      (!role ||
        (role === "missing" && (!writers.length || !direct.length)) ||
        (role === "both" && writers.some((t) => direct.includes(t)))) &&
      [
        x.name,
        x.body,
        resourcePurpose(c, x),
        ...writers.map((t) => t.name),
        ...direct.map((t) => t.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  return (
    <section className="catalog">
      <div className="flex wrap">
        <h2>资源流转</h2>
        <span />
        <button className="primary" onClick={() => add("resource")}>
          <Plus />
          新建资源
        </button>
      </div>
      <p>
        任务把结果写入资源，其他任务可以接着读取。同一任务也可以先读旧记录，再写入新结果。
      </p>
      <div className="filtersRow">
        <label>
          <Search size={15} />
          <input
            type="search"
            aria-label="查找资源或任务"
            placeholder="查找资源或任务"
            value={q}
            onChange={(e) => update({ ...filters, q: e.target.value })}
          />
        </label>
        <select
          aria-label="资源类型"
          value={mode}
          onChange={(e) => update({ ...filters, mode: e.target.value })}
        >
          <option value="">全部类型</option>
          {modes.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="读写关系"
          value={role}
          onChange={(e) => update({ ...filters, role: e.target.value })}
        >
          <option value="">全部关系</option>
          <option value="both">同一任务读写</option>
          <option value="missing">缺少读或写</option>
        </select>
      </div>
      {!matches.length && (
        <p>
          {rows.length
            ? "没有匹配的资源。"
            : "还没有资源。可以先定义希望任务留下的结果。"}
          {rows.length > 0 && (
            <button onClick={() => update({ q: "", mode: "", role: "" })}>
              清除筛选
            </button>
          )}
        </p>
      )}
      {["快照", "集合", "追加日志", "文档"].map((type) => {
        const section = matches.filter(({ x }) => x.mode === type);
        if (!section.length) return null;
        return (
          <section key={type}>
            <div className="modeHeading">
              <b>
                {type} · {section.length}
              </b>
              <small>{meanings[type]}</small>
            </div>
            {section.map(({ x, writers, direct }) => (
              <article key={x.id} className="resourceItem">
                <button className="itemName" onClick={() => show(x.id)}>
                  {x.name || "未命名"}
                  <ChevronRight />
                </button>
                <p>{resourcePurpose(c, x) || x.body || "待填写用途"}</p>
                <Line
                  output
                  title="谁写入"
                  items={writers}
                  blank="未关联写入任务"
                  show={show}
                />
                <Line
                  title={c.global.includes(x.id) ? "全局读取" : "谁读取"}
                  items={direct}
                  blank="未关联读取任务"
                  show={show}
                />
              </article>
            ))}
          </section>
        );
      })}
    </section>
  );
}
export function Resource({ c, p, show, change, edit, setEdit }) {
  const [manage, configure] = useState(false);
  const { writers, direct } = trace(c, p.id);
  const inherited = c.global.includes(p.id);
  return (
    <section className="resourceView">
      <div className="flex wrap">
        <h2>{p.name || "未命名资源"}</h2>
        <em>{p.mode}</em>
        <span />
        <button onClick={() => setEdit(!edit)}>
          <PenLine />
          {edit ? "收起定义" : "编辑定义"}
        </button>
      </div>
      {!edit && (
        <>
          {resourcePurpose(c, p) && (
            <p>
              <b>{resourcePurpose(c, p)}</b>
            </p>
          )}
          <p>{p.body || "请补充资源的用途与更新方式。"}</p>
          <div className="flex wrap">
            <h3>读写关系</h3>
            <span />
            <button onClick={() => configure(!manage)}>
              <SlidersHorizontal />
              {manage ? "完成设置" : "设置读写"}
            </button>
          </div>
          {inherited && (
            <button className="detailLink" onClick={() => show("global")}>
              全部任务继承读取权限 · 修改全局上下文
            </button>
          )}
          {manage ? (
            <div className="permissions">
              <p>
                写入表示这项任务产出记录，读取表示它将记录用作输入。修改会同步到任务定义。
              </p>
              <div>
                <b>工作任务</b>
                <b>写入</b>
                <b>读取</b>
              </div>
              {tasks(c).map((t) => (
                <div key={t.id}>
                  <span>{t.name}</span>
                  {["write", "read"].map((k) => {
                    const global = k === "read" && inherited;
                    return (
                      <input
                        type="checkbox"
                        key={k}
                        aria-label={t.name + (k === "read" ? "读取" : "写入")}
                        disabled={global}
                        checked={global || t[k].includes(p.id)}
                        onChange={(e) =>
                          change({
                            parts: setAccess(
                              c,
                              p.id,
                              t.id,
                              k,
                              e.target.checked,
                            ),
                          })
                        }
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <>
              <TaskList
                title="写入任务 · 产出这份记录"
                rows={writers}
                show={show}
              />
              <div className="relay">
                <ArrowDown />
                {p.name}
                <ArrowDown />
              </div>
              <TaskList
                title="读取任务 · 使用这份记录"
                rows={direct}
                show={show}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
function TaskList({ title, rows, show }) {
  return (
    <div className="taskList">
      <small>{title}</small>
      {!rows.length && <p>暂未关联任务</p>}
      {rows.map((t) => (
        <button key={t.id} onClick={() => show(t.id)}>
          <div>
            <b>{t.name}</b>　{t.trigger}
            <small>{t.body}</small>
          </div>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
}
export function Methods({ c, add, show }) {
  const list = c.parts.filter((x) => x.kind === "doc");
  const [id, filter] = useState("");
  return (
    <section className="catalog">
      <div className="flex wrap">
        <h2>判断方法</h2>
        <span />
        <button onClick={() => add("doc")}>
          <Plus />
          新建判断方法
        </button>
      </div>
      <p>选择任务，查看它做判断时会参考哪些方法。全局方法由所有任务继承。</p>
      <select
        aria-label="按任务查看判断方法"
        value={id}
        onChange={(e) => filter(e.target.value)}
      >
        <option value="">全部任务</option>
        {tasks(c).map((t) => (
          <option value={t.id} key={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {list
        .filter((x) => !id || trace(c, x.id).direct.some((t) => t.id === id))
        .map((x) => {
          const { direct } = trace(c, x.id);
          return (
            <article key={x.id} className="resourceItem">
              <button className="itemName" onClick={() => show(x.id)}>
                {x.name || "未命名"}
                <ChevronRight />
              </button>
              <p>
                {x.body.split("\n").find((s) => s.trim() && !s.startsWith("#"))}
              </p>
              {c.global.includes(x.id) ? (
                <button className="detailLink" onClick={() => show("global")}>
                  所有任务继承
                </button>
              ) : (
                <Line
                  title="用于"
                  items={direct}
                  show={show}
                  blank="尚未关联任务"
                />
              )}
            </article>
          );
        })}
      {!list.some(
        (x) => !id || trace(c, x.id).direct.some((t) => t.id === id),
      ) && <p>还没有关联的判断方法。</p>}
    </section>
  );
}
