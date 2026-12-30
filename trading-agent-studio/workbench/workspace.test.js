import { test } from "node:test";
import assert from "node:assert/strict";
import { workspace, HISTORY } from "./workspace.js";
import { system, V0 } from "./systems.js";
test("首次打开只有完整的节点系统，刷新不复制", () => {
  const db = workspace();
  assert.equal(db.items.length, 1);
  assert.ok(db.items[0].c.parts.some((x) => x.id === "repair"));
  assert.equal(workspace(db).items.length, 1);
});
test("多个旧系统保留草稿、版本、运行和修改，之后恢复不会被再次归档", () => {
  const old = {
    ...workspace().items[0],
    c: system(V0),
    vs: [{ ...system(V0), id: 1 }],
    results: [{ q: "旧运行" }],
  };
  const node = workspace().items[0];
  node.c.thought = "我的修改";
  const db = workspace({
    page: 2,
    items: [old, node, { ...node, c: { ...node.c, title: "副本" } }],
  });
  assert.equal(db.page, HISTORY);
  assert.equal(db.idx, 1);
  assert.deepEqual(
    db.items.filter((x) => !x.archived),
    [node],
  );
  assert.deepEqual(db.items[0].vs, old.vs);
  assert.deepEqual(db.items[0].results, old.results);
  db.items[0].archived = false;
  assert.equal(workspace(db).items[0].archived, false);
});
test("所有历史系统已归档时新建一份样例，后续主动归档不会复活", () => {
  const old = { ...workspace().items[0], archived: true };
  const db = workspace({ items: [old] });
  assert.equal(db.items.length, 2);
  db.items[1].archived = true;
  assert.ok(workspace(db).items.every((x) => x.archived));
});
