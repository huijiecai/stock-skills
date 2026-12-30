import React, { useState } from "react";
import { signal, newRule, matches, guardResult } from "./rules";
import { modes, when } from "./workflow.js";
import "./rules.css";
const replace = (xs, i, x) => xs.map((v, j) => (i === j ? x : v));
const omit = (xs, i) => xs.filter((_, j) => i !== j);
const stages = ["每次判断", "提交买入前", "提交卖出前", "更新预期前"];
function SignalGroups({ groups, set }) {
  const [values, fill] = useState([]);
  return (
    <div>
      {groups.map((g, i) => (
        <section className="signalGroup" key={i}>
          <small>
            {i ? "或 · " : ""}第 {i + 1} 组，以下条件同时满足
          </small>
          {g.map((item, j) => {
            const patch = (v) =>
              set(replace(groups, i, replace(g, j, { ...item, ...v })));
            return (
              <div key={j} className="signalRow">
                <input
                  aria-label="指标名称"
                  placeholder="指标与周期，如板块 1 分钟涨幅"
                  value={item.field}
                  onChange={(e) => patch({ field: e.target.value })}
                />
                <select
                  aria-label="比较方式"
                  value={item.op}
                  onChange={(e) => patch({ op: e.target.value })}
                >
                  {["≥", "≤", ">", "<"].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
                <input
                  type="number"
                  aria-label="阈值"
                  placeholder="阈值"
                  value={item.limit}
                  onChange={(e) => patch({ limit: e.target.value })}
                />
                <input
                  aria-label="单位"
                  value={item.unit}
                  onChange={(e) => patch({ unit: e.target.value })}
                />
                <button
                  title="删除条件"
                  onClick={() => {
                    fill([]);
                    set(
                      g.length === 1
                        ? omit(groups, i)
                        : replace(groups, i, omit(g, j)),
                    );
                  }}
                >
                  ×
                </button>
              </div>
            );
          })}
          <button onClick={() => set(replace(groups, i, [...g, signal()]))}>
            ＋ 且
          </button>
        </section>
      ))}
      <button onClick={() => set([...groups, [signal()]])}>
        ＋ 或者另一组
      </button>
      <details>
        <summary>用模拟值试算触发条件</summary>
        {groups.map((g, i) =>
          g.map((x, j) => (
            <label key={i + ":" + j}>
              {x.field || "未命名指标"}（{x.unit}）
              <input
                type="number"
                placeholder="当前值"
                value={values[i]?.[j] ?? ""}
                onChange={(e) =>
                  fill({
                    ...values,
                    [i]: { ...values[i], [j]: e.target.value },
                  })
                }
              />
            </label>
          )),
        )}
        <b>
          {matches(groups, values) ? "满足本条事件条件" : "未满足或缺少数据"}
        </b>
      </details>
    </div>
  );
}
export function ScheduleRules({ s, set }) {
  const { stage, condition, extra = [], ...main } = s;
  const rows = [main, ...extra];
  function update([first, ...rest]) {
    set({ ...first, stage, condition, extra: rest });
  }
  return (
    <>
      <small>
        任一规则可独立触发。轮询每次调用
        AI，组合信号先检查再调用。此处只配置和试算。
      </small>
      {rows.map((r, i) => {
        const patch = (v) => update(replace(rows, i, { ...r, ...v }));
        return (
          <section key={i} className="ruleCard">
            <div className="flex wrap">
              <b>
                {i ? "或 · " : ""}规则 {i + 1}
              </b>
              <span />
              {rows.length > 1 && (
                <button onClick={() => update(omit(rows, i))}>删除规则</button>
              )}
            </div>
            <div className="switchModes">
              {modes.map((m) => (
                <button
                  key={m}
                  className={r.mode === m ? "selected" : ""}
                  onClick={() => patch({ mode: m })}
                >
                  {m}
                </button>
              ))}
            </div>
            {r.mode === "定时" && (
              <label>
                每个交易日 · 北京时间
                <input
                  type="time"
                  value={r.time}
                  onChange={(e) => patch({ time: e.target.value })}
                />
              </label>
            )}
            {r.mode === "事件" &&
              (r.groups?.length ? (
                <>
                  <SignalGroups
                    groups={r.groups}
                    set={(groups) => patch({ groups })}
                  />
                  <button onClick={() => patch({ groups: [] })}>
                    改用事件描述
                  </button>
                </>
              ) : (
                <>
                  <label>
                    触发事件
                    <input
                      value={r.event}
                      placeholder="描述触发事件"
                      onChange={(e) => patch({ event: e.target.value })}
                    />
                  </label>
                  <button onClick={() => patch({ groups: [[signal()]] })}>
                    配置组合信号
                  </button>
                </>
              ))}
            {r.mode === "轮询" && (
              <>
                <div className="timePair">
                  {["start", "end"].map((k) => (
                    <label key={k}>
                      {k === "start" ? "开始时间" : "结束时间"}
                      <input
                        type="time"
                        value={r[k]}
                        onChange={(e) => patch({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  间隔（秒）
                  <input
                    type="number"
                    min="1"
                    value={r.interval}
                    onChange={(e) => patch({ interval: e.target.value })}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={r.lunch}
                    onChange={(e) => patch({ lunch: e.target.checked })}
                  />{" "}
                  跳过 11:30–13:00 午休
                </label>
              </>
            )}
            {r.mode === "手动" && <p>仅由用户主动启动此规则。</p>}
          </section>
        );
      })}
      <button onClick={() => update([...rows, newRule()])}>
        ＋ 添加调度规则
      </button>
    </>
  );
}
export function GuardEditor({ c, draft, dynamic, allow, guards, set }) {
  const sources = c.parts.filter(
    (x) =>
      ["resource", "tool"].includes(x.kind) &&
      x.enabled !== false &&
      draft.read.includes(x.id),
  );
  const [stage, choose] = useState(stages[0]),
    [evidence, mark] = useState({});
  const results = guardResult(guards, stage, evidence);
  return (
    <>
      <h3>AI 动态关注</h3>
      <small>
        只授权本任务创建的临时条件。AI 无权修改固定调度、强制检查和系统纪律。
      </small>
      <label>
        <input
          type="checkbox"
          checked={dynamic.enabled}
          onChange={(e) => allow({ ...dynamic, enabled: e.target.checked })}
        />{" "}
        允许 AI 添加临时触发条件
      </label>
      {dynamic.enabled && (
        <section className="ruleCard">
          <div className="flex wrap">
            {[
              ["modify", "允许修改"],
              ["cancel", "允许取消"],
            ].map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={dynamic[key]}
                  onChange={(e) =>
                    allow({ ...dynamic, [key]: e.target.checked })
                  }
                />{" "}
                {label}
              </label>
            ))}
          </div>
          <label>
            同时关注数量上限
            <input
              type="number"
              min="1"
              value={dynamic.max}
              onChange={(e) => allow({ ...dynamic, max: e.target.value })}
            />
          </label>
          <small>临时条件当日收盘失效。</small>
        </section>
      )}
      <div className="flex wrap">
        <h3>强制检查</h3>
        <span />
        <button
          onClick={() =>
            set([
              ...guards,
              {
                stage: stages[0],
                requirement: "",
                source: "",
                failure: "阻止提交",
              },
            ])
          }
        >
          ＋ 添加检查
        </button>
      </div>
      <small>
        为每项要求选择检查时机、所需证据与缺失处理。证据来自已引用的工具或输入资源。
      </small>
      {guards.map((g, i) => {
        const patch = (v) => set(replace(guards, i, { ...g, ...v }));
        return (
          <section className="ruleCard" key={i}>
            <div className="flex">
              <b>检查 {i + 1}</b>
              <span />
              <button onClick={() => set(omit(guards, i))}>删除检查</button>
            </div>
            <label>
              要求
              <input
                value={g.requirement}
                placeholder="例如，核对指数与市场宽度"
                onChange={(e) => patch({ requirement: e.target.value })}
              />
            </label>
            <label>
              证据来源
              <select
                value={g.source}
                onChange={(e) => patch({ source: e.target.value })}
              >
                <option value="">选择已关联的工具或输入资源</option>
                {sources.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="timePair">
              <label>
                检查时机
                <select
                  value={g.stage}
                  onChange={(e) => patch({ stage: e.target.value })}
                >
                  {stages.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                缺少证据时
                <select
                  value={g.failure}
                  onChange={(e) => patch({ failure: e.target.value })}
                >
                  {["阻止提交", "要求补查", "标记未知并等待"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>
        );
      })}
      {!!guards.length && (
        <details>
          <summary>模拟证据检查</summary>
          <p>勾选假设已有的证据。这里只检查来源是否齐备，不能验证内容质量。</p>
          <select
            aria-label="模拟检查时机"
            value={stage}
            onChange={(e) => choose(e.target.value)}
          >
            {stages.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          {sources
            .filter((x) => results.some((g) => g.source === x.id))
            .map((x) => (
              <label key={x.id}>
                <input
                  type="checkbox"
                  checked={!!evidence[x.id]}
                  onChange={(e) =>
                    mark({ ...evidence, [x.id]: e.target.checked })
                  }
                />{" "}
                {x.name}
              </label>
            ))}
          {!results.length && <p>此时没有需要检查的项目。</p>}
          {results.map((g, i) => (
            <p key={i}>
              {g.requirement} · {g.pass ? "证据已提供" : g.failure}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
export function Preview({ c, draft, s, dynamic, guards }) {
  return (
    <section className="contextSummary">
      <h3>本次任务将获得什么</h3>
      <small>
        以下根据当前草稿生成。实时数据、工具回执和之前的判断在运行时提供。
      </small>
      <details open>
        <summary>自动带入 · 交易理念</summary>
        <p>{c.thought || "尚未填写"}</p>
      </details>
      <details open>
        <summary>触发与执行要求</summary>
        <p>{when(s)}</p>
        {s.condition && <p>前提 · {s.condition}</p>}
        <p>{draft.body}</p>
        <p>
          {dynamic.enabled
            ? "可新增临时条件，上限 " +
              dynamic.max +
              " 项" +
              (dynamic.modify ? "，可修改" : "") +
              (dynamic.cancel ? "，可取消" : "")
            : "未授权 AI 增加临时条件"}
        </p>
        {guards.map((g, i) => (
          <p key={i}>
            {g.stage} · {g.requirement} ·{" "}
            {c.parts.find((x) => x.id === g.source)?.name || "缺少来源"} ·
            缺失时{g.failure}
          </p>
        ))}
      </details>
      <p>
        连续执行时自动延续此前的关键判断、证据和未决事项。研究笔记不会自动带入。
      </p>
    </section>
  );
}
