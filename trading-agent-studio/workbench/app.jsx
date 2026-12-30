import { schedule, when } from "./workflow.js";
import { NewSystem } from "./Writing";
import { Editor, Library } from "./Editor";
import CaseReplay from "./CaseReplay";
import { workspace, HISTORY, questions } from "./workspace";
import { system, update } from "./systems";
import {
  Cpu,
  Sparkles,
  PanelLeft,
  PanelRight,
  X,
  PictureInPicture2,
  Paperclip,
} from "lucide-react";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  MessagesSquare,
  FlaskConical,
  History,
  ArrowUp,
  ArrowRight,
  Plus,
  Check,
  ChevronRight,
  GitBranch,
  Play,
  Pause,
  RotateCcw,
  Layers,
  SquareTerminal,
  ChevronsRight,
} from "lucide-react";
import { examples, scenarios, time, rule, review, report } from "./engine";
import "./app.css";
const key = "trade.workbench.p11";
function load() {
  const state =
    JSON.parse(
      localStorage.getItem(key) || localStorage.getItem("trade.workbench.p1"),
    ) || initial;
  return workspace(state);
}
const menu = [
  ["工作台", MessagesSquare],
  ["交易系统", Layers],
  ["案例回放", History],
  ["版本对比", GitBranch],
  ["回测实验", FlaskConical],
];

