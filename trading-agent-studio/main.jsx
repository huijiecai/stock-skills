import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Workflow,
  Clock3,
  Database,
  NotebookText,
  BrainCircuit,
  FileText,
  ClipboardList,
  ScanEye,
  Blocks,
  Play,
  Save,
  ChevronDown,
  ChevronRight,
  Settings2,
  X,
  Check,
  Plus,
  Minus,
  Maximize,
  Layers,
  Activity,
  ArrowRight,
  GitBranch,
  PanelRightClose,
  PanelRightOpen,
  Cpu,
  FlaskConical,
  RotateCcw,
} from "lucide-react";
import { seed, simulate, systems, dates } from "./model";
import "./style.css";
const icons = [
  Clock3,
  Database,
  NotebookText,
  BrainCircuit,
  FileText,
  ClipboardList,
  ScanEye,
  Blocks,
];
const kinds = [
  "触发器",
  "上下文",
  "知识",
  "AI 任务",
  "产物",
  "产物",
  "观察器",
  "技能",
];
const colors = [
  "amber",
  "blue",
  "blue",
  "green",
  "purple",
  "purple",
  "amber",
  "green",
];
const coords = [
  [0, 0],
  [0, 174],
  [0, 348],
  [293, 159],
  [618, 0],
  [618, 174],
  [618, 348],
  [311, 385],
];
const names = (i) => [
  "交易时钟",
  "市场记忆",
  "交易系统思想",
  i ? "盘后复盘" : "盘前分析",
  "市场认知",
  i ? "次日预期" : "交易预案",
  "观察清单",
  "分析技能",
];
function Badge({ n }) {
  let Icon = icons[n];
  return (
    <span className={"badge " + colors[n]}>
      <Icon size={19} />
    </span>
  );
}
function Card({ data: d }) {
  let { n, active, label, sub } = d;
  return (
    <div
      className={"card " + (n === 3 ? "main " : "") + (active ? "active" : "")}
    >
      {n >= 3 && n !== 7 && <Handle type="target" position={Position.Left} />}
      <div className="row">
        <Badge n={n} />
        <div>
          <small>{kinds[n]}</small>
          <strong>{label}</strong>
        </div>
      </div>
      <div className="sub">{sub}</div>
      {n === 3 && (
        <>
          <div className="foot">
            <Cpu size={13} /> {d.model}
            <span className="led" />
          </div>
          <Handle type="target" id="skills" position={Position.Bottom} />
        </>
      )}
      {(n < 4 || n === 7) && (
        <Handle
          type="source"
          position={n === 7 ? Position.Top : Position.Right}
        />
      )}
    </div>
  );
}
const types = { card: Card };
const links = [
  [0, 3],
  [1, 3],
  [2, 3],
  [7, 3],
  [3, 4],
  [3, 5],
  [3, 6],
].map(([a, b]) => ({
  id: a + "-" + b,
  source: String(a),
  target: String(b),
  targetHandle: a === 7 ? "skills" : undefined,
  style: {
    stroke: [1, 2, 7].includes(a) ? "#91a3bb" : "#509c8c",
    strokeWidth: 1.65,
    strokeDasharray: [1, 2, 7].includes(a) ? "5 5" : undefined,
  },
}));
function Zoom() {
  let rf = useReactFlow(),
    { zoom } = useViewport();
  return (
    <div className="zoom row">
      <button title="缩小" onClick={() => rf.zoomOut()}>
        <Minus />
      </button>
      {Math.round(zoom * 100)}%
      <button title="放大" onClick={() => rf.zoomIn()}>
        <Plus />
      </button>
      <button title="适应画布" onClick={() => rf.fitView({ padding: 0.12 })}>
        <Maximize />
      </button>
    </div>
  );
}
function diff(old, value, path = "") {
  if (JSON.stringify(old) === JSON.stringify(value)) return "";
  if (old && value && typeof old === "object" && typeof value === "object")
    return Object.keys({ ...old, ...value })
      .map((k) => diff(old[k], value[k], path + " / " + (old[k]?.name || k)))
      .join("");
  return (
    path + "\n− " + (old ?? "未设置") + "\n+ " + (value ?? "未设置") + "\n\n"
  );
}
const tabs = ["任务配置", "上下文", "输出"];
const modes = ["正常流程", "遗漏指数分析", "行情数据缺失"];
function App() {
  const [i, choose] = useState(0);
  return (
    <ReactFlowProvider key={i}>
      <Studio i={i} choose={choose} />
    </ReactFlowProvider>
  );
}
function Studio({ i, choose }) {
  const key = "studio.v1." + i;
  const [db, set] = useState(
    () =>
      JSON.parse(localStorage.getItem(key)) || {
        draft: seed(i),
        versions: [seed(i)],
        runs: [],
      },
  );
  const c = db.draft,
    v = db.versions.length,
    last = db.versions.at(-1);
  const dirty = JSON.stringify(c) !== JSON.stringify(last);
  const [panel, open] = useState(""),
    [n, pick] = useState(3),
    [tab, switchTab] = useState(0),
    [sk, skill] = useState(0),
    [mode, scenario] = useState(1),
    [count, tick] = useState(0),
    [idx, select] = useState(0),
    [hidden, hide] = useState(false),
    [msg, notify] = useState("");
  const rf = useReactFlow();
  const run = db.runs[idx];
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(db));
    } catch {
      notify("本机存储空间不足，未保存");
    }
  }, [db]);
  useEffect(() => {
    if (msg) {
      let id = setTimeout(() => notify(""), 2500);
      return () => clearTimeout(id);
    }
  }, [msg]);
  useEffect(() => {
    if (panel === "模拟记录" && count < run.steps.length) {
      let id = setTimeout(() => tick(count + 1), 650);
      return () => clearTimeout(id);
    }
  }, [count, panel]);
  function edit(part) {
    set((d) => ({ ...d, draft: { ...d.draft, ...part } }));
  }
  function update(k, patch, field = "skills") {
    edit({
      [field]: c[field].map((s, j) => (j === k ? { ...s, ...patch } : s)),
    });
  }
  function showSkill(k) {
    skill(k);
    open("技能库");
  }
  function focus(k, t = 0) {
    pick(k);
    hide(false);
    switchTab(t);
    if (k === 7) showSkill(0);
  }
  const sub = [
    dates[i],
    i ? "上次判断 · 方向观察池" : "活跃预期 · 当前持仓",
    i ? "赚钱效应与市场选择" : "预期驱动 · 三维确认",
    c.skills.filter((s) => s.required).length +
      " 项必需检查 · " +
      c.ctx.filter((x) => x.on).length +
      " 份上下文",
    i ? "主线假设与分歧" : "指数环境与方向判断",
    i ? "相对强度与反证条件" : "持仓检查与情景推演",
    i ? "跟踪核心与板块扩散" : "竞价与开盘复核",
    "已关联 " + c.skills.length + " 项 Skill",
  ];
  const nodes = coords.map(([x, y], j) => ({
    id: String(j),
    type: "card",
    position: c.positions[j] || { x, y },
    data: {
      n: j,
      active: n === j,
      label: names(i)[j],
      sub: sub[j],
      model: c.model,
    },
  }));
  function move(ch) {
    if (ch.some((r) => r.position)) {
      const ps = { ...c.positions };
      ch.forEach((r) => {
        if (r.position) ps[r.id] = r.position;
      });
      edit({ positions: ps });
    }
  }
  function start() {
    let r = {
      ...simulate(i, c, mode),
      version: "v1." + (v - 1) + (dirty ? " · 草稿" : ""),
      config: c,
    };
    set({ ...db, runs: [r, ...db.runs].slice(0, 15) });
    select(0);
    tick(1);
    open("模拟记录");
  }
  const nav = [
    [Workflow, "画布"],
    [Blocks, "技能库"],
    [Layers, "资源库"],
    [Activity, "运行记录"],
    [GitBranch, "版本"],
  ];
  const skills = (
    <>
      {c.skills.map((s, k) => (
        <div key={k} className="item row">
          <button onClick={() => showSkill(k)}>
            <Blocks size={15} />
            {s.name}
            <ChevronRight size={13} />
          </button>
          <label>
            <input
              type="checkbox"
              checked={s.required}
              onChange={() => update(k, { required: !s.required })}
            />
            {s.required ? "必需" : "按需"}
          </label>
        </div>
      ))}
    </>
  );
  const resources = (
    <>
      {c.ctx.map((x, k) => (
        <section key={k}>
          <div className="row">
            <b>{x.name}</b>
            <label>
              <input
                type="checkbox"
                checked={x.on}
                onChange={() => update(k, { on: !x.on }, "ctx")}
              />
              载入
            </label>
          </div>
          <textarea
            value={x.text}
            onChange={(e) => update(k, { text: e.target.value }, "ctx")}
          />
        </section>
      ))}
      <button className="border" onClick={() => open("请求预览")}>
        预览模拟请求 <ArrowRight />
      </button>
    </>
  );
  const artifacts = (
    <>
      {[4, 5, 6].map((j) => (
        <section key={j}>
          <b>{names(i)[j]}</b>
          <p>{sub[j]}</p>
        </section>
      ))}
      <button className="border" onClick={() => open("模拟运行")}>
        <Play /> 模拟生成产物
      </button>
    </>
  );
  return (
    <>
      <header className="row">
        <div className="brand row">
          <span className="logo">
            <Layers />
          </span>
          Trade Studio
        </div>
        <div className="picker">
          <select value={i} onChange={(e) => choose(+e.target.value)}>
            {systems.map((s, k) => (
              <option key={k} value={k}>
                {s}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
        <button className="version" onClick={() => open("版本")}>
          v1.{v - 1}
          {dirty ? " · 草稿" : ""}
        </button>
        <div className="grow" />
        <small className="local">
          <span className="led" /> 本地原型
        </small>
        <button
          className="border"
          onClick={() => {
            if (!dirty) {
              open("版本");
              return;
            }
            set({ ...db, versions: [...db.versions, c] });
            notify("已保存 v1." + v);
          }}
        >
          <Save />
          保存版本
        </button>
        <button className="primary" onClick={() => open("模拟运行")}>
          <Play size={15} fill="currentColor" />
          模拟运行
        </button>
      </header>
      <main>
        <nav>
          {nav.map(([Icon, title], k) => (
            <button
              key={title}
              className={panel === title || (!panel && !k) ? "on" : ""}
              onClick={() => open(k ? title : "")}
            >
              <Icon />
              {title}
            </button>
          ))}
        </nav>
        <div className="canvas">
          <ReactFlow
            nodes={nodes}
            nodeTypes={types}
            edges={links}
            onNodesChange={move}
            onNodeClick={(_, node) => focus(+node.id)}
            onNodeDoubleClick={(_, node) => {
              if (node.id === "3") open("任务详情");
            }}
            nodesConnectable={false}
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.13, maxZoom: 1.2 }}
            minZoom={0.25}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={19} size={1.05} color="#c9d2d9" />
          </ReactFlow>
          <div className="caption">
            <b>{i ? "盘后复盘" : "盘前分析"}工作流</b>
            <small>
              {i ? "节点案例" : "V0 案例"}　/　{dates[i].split(" ")[0]}
            </small>
          </div>
          <Zoom />
          <div className="legend row">
            <i />
            触发 / 产出
            <i />
            资源 / 技能
          </div>
          <button
            className="toggle border"
            title="切换侧栏"
            onClick={() => {
              hide(!hidden);
              setTimeout(() => rf.fitView({ padding: 0.12 }), 100);
            }}
          >
            {hidden ? <PanelRightOpen /> : <PanelRightClose />}
          </button>
        </div>
        {!hidden && (
          <aside>
            <div className="title row">
              <Badge n={n} />
              <b>{names(i)[n]}</b>
              <small>{kinds[n]}</small>
            </div>
            {n === 3 && (
              <div className="tabs">
                {tabs.map((x, k) => (
                  <button
                    key={x}
                    className={tab === k ? "selected" : ""}
                    onClick={() => switchTab(k)}
                  >
                    {x}
                  </button>
                ))}
              </div>
            )}
            <div className="scroll">
              {n === 3 && tab === 0 ? (
                <>
                  <h4>任务目标</h4>
                  <textarea
                    value={c.goal}
                    onChange={(e) => edit({ goal: e.target.value })}
                  />
                  <h4>
                    运行模型 <small>模拟</small>
                  </h4>
                  <select
                    value={c.model}
                    onChange={(e) => edit({ model: e.target.value })}
                  >
                    <option>DeepSeek V4 Flash</option>
                    <option>DeepSeek V4 Pro</option>
                  </select>
                  <section>
                    <h4>
                      关联技能 <small>{c.skills.length}</small>
                    </h4>
                    {skills}
                  </section>
                  <section>
                    <h4>Token 预算</h4>
                    <input
                      type="number"
                      min={0}
                      value={c.budget}
                      onChange={(e) =>
                        edit({ budget: Math.max(0, +e.target.value) })
                      }
                    />
                  </section>
                </>
              ) : n === 7 ? (
                skills
              ) : n === 0 ? (
                <>
                  <h4>模拟时钟</h4>
                  <p>{dates[i]} · 上海</p>
                  <p>固定历史样例，手动启动，不连接实盘。</p>
                </>
              ) : n < 3 || (n === 3 && tab === 1) ? (
                resources
              ) : (
                artifacts
              )}
            </div>
            <footer>
              <button
                className="border"
                onClick={() => open(n === 3 ? "任务详情" : "资源库")}
              >
                <Settings2 />
                {n === 3 ? "查看任务详情" : "浏览资源库"}
              </button>
            </footer>
          </aside>
        )}
      </main>
      {panel && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") open("");
          }}
        >
          <article role="dialog">
            <div className="row title">
              <b>{panel}</b>
              <small>{systems[i]}</small>
              <div className="grow" />
              <button autoFocus title="关闭" onClick={() => open("")}>
                <X />
              </button>
            </div>
            <div className="body">
              {panel === "技能库" && (
                <>
                  <div className="row wrap">
                    {c.skills.map((s, k) => (
                      <button
                        className={sk === k ? "on" : ""}
                        key={k}
                        onClick={() => skill(k)}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                  <h4>方法论 · Markdown</h4>
                  <textarea
                    className="long"
                    value={c.skills[sk].method}
                    onChange={(e) => update(sk, { method: e.target.value })}
                  />
                  <p>
                    编辑自动写入本地草稿。保存版本后可对比修改。模拟回放展示请求变化，不重新推理。
                  </p>
                  <button className="primary" onClick={() => open("请求预览")}>
                    预览请求
                  </button>
                </>
              )}
              {panel === "资源库" && (
                <>
                  <div className="row">
                    <a target="_blank" href={i ? "/close.md" : "/morning.md"}>
                      查看历史报告 ↗
                    </a>
                    {!i && (
                      <a href="/method.md" target="_blank">
                        V0 操作规范 ↗
                      </a>
                    )}
                  </div>
                  <p>
                    报告仅供对照，不放入请求。以下是手工整理的案例摘要，均为该案例需要的输入。
                  </p>
                  {resources}
                </>
              )}
              {panel === "任务详情" && (
                <>
                  <h4>触发时间</h4>
                  {dates[i]} · Asia/Shanghai<h4>任务目标</h4>
                  {c.goal}
                  <h4>执行契约</h4>
                  <p>
                    依赖四份资源。指数分析若为必需，须先完成。其余必需项需全部提交，允许写明无法判断。缺少资源或预算不足时阻断。
                  </p>
                  {skills}
                  <h4>产物</h4>
                  {artifacts}
                </>
              )}
              {panel === "请求预览" && (
                <>
                  <p>按当前草稿装配的模拟请求。没有连接模型 API。</p>
                  <pre>
                    {JSON.stringify(
                      {
                        model: c.model,
                        asOf: dates[i],
                        goal: c.goal,
                        resources: c.ctx.filter((x) => x.on),
                        skills: c.skills,
                        budget: c.budget,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </>
              )}
              {panel === "模拟运行" && (
                <>
                  <h3>
                    {names(i)[3]} · {dates[i]}
                  </h3>
                  <p>
                    根据历史材料编排的固定演示。不会发出 API
                    请求或订单。方法文本会进入请求，判断使用预设样例。Token
                    与费用均为估算。
                  </p>
                  {modes.map((m, k) => (
                    <button
                      key={m}
                      className={"case " + (mode === k ? "on" : "")}
                      onClick={() => scenario(k)}
                    >
                      <FlaskConical />
                      {m}
                      <div className="grow" />
                      {k === mode && <Check />}
                    </button>
                  ))}
                  <p>
                    {
                      [
                        "依次提交必需项，按需技能默认不调用。",
                        "若指数分析为必需项，平台将拦截遗漏并要求补做。",
                        "模拟指数报价缺失，平台停止任务。",
                      ][mode]
                    }
                  </p>
                  <button className="primary" onClick={start}>
                    <Play />
                    开始模拟
                  </button>
                </>
              )}
              {panel === "模拟记录" && (
                <>
                  <div className="row">
                    <b>
                      {count === run.steps.length
                        ? run.blocked
                          ? "已阻断"
                          : "验收完成"
                        : "模拟执行中…"}
                    </b>
                    <small>
                      {run.version} · {run.model}
                    </small>
                    <div className="grow" />
                    {count < run.steps.length && (
                      <button onClick={() => tick(run.steps.length)}>
                        显示全部
                      </button>
                    )}
                  </div>
                  <p>
                    模拟{" "}
                    {run.steps.slice(0, count).reduce((a, s) => a + s.t, 0)}{" "}
                    tokens · 示例单价 ¥2 / 百万 tokens · 实付 ¥0
                  </p>
                  {run.steps.slice(0, count).map((s, k) => (
                    <details key={k}>
                      <summary>
                        {k + 1}. {s.title}
                        <span className={s.status === "完成" ? "ok" : "warn"}>
                          {s.status} · {s.t} tokens
                        </span>
                      </summary>
                      {!!s.t && (
                        <p>
                          模拟调用 · {run.model} · 输入 {s.tin} / 输出 {s.tout}{" "}
                          tokens · 估算 ¥{(s.t * 0.000002).toFixed(5)}
                        </p>
                      )}
                      <h4>输入</h4>
                      <pre>{s.input}</pre>
                      <h4>输出</h4>
                      {s.output}
                    </details>
                  ))}
                  {count === run.steps.length && (
                    <>
                      <h4>估算费用 ¥{(run.used * 0.000002).toFixed(4)}</h4>
                      {!run.blocked ? (
                        <>
                          <h3>模拟产物</h3>
                          {run.result.map((r, k) => (
                            <p key={k}>
                              <b>{r.name}　</b>
                              {r.output}
                            </p>
                          ))}
                          <h4>观察清单</h4>
                          {run.config.skills[4].required
                            ? i
                              ? "人形机器 · 工业互联，下一交易日收盘核验"
                              : "昭衍新药 · 太极实业，竞价及开盘后复核"
                            : "无必需项，未生成观察对象"}
                        </>
                      ) : (
                        <p>未发布产物，已保留部分记录。</p>
                      )}
                      <section>
                        <button
                          className="border"
                          onClick={() => open("模拟运行")}
                        >
                          <RotateCcw />
                          重新模拟
                        </button>
                      </section>
                    </>
                  )}
                </>
              )}
              {panel === "运行记录" && (
                <>
                  {!db.runs.length && (
                    <p>暂无记录。运行一次模拟，查看逐步输入和输出。</p>
                  )}
                  {db.runs.map((r, k) => (
                    <button
                      key={k}
                      className="case"
                      onClick={() => {
                        select(k);
                        tick(r.steps.length);
                        open("模拟记录");
                      }}
                    >
                      {r.when} · {modes[r.mode]} · {r.version}
                      <div className="grow" />
                      {r.blocked ? "阻断" : "完成"} <ChevronRight />
                    </button>
                  ))}
                  <button className="primary" onClick={() => open("模拟运行")}>
                    模拟运行
                  </button>
                </>
              )}
              {panel === "版本" && (
                <>
                  <p>
                    对比当前草稿。载入旧版本会替换当前草稿，已保存的版本保留。
                  </p>
                  {db.versions
                    .map((ver, k) => (
                      <details key={k}>
                        <summary>
                          v1.{k}　
                          {JSON.stringify(ver) === JSON.stringify(c)
                            ? "与草稿一致"
                            : "查看差异"}
                        </summary>
                        <pre>{diff(ver, c) || "没有修改"}</pre>
                        <button
                          className="border"
                          onClick={() => {
                            set({ ...db, draft: ver });
                            open("");
                            notify("已载入 v1." + k);
                          }}
                        >
                          载入此版本
                        </button>
                      </details>
                    ))
                    .reverse()}
                </>
              )}
            </div>
          </article>
        </div>
      )}
      {msg && <div className="toast">{msg}</div>}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
