import { example } from "./rules";
import React, { useState } from "react";
import {
  Clock3,
  Zap,
  RefreshCw,
  MousePointer2,
  Plus,
  Sunrise,
  Sun,
  Sunset,
  Layers,
  ChevronRight,
  GitBranch,
} from "lucide-react";
import { schedule, when } from "./workflow.js";
import "./stages.css";
const icons = { 定时: Clock3, 轮询: RefreshCw, 事件: Zap, 手动: MousePointer2 };
const stageIcons = { 盘前: Sunrise, 盘中: Sun, 盘后: Sunset };
export function ordered(c) {
  const tasks = c.parts
    .filter((x) => x.kind === "task")
    .map((t) => ({ t, s: schedule(c, t) }));
  const keys = [
    ...new Set(["盘前", "盘中", "盘后", ...tasks.map((x) => x.s.stage)]),
  ];
  return keys
    .map((stage) => ({
      stage,
      rows: tasks
        .filter((x) => x.s.stage === stage)
        .sort((a, b) =>
          a.s.mode === "定时" && b.s.mode === "定时"
            ? a.s.time.localeCompare(b.s.time)
            : 0,
        ),
    }))
    .filter((x) => x.rows.length);
}
export default function Stages({ c, edit, graph, add, active }) {
  const demo =
    c.parts.find((x) => x.name === "盘中看盘" && x.kind === "task") ||
    example(c);
  const [filter, pick] = useState("全部"),
    groups = ordered(c);
  const current = groups.some((x) => x.stage === filter) ? filter : "全部";
  return (
    <div className="stages">
      <div className="flex wrap">
        <div>
          <h2>工作阶段</h2>
          <small>
            点击任务名编辑指令，点击左侧标签配置调度，点击产出查看关系。
          </small>
        </div>
        <span />
        {demo && (
          <button onClick={() => edit(demo)}>
            {c.parts.includes(demo) ? "配置盘中看盘" : "体验盘中看盘示例"}
          </button>
        )}
        <button className="primary" onClick={add}>
          <Plus />
          新建任务
        </button>
      </div>
      <div className="stageFilter">
        {["全部", ...groups.map((x) => x.stage)].map((x) => (
          <button
            className={current === x ? "selected" : ""}
            key={x}
            onClick={() => pick(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {!groups.length && (
        <p>暂时没有任务。新建任务后即可配置执行方式和资源引用。</p>
      )}
      {groups
        .filter((x) => current === "全部" || x.stage === current)
        .map(({ stage, rows }) => {
          const Icon = stageIcons[stage] || Layers;
          return (
            <section className="dayGroup" key={stage}>
              <h3>
                <Icon />
                {stage}
                <small>{rows.length} 项任务</small>
              </h3>
              <div>
                {rows.map(({ t, s }) => {
                  const I = icons[s.mode];
                  const outputs = c.parts
                    .filter((x) => t.write.includes(x.id))
                    .map((x) => x.name)
                    .join("、");
                  return (
                    <div
                      key={t.id}
                      className={"dayTask " + (active === t.id ? "recent" : "")}
                    >
                      <button
                        className={"modePill m" + s.mode}
                        onClick={() => edit(t, "调度与触发")}
                        aria-label={"配置调度 " + t.name}
                      >
                        <I />
                        {s.extra?.length ? "组合" : s.mode}
                      </button>
                      <button className="workTitle" onClick={() => edit(t)}>
                        <b>{t.name}</b>
                        <small>{when(s)}</small>
                      </button>
                      <button
                        className="outputHint"
                        onClick={() => graph(t.id)}
                        title={"查看关系 " + t.name}
                      >
                        <GitBranch />
                        <div>
                          {outputs ? "产出 · " + outputs : "未指定输出"}
                        </div>
                      </button>
                      <button
                        className="taskOpen"
                        aria-label={"打开 " + t.name}
                        onClick={() => edit(t)}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
    </div>
  );
}