const initial = { page: 0, items: [], idx: 0 };
function Chart({ lines, labels }) {
  let vals = lines.flat().filter((x) => x != null),
    lo = Math.min(0, ...vals) - 0.3,
    hi = Math.max(0, ...vals) + 0.3;
  const y = (v) => 170 - ((v - lo) * 154) / (hi - lo),
    x = (k) => 25 + (520 * k) / Math.max(1, labels.length - 1);
  return (
    <svg className="chart" viewBox="0 0 570 209">
      {[18, 59, 100, 141, 180].map((n) => (
        <path key={n} d={"M25 " + n + "h520"} stroke="#e2e9ed" />
      ))}
      <path d={"M25 " + y(0) + "h520"} stroke="#a4b5bd" strokeDasharray="4 4" />
      {lines.map((a, j) => (
        <g
          key={j}
          stroke={j ? "#6983c5" : "#008871"}
          fill={j ? "#6983c5" : "#008871"}
        >
          <polyline
            strokeWidth="2.6"
            fill="none"
            points={a
              .map((v, k) => (v == null ? "" : x(k) + "," + y(v)))
              .join(" ")}
          />
          {a.map(
            (v, k) =>
              v != null && (
                <circle
                  key={k}
                  cx={x(k)}
                  cy={y(v)}
                  r={k === a.length - 1 ? 4 : 1.6}
                >
                  <title>
                    {labels[k]}　{v}%
                  </title>
                </circle>
              ),
          )}
        </g>
      ))}
      {labels.map(
        (l, k) =>
          k % 3 === 0 && (
            <text
              key={k}
              x={x(k)}
              y="204"
              textAnchor="middle"
              fill="#788790"
              fontSize="11"
            >
              {l}
            </text>
          ),
      )}
    </svg>
  );
}
function Mark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none">
      <rect width="34" height="34" rx="10" fill="#4361ec" />
      <path
        stroke="#ffffff"
        strokeWidth="3.4"
        d="M8 24V14m6 10V9m6 15v-8m6 8V6"
      />
    </svg>
  );
}
function Hero() {
  return (
    <svg preserveAspectRatio="none" className="hero" viewBox="0 0 470 260">
      {Array.from({ length: 37 }, (_, k) => (
        <path
          key={k}
          d={
            "M-40 " +
            (170 + k * 3) +
            " C105 " +
            (245 + k * 2) +
            " 105 " +
            (5 + k * 5) +
            " 228 " +
            (106 + k * 2.6) +
            " S345 " +
            (4 + k * 4) +
            " 490 " +
            (28 + k * 3)
          }
          fill="none"
          stroke={k < 18 ? "#aabfff" : "#70f1de"}
          opacity={0.4 + k * 0.012}
        />
      ))}
    </svg>
  );
}
function App() {
  const [db, set] = useState(load);
  const [playing, play] = useState(false),
    [notice, notify] = useState("");
  const [focus, select] = useState("overview");
  const listing = db.page === 5;
  let { items, idx } = db;
  const history = db.page === HISTORY;
  let page = listing ? 0 : history ? 2 : db.page,
    a = items[idx],
    c = a?.c,
    vs = a?.vs,
    v = vs?.at(-1),
    dirty = JSON.stringify(c) !== JSON.stringify(v),
    m = a?.m,
    s = a?.s;
  function save(ch = {}, p = db.page) {
    set({
      ...db,
      page: p,
      items: items.map((it, k) => (k === idx ? { ...it, ...ch } : it)),
    });
  }
  function go(p) {
    play(false);
    save({}, p);
  }
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(db));
    } catch {
      notify("未保存，请检查存储空间");
    }
  }, [db]);
  useEffect(() => {
    if (notice) {
      let t = setTimeout(() => notify(""), 3000);
      return () => clearTimeout(t);
    }
  }, [notice]);
  const [creating, createDialog] = useState(false);
  function create(prompt, copy, details) {
    if (!prompt && !copy && !details) {
      play(false);
      createDialog(true);
      return;
    }
    select("overview");
    selectTab(0);
    play(false);
    const value = copy
      ? { ...copy, id: undefined, title: copy.title + " · 副本" }
      : { ...system(prompt), ...details };
    if (items.some((it) => it.c.title === value.title))
      value.title += " · " + (items.length + 1);
    if (innerWidth < 950) layout("off");
    set({
      ...db,
      items: [
        ...items,
        {
          c: value,
          vs: [],
          chat: [
            copy
              ? "复制系统"
              : prompt === examples[0]
                ? "从节点交易模板创建"
                : prompt || "新建空白系统",
            copy
              ? "已复制定义，不继承版本、对话或实验。"
              : prompt === examples[0]
                ? "建议先读「逆势走强后的二次检验」，再看引用它的任务。研究笔记里有 10 月 22–23 日的分时案例。冻结后的演示只检查单条规则。"
                : prompt
                  ? "已生成可编辑的系统草稿。先核对方法与验收条件，再冻结版本。"
                  : "先写下你的交易思想。你也可以输入「思想：…」让我整理成修改建议。",
          ],
          m: -1,
          s: 0,
          q: questions,
          results: [],
          comp: null,
        },
      ],
      idx: items.length,
      page: 1,
    });
  }
  function change(patch) {
    save({ c: update(c, patch), undo: c });
  }
  function archive(j) {
    play(false);
    const next = items.findIndex((it, k) => k !== j && !it.archived);
    set({
      ...db,
      page: 5,
      idx: items[j].archived ? j : j === idx && next >= 0 ? next : idx,
      items: items.map((it, k) =>
        j === k ? { ...it, archived: !it.archived } : it,
      ),
    });
  }
  const done = m === 240 || (m === 18 && s !== 2);
  const res = v && review(v, s, m, a.provided);
  function advance(next) {
    if (done) return;
    const t = Math.min(s === 2 ? 240 : 18, next);
    const end = t === 240 || (t === 18 && s !== 2);
    const record = {
      v: v.id,
      s,
      q: a.q,
      provided: !!a.provided,
      ...review(v, s, t, a.provided),
    };
    save({ m: t, results: end ? [record, ...a.results] : a.results });
    if (end) play(false);
  }
  useEffect(() => {
    if (!playing || done) return;
    let t = setTimeout(() => advance(m === 18 ? 240 : m + 1), 450);
    return () => clearTimeout(t);
  }, [db, playing]);
  function freeze() {
    select("overview");
    let next = {
      ...c,
      id: vs.length + 1,
      parts: c.parts.map((x) => {
        if (x.kind !== "task") return x;
        const s = schedule(c, x);
        return { ...x, schedule: s, trigger: when(s) };
      }),
    };
    save({ c: next, undo: null, pending: null, vs: [...vs, next], m: -1 }, 2);
  }
  function compare() {
    let left = a.results[0],
      right = a.results.find(
        (r) =>
          r.v !== left.v &&
          r.s === left.s &&
          left.provided === r.provided &&
          left.q === r.q,
      );
    return [right, left];
  }
  let [old, latest] = a ? compare() : [];
  const exp = a?.exp && vs[a.exp - 1],
    stats = exp && report({ ...exp, skip: a.skip });
  const [dock, position] = useState(
    () =>
      localStorage.getItem("studio.layout") ||
      (innerWidth < 950 ? "float" : "right"),
  );
  const [pt, move] = useState(null),
    [tab, selectTab] = useState(() =>
      page === 1 && c.parts.some((x) => x.kind === "task") ? 3 : 0,
    );
  const [inputs, type] = useState({});
  const target = page ? idx : -1;
  const input = inputs[target] || "";
  const setInput = (value) => type({ ...inputs, [target]: value });
  const messages = page ? a.chat : [],
    pending = page ? a.pending : null;
  const endRef = React.useRef(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, dock, target, pending]);
  function layout(next) {
    position(next);
    move(null);
    localStorage.setItem("studio.layout", next);
  }
  function ask(text) {
    if (!text.trim()) return;
    play(false);
    if (dock === "off") layout(innerWidth < 950 ? "float" : "right");
    if (!page) {
      create(text);
      selectTab(0);
      select("overview");
      return;
    }
    let patch = null,
      reply = "";
    const current =
      page === 1 && tab === 0 && c.parts.find((x) => x.id === focus);
    const obj = text.match(/^(内容|标题)[：: ]+(.+)/s);
    const match = text.match(/^(名称|改名|任务|思想|资源)[：: ]+(.+)/s);
    if (obj && current) {
      patch = {
        parts: c.parts.map((x) =>
          x === current
            ? { ...x, [obj[1] === "内容" ? "body" : "name"]: obj[2].trim() }
            : x,
        ),
      };
    } else if (match) {
      patch = {
        [{
          名称: "title",
          改名: "title",
          任务: "task",
          思想: "thought",
          资源: "resource",
        }[match[1]]]: match[2].trim(),
      };
    } else if (/复核|必须比较/.test(text) && !/为什么/.test(text))
      patch = { required: !/取消|移除|关闭/.test(text) };
    else if (/验收结果|为什么/.test(text) && res)
      reply =
        "冻结版本 v" +
        v.id +
        " · " +
        time(m) +
        "\n" +
        res.note +
        "\n" +
        (res.status === "遗漏"
          ? "建议加入复核，再从相同起点运行。"
          : "任务要求：" + res.request.验收);
    else if (/建议|检查/.test(text)) {
      reply = c.required
        ? "已要求前后比较。建议用「企稳后转弱」反例检查，避免把复核写成固定看多。"
        : "系统允许只提交指数变化。建议补充相对表现比较。";
      if (!c.required) patch = { required: true };
    } else
      reply =
        "编辑对象时输入「内容：新正文」或「标题：新名称」。模板演示支持「检查系统」「加入复核」「取消复核」或「任务：新内容」。也可用「名称」「思想」「资源」加冒号提出替换。";
    if (
      patch &&
      (("task" in patch && !c.parts.some((p) => p.id === "live")) ||
        ("resource" in patch && !c.parts.some((p) => p.id === "log")))
    ) {
      patch = null;
      reply = "请先创建任务或资源，再在左侧选中它并输入「内容：新正文」。";
    }
    if (patch && Object.keys(patch).every((k) => c[k] === patch[k])) {
      patch = null;
      reply = "草稿已包含该设置。";
    }
    save({
      chat: [...a.chat, text, reply || "已准备一项修改，请检查差异。"],
      pending: patch ? { patch, base: c } : a.pending,
    });
  }
  function apply() {
    if (JSON.stringify(c) !== JSON.stringify(pending.base)) {
      notify("草稿已改变，请重新提出建议");
      return;
    }
    save(
      {
        c: update(c, pending.patch),
        pending: null,
        undo: c,
        chat: [...a.chat, "应用修改", "草稿已更新，已冻结版本保持不变。"],
      },
      1,
    );
    selectTab(0);
    select(
      pending.patch.parts
        ? pending.patch.parts.find(
            (x, j) => JSON.stringify(x) !== JSON.stringify(c.parts[j]),
          )?.id
        : pending.patch.task
          ? "live"
          : pending.patch.resource
            ? "log"
            : "overview",
    );
    if (innerWidth < 950) layout("off");
  }
  const fields = {
    task: "盘中任务",
    resource: "观察日志",
    title: "系统名称",
    thought: "交易思想",
    required: "企稳复核",
  };
  function switchTo(j) {
    select("overview");
    play(false);
    selectTab(items[j].c.parts.some((x) => x.kind === "task") ? 3 : 0);
    set({ ...db, idx: j, page: 1 });
  }
  function navigate(k) {
    if (k === 1 || k === 5) {
      go(5);
      return;
    }
    if (k === 2) {
      go(HISTORY);
      return;
    }
    selectTab(0);
    go(k);
  }
  const [drag, begin] = useState(null);
  const panel = !history && (
    <section
      className={"assistant " + dock}
      style={dock === "float" && pt ? pt : null}
    >
      <div
        className="bar"
        onPointerDown={(e) => {
          if (dock !== "float" || e.target.closest("button")) return;
          let b = e.currentTarget.parentElement.getBoundingClientRect();
          begin([e.clientX - b.x, e.clientY - b.y]);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag)
            move({
              left: Math.max(
                0,
                Math.min(
                  innerWidth - e.currentTarget.offsetWidth,
                  e.clientX - drag[0],
                ),
              ),
              top: Math.max(
                0,
                Math.min(
                  innerHeight - e.currentTarget.parentElement.offsetHeight,
                  e.clientY - drag[1],
                ),
              ),
            });
        }}
        onLostPointerCapture={() => begin(null)}
      >
        <Sparkles /> 研究助手
        <span />
        {[
          ["left", "停靠左侧", PanelLeft],
          ["float", "浮动窗口", PictureInPicture2],
          ["right", "停靠右侧", PanelRight],
          ["off", "收起助手", X],
        ].map(([d, label, I]) => (
          <button
            key={d}
            className={dock === d ? "lit" : ""}
            title={label}
            onClick={() => layout(d)}
          >
            <I />
          </button>
        ))}
      </div>
      <div className="context">
        <Paperclip />
        {page
          ? c.title +
            " / " +
            (page === 1 && tab === 0
              ? c.parts.find((x) => x.id === focus)?.name || menu[page][0]
              : menu[page][0])
          : "工作空间 · 新对话"}
      </div>
      <div className="messages">
        {!page ? (
          <>
            <div className="orb">
              <Sparkles />
            </div>
            <h2>想研究什么交易想法？</h2>
            <p>
              描述你想观察的市场现象，我会用案例模板整理成可编辑的系统草稿。
            </p>
            <button className="starter" onClick={() => navigate(2)}>
              <History />
              查看机器人历史案例
            </button>
          </>
        ) : (
          messages.map((x, k) => (
            <div className={k % 2 ? "ai" : "me"} key={k}>
              {k % 2 ? <Sparkles /> : null}
              {x}
            </div>
          ))
        )}
        {pending && (
          <div className="patch">
            <b>修改建议</b>
            {Object.entries(pending.patch).map(([k, value]) => (
              <div key={k}>
                {k === "parts" ? (
                  value.map(
                    (p, j) =>
                      JSON.stringify(p) !==
                        JSON.stringify(pending.base.parts[j]) && (
                        <div key={p.id}>
                          <b>{pending.base.parts[j].name}</b>
                          <p>{p.name}</p>
                          {p.body}
                        </div>
                      ),
                  )
                ) : (
                  <>
                    <p>{fields[k]}</p>
                    <del>{String(pending.base[k])}</del>
                    <div>＋ {String(value)}</div>
                  </>
                )}
              </div>
            ))}
            <div className="actions">
              <button onClick={() => save({ pending: null })}>忽略</button>
              <button className="primary" onClick={apply}>
                应用到草稿
              </button>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {page > 0 && (
        <div className="chips">
          <button
            onClick={() => ask(page === 2 ? "请解释这次验收结果" : "检查系统")}
          >
            {page === 2 ? "解释判断" : "检查系统"}
          </button>
          {c.parts.length > 0 && (
            <button onClick={() => ask(c.required ? "取消复核" : rule)}>
              {c.required ? "取消复核" : "加入复核"}
            </button>
          )}
        </div>
      )}
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) {
            ask(input.trim());
            setInput("");
          }
        }}
      >
        <textarea
          aria-label="与研究助手对话"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form.requestSubmit();
            }
          }}
          placeholder={
            page
              ? "输入「内容：…」或「检查系统」"
              : "例如，建立一个节点交易系统…"
          }
        />
        <div className="flex">
          <small>
            <Cpu /> 本地模板 · 未接入模型
          </small>
          <span />
          <button title="发送" disabled={!input.trim()}>
            <ArrowUp />
          </button>
        </div>
      </form>
    </section>
  );
  return (
    <>
      {creating && (
        <NewSystem
          items={items}
          close={() => createDialog(false)}
          submit={(title, description) => {
            createDialog(false);
            create("", null, { title, description });
          }}
        />
      )}
      {notice && <div className="notice">{notice}</div>}
      <header>
        <Mark />
        <b>Trade Studio</b>
        <div className="divider" />
        <button onClick={() => navigate(0)}>个人工作空间</button>
        {page > 0 && !history && !a.archived && (
          <>
            <ChevronRight />
            <select
              aria-label="当前系统"
              value={idx}
              onChange={(e) => {
                const j = +e.target.value;
                if (page === 1) switchTo(j);
                else {
                  play(false);
                  set({ ...db, idx: j });
                }
              }}
            >
              {items.map(
                (it, j) =>
                  !it.archived && (
                    <option value={j} key={j}>
                      {it.c.title}
                    </option>
                  ),
              )}
            </select>
            <em>{dirty && (page === 1 || !v) ? "草稿" : "v" + v.id}</em>
          </>
        )}
        <span />
        <small>
          <i />
          演示环境
        </small>
        {!history && (
          <button
            className="assistButton"
            onClick={() =>
              layout(
                dock === "off" ? (innerWidth < 950 ? "float" : "right") : "off",
              )
            }
          >
            <Sparkles />
            研究助手
          </button>
        )}
      </header>
      <div className="shell">
        <nav>
          {menu.map(([name, I], k) => (
            <button
              key={name}
              className={(listing ? k === 1 : k === page) ? "selected" : ""}
              onClick={() => navigate(k)}
            >
              <I />
              {name}
            </button>
          ))}
          <span />
          <button
            title="新建系统"
            onClick={() => {
              create("");
            }}
          >
            <Plus />
            新建
          </button>
        </nav>
        {dock === "left" && panel}
        <main key={db.page + "-" + idx}>
          {history ? (
            <CaseReplay
              test={v && !a.archived ? () => go(2) : null}
              version={v?.id}
              title={c.title}
              step={db.caseStep}
              onStep={(caseStep) => set({ ...db, caseStep })}
            />
          ) : listing ? (
            <Library
              items={items}
              open={switchTo}
              create={create}
              archive={archive}
              copy={(k) => create("", items[k].c)}
            />
          ) : page === 0 ? (
            <div className="home">
              <div className="banner">
                <Hero />
                <small>TRADE STUDIO　 /　 RESEARCH</small>
                <h1>交易研究工作台</h1>
                <p>从一个想法开始，逐步验证你的交易系统。</p>
                <button onClick={() => create("")}>
                  <Plus />
                  新建空白系统
                </button>
              </div>
              <button className="caseLink" onClick={() => navigate(2)}>
                <History />
                案例回放 · 机器人分歧与修复
                <span />
                <ArrowRight />
              </button>
              <h3>
                我的交易系统　
                <small>{items.filter((it) => !it.archived).length}</small>
              </h3>
              <div className="library">
                {!items.some((it) => !it.archived) ? (
                  <div className="empty">
                    <Layers />
                    创建后，系统和版本将保存在本机浏览器。
                  </div>
                ) : (
                  items.map(
                    (it, k) =>
                      !it.archived && (
                        <button key={k} onClick={() => switchTo(k)}>
                          <Layers />
                          {it.c.title}
                          <span />
                          <small>
                            {it.vs.length} 个版本 · {it.results.length}{" "}
                            次合成测试
                          </small>
                          <ChevronRight />
                        </button>
                      ),
                  )
                )}
              </div>
              <p>历史案例可独立查看。冻结系统后可用合成行情测试复核要求。</p>
            </div>
          ) : (
            <div className="work">
              {page === 1 && (
                <Editor
                  key={idx}
                  {...{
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
                  }}
                />
              )}
              {page >= 2 && (!v || a.archived) && (
                <div className="box">
                  <h2>{page === 2 ? "合成规则测试" : menu[page][0]}</h2>
                  <p>这里需要一个已冻结的系统版本。历史案例可以直接查看。</p>
                  <div className="flex wrap">
                    <button className="primary" onClick={() => navigate(2)}>
                      查看历史案例
                    </button>
                    <button
                      onClick={() => (a.archived ? go(5) : switchTo(idx))}
                    >
                      {a.archived ? "选择交易系统" : "编辑与冻结系统"}
                    </button>
                  </div>
                </div>
              )}
              {page === 2 && v && !a.archived && (
                <>
                  <button onClick={() => navigate(2)}>查看历史案例</button>
                  <p>
                    合成规则测试只检查指数企稳前后有没有比较方向相对强度。结果由「模拟主动提交复核」和冻结版本的复核开关决定，不解析其他规则，不产生买卖。
                  </p>
                  <div className="flex wrap">
                    <h2>合成规则测试 · 逆势走强</h2>
                    <em>演示行情 · v{v.id}</em>
                    <span />
                    <button
                      onClick={() => {
                        play(false);
                        save({ m: -1 });
                      }}
                    >
                      <RotateCcw />
                      重置时间
                    </button>
                  </div>
                  <div className="flex wrap controls">
                    <select
                      disabled={m !== -1}
                      value={s}
                      onChange={(e) => save({ s: +e.target.value })}
                    >
                      {scenarios.map((x, k) => (
                        <option value={k} key={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                    <label className="check">
                      <input
                        type="checkbox"
                        disabled={m !== -1}
                        checked={!!a.provided}
                        onChange={(e) => save({ provided: e.target.checked })}
                      />
                      模拟主动提交复核
                    </label>
                    <span />
                    <b className="clock">{time(m)}</b>
                    <button
                      disabled={done}
                      onClick={() => {
                        play(false);
                        advance(m < 0 ? 0 : m === 18 ? 240 : m + 1);
                      }}
                    >
                      {done
                        ? "已结束"
                        : m === 18
                          ? "至收盘"
                          : m < 0
                            ? "开盘"
                            : "+1 分"}
                    </button>
                    <button
                      disabled={done}
                      onClick={() => {
                        play(false);
                        advance(m < 3 ? 3 : m < 18 ? 18 : 240);
                      }}
                    >
                      下一事件
                      <ChevronsRight />
                    </button>
                    <button
                      className="primary"
                      disabled={done}
                      onClick={() => play(!playing)}
                    >
                      {playing ? <Pause /> : <Play />}
                      {playing ? "暂停" : "播放"}
                    </button>
                  </div>
                  <div className="split wide">
                    <div>
                      <div className="box">
                        <div className="flex">
                          <b>相对昨收涨跌幅</b>
                          <span />
                          <small>
                            机器人　
                            {res.request.当时可见行情.at(-1)?.方向 ?? "—"}%
                          </small>
                          <small>
                            指数　{res.request.当时可见行情.at(-1)?.指数 ?? "—"}
                            %
                          </small>
                        </div>
                        <Chart
                          lines={["方向", "指数"].map((k) =>
                            res.request.当时可见行情.map((q) => q[k]),
                          )}
                          labels={Array.from({ length: 19 }, (_, j) => time(j))}
                        />
                        <p>
                          合成分钟快照 · 09:30 至
                          09:48，未企稳场景另有收盘检查。
                        </p>
                      </div>
                      <div className="box">
                        <h3>决策时间线</h3>
                        {[-1, 3, 18, 240]
                          .filter((t) => t <= m)
                          .reverse()
                          .map((t) => {
                            let r = review(v, s, t, a.provided);
                            return (
                              <div className="line" key={t}>
                                <b>{time(t)}</b>
                                <div>
                                  <em>{r.status}</em>
                                  <p>{r.note}</p>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                    <div>
                      <div className="box">
                        <small>研究侧 · 交易任务不可见</small>
                        <textarea
                          disabled={m !== -1}
                          value={a.q}
                          onChange={(e) => save({ q: e.target.value })}
                        />
                        <p>
                          自由备注仅用于人工复核。自动检查固定为企稳前后比较。
                        </p>
                        <h3>当前验收 · {res.status}</h3>
                        <p>{res.note}</p>
                        <details>
                          <summary>交易侧输入与规则</summary>
                          <pre>{JSON.stringify(res.request, null, 2)}</pre>
                        </details>
                        {done && (
                          <>
                            <button
                              className="hint"
                              onClick={() => ask("请解释这次验收结果。")}
                            >
                              讨论本次判断 <ArrowRight />
                            </button>
                            {!v.required && (
                              <button
                                className="primary"
                                onClick={() => ask(rule)}
                              >
                                建议加入复核
                              </button>
                            )}
                            {old && (
                              <button className="primary" onClick={() => go(3)}>
                                对比两次运行
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
              {page === 3 && v && !a.archived && (
                <>
                  <h2>同起点对照</h2>
                  <p>
                    匹配最近两份不同版本、相同场景、验收问题与模拟响应设置的完整记录。只检查执行要求。
                  </p>
                  {old ? (
                    <div className="split">
                      {[old, latest].map((r) => (
                        <div key={r.v} className="box">
                          <h3>
                            v{r.v}　{r.status}
                          </h3>
                          <p>{r.request.验收}</p>
                          <hr />
                          <b>{scenarios[r.s]}</b>
                          <p>{r.note}</p>
                          <small>合成行情 · 无 API 成本</small>
                          <details>
                            <summary>查看输入快照</summary>
                            <pre>{JSON.stringify(r.request, null, 2)}</pre>
                          </details>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="box">
                      还需要两个版本的完整合成测试记录。用同一场景复跑修改后的系统。
                    </div>
                  )}
                  <div className="actions">
                    <button onClick={() => go(2)}>回到合成规则测试</button>
                    <button className="primary" onClick={() => go(4)}>
                      创建长期实验
                      <ArrowRight />
                    </button>
                  </div>
                  <h3>已完成的合成测试</h3>
                  {a.results.map((r, k) => (
                    <details key={k}>
                      <summary>
                        v{r.v}　{scenarios[r.s]}　{r.status}
                      </summary>
                      <p>{r.q}</p>
                      <pre>{JSON.stringify(r, null, 2)}</pre>
                    </details>
                  ))}
                </>
              )}
              {page === 4 && v && !a.archived && (
                <>
                  <h2>三个月模拟实验</h2>
                  <p>
                    演示数据 · 12 周合成样本，每周一次观察。初始 10 万元，每笔 2
                    万元，往返成本按 0.2%
                    计。模拟每周末退出，未考虑盘中波动与实际成交限制。
                  </p>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!a.skip}
                      onChange={(e) =>
                        save({ skip: e.target.checked, exp: null })
                      }
                    />
                    实验假设 ·
                    仅在复核明确显示转弱时跳过交易（独立于系统验收规则）
                  </label>
                  <div className="flex wrap">
                    {vs.map((x) => (
                      <button
                        key={x.id}
                        className={exp === x ? "primary" : ""}
                        onClick={() => save({ exp: x.id })}
                      >
                        运行 v{x.id}
                        <Play />
                      </button>
                    ))}
                  </div>
                  {stats && (
                    <>
                      <div className="cards metrics">
                        {[
                          ["期末净值", stats.cash.toLocaleString() + " 元"],
                          ["周末最大回撤", (stats.dd * 100).toFixed(2) + "%"],
                          [
                            "完成交易",
                            stats.rows.filter((r) => !r.skip).length + " / 12",
                          ],
                        ].map(([k, t]) => (
                          <div className="box" key={k}>
                            <small>{k}</small>
                            <h2>{t}</h2>
                          </div>
                        ))}
                      </div>
                      <div className="split wide">
                        <div className="box">
                          <b>累计收益率 · %</b>
                          <Chart
                            labels={Array.from(
                              { length: 13 },
                              (_, j) => "W" + j,
                            )}
                            lines={[
                              [
                                0,
                                ...stats.rows.map(
                                  (r) => +(r.cash / 1000 - 100).toFixed(3),
                                ),
                              ],
                            ]}
                          />
                        </div>
                        <div className="box">
                          <h3>归因示例 · v{exp.id}</h3>
                          <p>
                            {!a.skip
                              ? "未启用转弱过滤。两版仅验收规则不同，所以成交和盈亏相同。"
                              : exp.required
                                ? "演示规则在复核发现相对表现转弱时跳过交易，同时错过第 6 周上涨。"
                                : "模拟提交均未提供前后对比，当前任务仍然通过。应复查其对判断的影响。"}
                          </p>
                          <p>
                            合成样本用于检查报告与计算，不能证明策略有效。文档修改不会改变预设行情和成交逻辑。
                          </p>
                        </div>
                      </div>
                      <h3>每周明细 · 点击查看依据</h3>
                      {stats.rows.map((r) => (
                        <details key={r.week}>
                          <summary>
                            第 {r.week} 周　
                            {r.skip ? "放弃参与" : "模拟买入并于周末卖出"}
                            　净盈亏 {r.pnl} 元
                          </summary>
                          <p>
                            {r.check.status} · {r.check.note}
                          </p>
                          <p>
                            样本涨跌幅 {r.pct}% ·{" "}
                            {r.skip ? "无成交" : "成本 40 元"} · 余额 {r.cash}{" "}
                            元
                          </p>
                        </details>
                      ))}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </main>
        {dock !== "left" && dock !== "off" && panel}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
