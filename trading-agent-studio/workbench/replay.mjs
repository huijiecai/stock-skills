import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [1350, 390]) {
    const errors = [];
    const p = await browser.newPage({
      viewport: { width, height: 844 },
      deviceScaleFactor: 0.65,
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    p.setDefaultTimeout(3000);
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:5199/");
    const btn = (name) => p.getByRole("button", { name, exact: true }).first();
    const click = (name) => btn(name).click();
    const nav = (name) =>
      p.locator("nav").getByText(name, { exact: true }).click();
    const check = async (text) =>
      p.locator("main").getByText(text, { exact: true }).first().waitFor();
    await p.waitForSelector("h1");
    if (width < 500) await click("收起助手");
    assert.equal(await p.locator(".library button").count(), 1);
    await nav("交易系统");
    assert.equal(await p.locator(".sys").count(), 1);
    await nav("案例回放");
    const view = p.locator(".historic");
    await view.waitFor();
    assert.equal(await p.locator(".studio").count(), 0);
    assert.ok(await btn("上一时点").isDisabled());
    for (const [i, n] of [8, 3, 8, 8, 18, 24].entries()) {
      await check(n + " / 28");
      assert.equal(await view.locator(".barRow").count(), i + 1);
      if (i < 4)
        assert.doesNotMatch(await view.innerText(), /18 \/ 28|13:30|24 \/ 28/);
      if (i === 3) {
        await p.reload();
        await check("继续等待");
        await click("上一时点");
        await check("等待回升");
        await click("下一时点");
      }
      if (i === 4 && process.env.SHOTS)
        await p.screenshot({ path: "/tmp/replay" + width + ".png" });
      assert.ok(
        await view.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (i < 5) await click("下一时点");
    }
    assert.ok(await btn("已到收盘").isDisabled());
    await click("重新开始");
    await check("建立预案");
    for (const name of ["版本对比", "回测实验"]) {
      await nav(name);
      await check("编辑与冻结系统");
    }
    await nav("交易系统");
    await click("归档");
    await nav("案例回放");
    await check("建立预案");
    await nav("交易系统");
    await click("已归档");
    await click("恢复");
    await click("编辑");
    await nav("案例回放");
    await check("建立预案");
    if (width > 500) {
      await nav("交易系统");
      await click("编辑");
      await p.getByRole("button", { name: /冻结 v1/ }).click();
      for (const [scene, status] of [
        "主动完成",
        "主动完成",
        "未触发",
        "缺数据",
      ].entries()) {
        await click("重置时间");
        await p.locator("main select").selectOption(String(scene));
        await p.locator("main .controls input").check();
        await click("下一事件");
        await check("09:33");
        await click("下一事件");
        if (scene === 2) await click("至收盘");
        await check("当前验收 · " + status);
        if (scene === 1)
          assert.match(await p.locator("main").innerText(), /相对表现减弱/);
        assert.ok(await btn("下一事件").isDisabled());
      }
      await click("重置时间");
      await click("播放");
      await check("09:30");
      await click("暂停");
      await nav("案例回放");
      await check("建立预案");
    }
    if (width > 500) {
      await p.getByRole("button", { name: /切换到合成规则测试/ }).click();
      await check("合成规则测试 · 逆势走强");
      await p.evaluate(() => {
        const key = "trade.workbench.p11";
        const db = JSON.parse(localStorage.getItem(key));
        delete db.nodeHome;
        const old = structuredClone(db.items[0]);
        old.c.title = "旧版草稿";
        old.c.origin = "旧版草稿";
        old.c.thought = "必须保留的修改";
        db.items.unshift(old);
        localStorage.setItem(key, JSON.stringify(db));
      });
      await p.reload();
      await check("建立预案");
      await nav("交易系统");
      assert.equal(await p.locator(".sys").count(), 1);
      await click("已归档");
      await check("旧版草稿");
      await click("恢复");
      await p.reload();
      await p.locator(".sys").nth(1).waitFor();
      const before = await p.evaluate(
        () => JSON.parse(localStorage.getItem("trade.workbench.p11")).items[0],
      );
      assert.equal(before.c.thought, "必须保留的修改");
      assert.equal(before.results.length, 4);
      assert.equal(before.vs.length, 1);
      assert.equal(before.archived, false);
    }
    assert.deepEqual(errors, []);
    console.log(width, "回放验收通过");
    await p.close();
  }
} finally {
  await browser.close();
}
