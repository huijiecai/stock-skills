import React, { useState } from "react";
import { ArrowRight, NotebookPen } from "lucide-react";
import { Workflow } from "./Operations";
import { context, trace } from "./dependencies";
import "./guide.css";

export function Links({ items, show }) {
  return (
    <div className="jump">
      {items.map((x) => (
        <button key={x.id} onClick={() => show(x.id)}>
          {x.name || "未命名"}
        </button>
      ))}
    </div>
  );
}
export function Guide({ c, show, flow, add }) {
  const study = c.parts.find((x) => x.kind === "study");
  return (
    <section className="guide">
      <h2>{c.title}</h2>
      <div className="thesis">{c.thought || "待补充交易思想"}</div>
      {study && (
        <button className="caseLink" onClick={() => show(study.id)}>
          <NotebookPen />
          读案例 · {study.name}
          <span />
          <ArrowRight />
        </button>
      )}
      <Workflow c={c} show={show} add={add} flow={flow} />
    </section>
  );
}
export function Impact({ c, p, show }) {
  const { direct, writers, downstream } = trace(c, p.id);
  const byId = (id) => c.parts.find((x) => x.id === id)?.name;
  if (p.kind === "study")
    return <p>研究笔记仅供复盘和设计使用，不进入任务上下文。</p>;
  return (
    <div className="impact">
      {c.parts.some((x) => x.related?.includes(p.id)) && (
        <div>
          <small>相关研究笔记 · 仅供研究</small>
          <Links
            items={c.parts.filter((x) => x.related?.includes(p.id))}
            show={show}
          />
        </div>
      )}
      {p.kind !== "resource" && !!writers.length && (
        <div>
          <small>由以下任务写入</small>
          <Links items={writers} show={show} />
        </div>
      )}
      {p.kind !== "resource" && !!direct.length && (
        <div>
          <small>
            {c.global.includes(p.id)
              ? "全局继承 · 全部任务"
              : "直接使用 · " + direct.length + " 个任务"}
          </small>
          <Links items={direct} show={show} />
        </div>
      )}
      {!!downstream.length && (
        <details>
          <summary>可能间接受影响的任务 · {downstream.length}</summary>
          <p>
            按资源引用追踪，每个任务显示一条路径。记录可能跨日使用，实际结果取决于触发条件。
          </p>
          {downstream.map(({ from, via, task }) => (
            <button className="ref" key={task.id} onClick={() => show(task.id)}>
              {byId(from)} → {byId(via)} → {task.name}
            </button>
          ))}
        </details>
      )}
      {!direct.length && !writers.length && !downstream.length && (
        <small>暂无关联任务</small>
      )}
    </div>
  );
}
export function TaskInputs({ c, p, show }) {
  return (
    <div className="inputs">
      {context(c, p).map(([title, items]) => (
        <div key={title}>
          <small>{title}</small>
          <Links items={items} show={show} />
        </div>
      ))}
    </div>
  );
}
export function Flow({ c, show, initial }) {
  const tasks = c.parts.filter((x) => x.kind === "task");
  const [selected, pick] = useState(initial);
  const task = tasks.find((x) => x.id === selected) || tasks[0];
  if (!task) return <p>创建工作任务并关联资源后，即可查看信息流。</p>;
  return (
    <div className="designPane flow">
      <div className="tree">
        <small>按任务查看</small>
        {tasks.map((x, i) => (
          <button
            key={x.id}
            className={task === x ? "selected" : ""}
            onClick={() => pick(x.id)}
          >
            {String(i + 1).padStart(2, "0")}　{x.name}
          </button>
        ))}
      </div>
      <div className="document" key={task.id}>
        <div className="flex wrap">
          <b>{task.name}</b>
          <small>{task.trigger}</small>
          <span />
          <button onClick={() => show(task.id)}>编辑任务</button>
        </div>
        <p>{task.body}</p>
        <h3>任务上下文</h3>
        <TaskInputs c={c} p={task} show={show} />
        <details>
          <summary>展开任务可见的规则全文</summary>
          <p>仅展示定义。运行时的行情、账户与记录内容尚未接入。</p>
          {context(c, task)
            .flatMap(([, items]) => items)
            .filter((x) => ["doc", "policy"].includes(x.kind))
            .map((x) => (
              <div key={x.id}>
                <b>{x.name}</b>
                <p className="thesis">{x.body}</p>
              </div>
            ))}
        </details>
        <h3>输出流向</h3>
        {c.parts
          .filter((x) => task.write.includes(x.id))
          .map((x) => {
            const next = trace(c, x.id).direct;
            return (
              <div className="transfer" key={x.id}>
                <button onClick={() => show(x.id)}>{x.name}</button>
                <ArrowRight />
                {next.length ? (
                  <Links
                    items={next.map((t) =>
                      t === task ? { ...t, name: t.name + " · 下次" } : t,
                    )}
                    show={pick}
                  />
                ) : (
                  <small>暂无读取任务</small>
                )}
              </div>
            );
          })}
        <p>
          选择右侧任务可继续追踪。连线表示记录的读写关系，任务按各自条件触发。
        </p>
      </div>
    </div>
  );
}
