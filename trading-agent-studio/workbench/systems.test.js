import test from "node:test";
import assert from "node:assert/strict";
import { system, upgrade, update, references, check, V0 } from "./systems.js";
import { examples, draft } from "./engine.js";
test("空白系统不植入演示业务", () => {
  assert.deepEqual(system("").parts, []);
  assert.ok(check(system("")).length);
});
for (const example of [examples[0], V0])
  test(example, () => {
    const c = system(example);
    assert.deepEqual(check(c), []);
    const old = references(c, "method");
    assert.ok(old.length);
    const changed = update(c, {
      parts: c.parts.map((p) =>
        p.id === "method" ? { ...p, name: "新方法" } : p,
      ),
    });
    assert.deepEqual(references(changed, "method"), old);
    assert.notEqual(c.parts.find((p) => p.id === "method").name, "新方法");
    assert.ok(
      check(update(c, { parts: c.parts.filter((p) => p.id !== "method") }))
        .length,
    );
    assert.ok(
      check(
        update(c, {
          parts: c.parts.map((p) =>
            p.id === "quotes" ? { ...p, enabled: false } : p,
          ),
        }),
      ).length,
    );
  });
test("旧版字段及版本号升级后保留，反复打开结果不变", () => {
  const old = { ...draft("节点"), id: 5, task: "旧判断", resource: "日志" };
  const n = upgrade(old);
  for (const k in old) assert.equal(old[k], n[k]);
  assert.equal(n.parts.find((x) => x.id === "live").body, old.task);
  assert.deepEqual(upgrade(n), n);
});

import { trace, context } from "./dependencies.js";
test("节点样例的对象编号唯一、所有写入都有对应资源", () => {
  const c = system(examples[0]);
  assert.deepEqual(check(c), []);
  assert.equal(c.parts.filter((x) => x.kind === "task").length, 8);
  assert.ok(
    check({
      ...c,
      parts: [...c.parts, { ...c.parts[0], name: "重复编号" }],
    }).some((x) => x.includes("编号重复")),
  );
  for (const t of c.parts.filter((x) => x.kind === "task")) {
    for (const key of t.write)
      assert.ok(c.parts.some((x) => x.id === key && x.kind === "resource"));
  }
});
test("复核方法能追到直接使用者、午后输入、买入和复盘，跨日循环有界", () => {
  const c = system(examples[0]);
  const { direct, downstream } = trace(c, "repair");
  assert.deepEqual(
    direct.map((x) => x.id),
    ["pre", "scan", "live"],
  );
  const next = downstream.map((x) => x.task.id);
  assert.ok(next.includes("entry") && next.includes("post"));
  assert.equal(new Set(next).size, next.length);
  assert.equal(trace(c, "base").direct.length, 8);
  assert.ok(trace(c, "log").writers.some((x) => x.id === "scan"));
  assert.ok(trace(c, "log").direct.some((x) => x.id === "live"));
  const changed = update(c, {
    parts: c.parts.map((x) =>
      x.id === "repair" ? { ...x, body: "修改后" } : x,
    ),
  });
  for (const t of direct) {
    const texts = (config) =>
      context(config, t).flatMap(([, items]) => items.map((x) => x.body));
    assert.ok(texts(changed).includes("修改后"));
    assert.ok(!texts(c).includes("修改后"));
  }
});
test("研究关联不会反向注入任务上下文，异常引用阻止冻结", () => {
  const c = system(examples[0]);
  const tampered = { ...c, global: [...c.global, "oct"] };
  assert.ok(check(tampered).length);
  for (const t of c.parts.filter((x) => x.kind === "task")) {
    assert.ok(
      !context(tampered, t)
        .flatMap(([, items]) => items)
        .some((x) => x.kind === "study"),
    );
  }
});
import { resourcePurpose } from "./systems.js";
import { setAccess } from "./dependencies.js";
test("每日预案的写入、读取和同一任务读写可以独立变更", () => {
  const c = system(examples[0]);
  assert.deepEqual(
    trace(c, "plan").writers.map((x) => x.id),
    ["pre"],
  );
  assert.deepEqual(
    trace(c, "plan").direct.map((x) => x.id),
    ["post", "scan", "research", "live", "entry"],
  );
  const both = update(c, { parts: setAccess(c, "plan", "pre", "read", true) });
  assert.equal(trace(both, "plan").direct.length, 6);
  const onlyRead = update(both, {
    parts: setAccess(both, "plan", "pre", "write", false),
  });
  assert.equal(trace(onlyRead, "plan").writers.length, 0);
  assert.equal(trace(onlyRead, "plan").direct.length, 6);
  assert.equal(trace(c, "plan").writers.length, 1);
  assert.throws(() =>
    setAccess({ ...c, global: ["plan"] }, "plan", "pre", "read", false),
  );
});
test("旧版资源显示用途不改变原定义，自定义内容优先", () => {
  const c = system(examples[0]);
  const p = c.parts.find((x) => x.id === "plan");
  const old = { ...p };
  delete old.purpose;
  assert.equal(resourcePurpose(c, old), p.purpose);
  assert.ok(!("purpose" in old));
  assert.equal(resourcePurpose(c, { ...old, body: "新内容" }), "");
  assert.equal(resourcePurpose(c, { ...p, purpose: "" }), "");
});
