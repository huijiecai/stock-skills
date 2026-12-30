import test from "node:test";
import assert from "node:assert/strict";
import { system, update, check, object } from "./systems.js";
import { examples } from "./engine.js";
import { bind, schedule, scheduleError, when } from "./workflow.js";
import { setAccess } from "./dependencies.js";
const c = system(examples[0]);
const lookup = (s, id) => s.parts.find((x) => x.id === id);
test("旧样例将阶段、触发方式与事件区分开，不改写原任务", () => {
  const before = JSON.stringify(c);
  assert.equal(when(schedule(c, lookup(c, "pre"))), "交易日 08:50");
  assert.equal(schedule(c, lookup(c, "scan")).interval, 30);
  assert.equal(schedule(c, lookup(c, "live")).mode, "事件");
  const manual = schedule(system(""), object("task", "live", "任务"));
  assert.equal(manual.mode, "手动");
  assert.equal(manual.stage, "未分组");
  assert.equal(JSON.stringify(c), before);
});
test("轮询时间和事件条件校验", () => {
  const s = schedule(c, lookup(c, "scan"));
  assert.equal(scheduleError(s), "");
  for (const p of [
    { interval: -1 },
    { interval: 0.1 },
    { start: "16:00" },
    { end: "" },
    { mode: "事件", event: " " },
  ])
    assert.ok(scheduleError({ ...s, ...p }));
});
test("多次引用只连一次，读、写、方法和授权互相独立", () => {
  const task = object("task", "test", "测试");
  const linked = bind(
    task,
    "@读取「每日预案」 @读取「每日预案」 @写入「每日预案」 @调用「方向与个股快照」 @参考「逆势走强后的二次检验」 @遵守「数据完整性」",
    c.parts,
  );
  assert.deepEqual(linked.read, ["plan", "breadth", "repair", "coverage"]);
  assert.deepEqual(linked.write, ["plan"]);
  const readOnly = bind(linked, "@读取「每日预案」", c.parts);
  assert.deepEqual(readOnly.read, ["plan"]);
  assert.deepEqual(readOnly.write, []);
});
test("重命名和解绑按任务引用同步，冻结源对象保留原值", () => {
  const renamed = update(c, {
    parts: c.parts.map((x) =>
      x.id === "plan" ? { ...x, name: "当日预案" } : x,
    ),
  });
  assert.match(lookup(renamed, "live").body, /@读取「当日预案」/);
  assert.match(lookup(c, "live").body, /@读取「每日预案」/);
  const detached = update(renamed, {
    parts: setAccess(renamed, "plan", "live", "read", false),
  });
  assert.doesNotMatch(lookup(detached, "live").body, /@读取「当日预案」/);
  assert.ok(!lookup(detached, "live").read.includes("plan"));
  assert.deepEqual(check(detached), []);
  assert.ok(check(update(c, { task: "@读取「不存在的对象」" })).length);
});
