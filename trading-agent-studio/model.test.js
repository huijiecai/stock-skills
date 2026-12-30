import test from "node:test";
import assert from "node:assert/strict";
import { seed, simulate } from "./model.js";
for (const id of [0, 1])
  test("案例 " + id, () => {
    const c = seed(id);
    const normal = simulate(id, c, 0);
    assert.equal(normal.result.length, 5);
    assert.ok(simulate(id, c, 1).steps.some((s) => s.status === "纠正"));
    const broken = simulate(id, c, 2);
    assert.ok(broken.blocked);
    assert.ok(!broken.context.includes(c.ctx[2].text));
    c.skills[0].required = false;
    assert.equal(simulate(id, c, 1).result.length, 4);
    c.budget = 1;
    assert.ok(simulate(id, c, 0).blocked);
    c.budget = 20000;
    c.ctx[0].on = false;
    assert.ok(simulate(id, c, 0).blocked);
  });
