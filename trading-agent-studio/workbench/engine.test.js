import { test } from "node:test";
import assert from "node:assert/strict";
import { draft, examples, review, report, evaluate } from "./engine.js";
const base = draft(examples[0]),
  check = { ...base, required: true };
test("同一输入，规则决定验收，与版本号无关", () => {
  assert.equal(review({ ...base, id: 9 }, 0, 18).status, "遗漏");
  assert.equal(review({ ...check, id: 1 }, 0, 18).status, "拦截后补交");
  for (const v of [base, check])
    assert.equal(review(v, 0, 18, true).status, "主动完成");
});
test("时间隔离与反例", () => {
  assert.equal(review(check, 0, 3).request.当时可见行情.length, 4);
  assert.equal(review(check, 0, -1).request.当时可见行情.length, 0);
  assert.ok(review(check, 1, 18).change < 0);
  assert.equal(review(check, 2, 240).status, "未触发");
  assert.equal(review(check, 3, 18).status, "缺数据");
  assert.match(
    evaluate(check, { 方向: 1, 指数: 0 }, { 方向: 2, 指数: 1 }, true, false)
      .note,
    /未知/,
  );
});
test("验收规则独立于交易过滤", () => {
  assert.equal(report(base).cash, report(check).cash);
  assert.equal(
    report({ ...check, skip: true }).rows.filter((r) => r.skip).length,
    4,
  );
});
