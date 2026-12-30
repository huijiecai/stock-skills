import { test } from "node:test";
import assert from "node:assert/strict";
import { system, update, check } from "./systems.js";
import { examples } from "./engine.js";
import { example, validation, matches, guardResult, newRule } from "./rules.js";
import { scheduleError, when } from "./workflow.js";
const c = system(examples[0]);
const sample = example(c);
const task = { ...sample, trigger: when(sample.schedule) };
const s = task.schedule;
const groups = s.extra[0].groups;
test("盘中看盘示例自包含，写入草稿不影响原系统", () => {
  const n = update(c, { parts: [...c.parts, task] });
  assert.deepEqual(check(n), []);
  assert.equal(c.parts.filter((x) => x.kind === "task").length, 8);
  assert.ok(when(s).includes("60 秒"));
  assert.ok(when(s).includes("且"));
  assert.equal(example(system("")), null);
});
test("组合触发使用组内且组间或，缺值不能满足阈值", () => {
  assert.equal(matches(groups, [[1, 59]]), false);
  assert.equal(matches(groups, [[1, 60]]), true);
  assert.equal(matches(groups, [[2]]), false);
  const other = [...groups, [{ op: "≤", limit: "-2" }]];
  assert.equal(matches(other, [[], [-2]]), true);
  assert.equal(matches(other, [[], [""]]), false);
  assert.equal(matches(other, [[1, 59], [-1]]), false);
});
test("检查所有调度规则，兼容原有单条配置", () => {
  assert.equal(scheduleError(s), "");
  assert.equal(scheduleError({ ...newRule(), stage: "盘前" }), "");
  assert.ok(scheduleError({ ...s, extra: [newRule("事件")] }));
  assert.ok(
    scheduleError({
      ...s,
      extra: [{ mode: "事件", groups: [[{ field: "", limit: 1 }]] }],
    }),
  );
});
test("主动取消仅限授权，检查来源失效阻止冻结", () => {
  assert.equal(task.dynamic.cancel, false);
  assert.ok(
    validation({ ...task, dynamic: { enabled: true, max: 0 } }, c.parts),
  );
  const broken = { ...task, read: task.read.filter((x) => x !== "quotes") };
  assert.ok(validation(broken, c.parts));
  assert.ok(
    check({ ...c, parts: [...c.parts, broken] }).some((x) =>
      x.includes("检查证据"),
    ),
  );
});
test("买入时同时检查每轮与买入要求，非买入时不误触发", () => {
  const evidence = { quotes: true };
  assert.deepEqual(
    guardResult(task.guards, "提交买入前", evidence).map((x) => x.pass),
    [true, false],
  );
  assert.deepEqual(
    guardResult(task.guards, "更新预期前", evidence).map((x) => x.pass),
    [true],
  );
});
