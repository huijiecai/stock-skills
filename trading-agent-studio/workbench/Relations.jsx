import React, { useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Position,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Database, ListChecks, Focus, Network } from "lucide-react";
import { schedule, when } from "./workflow.js";
import { ordered } from "./Stages";
import { trace } from "./dependencies";

export default function Relations({ config: c, active, pick, edit, show }) {
  const tasks = ordered(c).flatMap((x) => x.rows.map((y) => y.t)),
    resources = c.parts.filter((x) => x.kind === "resource");
  const all = [...tasks, ...resources];
  const center = all.find((x) => x.id === active) || tasks[0] || resources[0];
  const [wide, expand] = useState(false);
  const [small, resize] = useState(() => window.innerWidth < 650);
  const board = React.useRef(null);
  React.useEffect(() => {
    if (!board.current) return;
    const observer = new ResizeObserver((entries) =>
      resize(entries[0].contentRect.width < 535),
    );
    observer.observe(board.current);
    return () => observer.disconnect();
  }, [!!center]);
  const portrait = small && !wide;
  if (!center) return <p>请先创建任务或资源。</p>;
  const isTask = center.kind === "task";
  const ins = (t) =>
    resources.filter((x) => c.global.includes(x.id) || t.read.includes(x.id));
  const outs = (t) => resources.filter((x) => t.write.includes(x.id));
  const left = isTask ? ins(center) : trace(c, center.id).writers;
  const right = isTask ? outs(center) : trace(c, center.id).direct;
  const nodes = [],
    edges = [];
  function node(x, id, column, row, side) {
    const count = side === "left" ? left.length : right.length;
    const index = row + (count - 1) / 2;
    const col = count % 2 && index === count - 1 ? 0 : (index % 2) - 0.5;
    const depth =
      side === "left"
        ? Math.ceil(count / 2) - Math.floor(index / 2)
        : Math.floor(index / 2) + 1;

    const task = x.kind === "task",
      s = task ? schedule(c, x) : null;
    nodes.push({
      id,
      type: side === "left" ? "input" : side === "right" ? "output" : "default",
      position: portrait
        ? {
            x: side ? col * 178 : 0,
            y: side ? (side === "left" ? -1 : 1) * (45 + depth * 94) : 0,
          }
        : { x: column * 295, y: row * 105 },
      sourcePosition: portrait
        ? Position.Bottom
        : wide && !task
          ? Position.Left
          : Position.Right,
      targetPosition: portrait
        ? Position.Top
        : wide && task
          ? Position.Right
          : Position.Left,
      className:
        (task ? "jobNode" : "dataNode") + (center === x ? " coreNode" : ""),
      data: {
        key: x.id,
        label: (
          <div title={x.name}>
            <small>
              {task ? <ListChecks /> : <Database />}
              {task
                ? s.stage + " · " + (s.extra?.length ? "组合" : s.mode)
                : x.mode +
                  " · " +
                  (side === "left"
                    ? "输入"
                    : side === "right"
                      ? "输出"
                      : "资源")}
            </small>
            <b>{x.name}</b>
            {task && <small>{when(s)}</small>}
          </div>
        ),
      },
    });
  }
  function link(source, target, write) {
    const color = write ? "#169486" : "#526fcd";
    const hot = !wide || source === center.id || target === center.id;
    edges.push({
      source,
      target,
      id: source + "-" + target,
      style: {
        stroke: color,
        strokeWidth: hot ? 1.9 : 1,
        opacity: hot ? 1 : 0.16,
      },
      markerEnd: { type: MarkerType.ArrowClosed, color },
      pathOptions: { curvature: write ? 0.1 : 0.5 },
      label: wide || portrait ? "" : write ? "写入" : "读取",
      labelStyle: { fontSize: 12, fill: color },
    });
  }
  if (wide) {
    tasks.forEach((t, i) => {
      node(t, t.id, 0, i);
      ins(t).forEach((x) => link(x.id, t.id, false));
      outs(t).forEach((x) => link(t.id, x.id, true));
    });
    resources.forEach((x, i) => node(x, x.id, 1.5, i));
  } else {
    node(center, center.id, 1, 0);
    left.forEach((x, i) => {
      node(x, "in-" + x.id, 0, i - (left.length - 1) / 2, "left");
      link("in-" + x.id, center.id, !isTask);
    });
    right.forEach((x, i) => {
      node(x, "out-" + x.id, 2, i - (right.length - 1) / 2, "right");
      link(center.id, "out-" + x.id, isTask);
    });
  }
  function inspect() {
    if (isTask) edit(center);
    else show(center.id);
  }
  return (
    <div className="canvasWrap">
      <div className="flex wrap boardBar">
        <select
          aria-label="画布中心"
          value={center.id}
          onChange={(e) => pick(e.target.value)}
        >
          {[tasks, resources].map((items, i) => (
            <optgroup key={i} label={i ? "资源" : "任务"}>
              {items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          className={!wide ? "selected" : ""}
          onClick={() => expand(false)}
        >
          <Focus />
          局部
        </button>
        <button className={wide ? "selected" : ""} onClick={() => expand(true)}>
          <Network />
          全图
        </button>
        <span />
        <button className="primary" onClick={inspect}>
          {isTask ? "配置任务" : "查看资源"}
        </button>
      </div>
      <div ref={board} className={portrait ? "board vertical" : "board"}>
        <ReactFlow
          key={
            wide
              ? "wide"
              : center.id + portrait + left.length + "-" + right.length
          }
          fitView
          fitViewOptions={{ padding: 0.12, maxZoom: 1.2 }}
          minZoom={0.12}
          nodes={nodes}
          edges={edges}
          nodesConnectable={false}
          deleteKeyCode={null}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, n) => {
            if (n.data.key === center.id) inspect();
            else pick(n.data.key);
          }}
        >
          <Background color="#bdc8df" gap={20} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <div className="flex wrap boardNote">
        <b>读取</b>
        <b>写入</b>连线只表示资料流向。点击节点聚焦，再点一次打开配置。
      </div>
    </div>
  );
}
