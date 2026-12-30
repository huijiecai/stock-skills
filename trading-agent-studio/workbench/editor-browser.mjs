import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [1350, 390]) {
    const p = await browser.newPage({
      viewport: { width, height: 850 },
      deviceScaleFactor: 0.65,
    });
    p.setDefaultTimeout(3200);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:5199/");
    const click = (name) => p.getByRole("button", { name }).first().click();
    const d = p.locator("dialog");
    const press = (name) =>
      d.getByRole("button", { name, exact: true }).click();
    const shot = async (tag) => {
      if (process.env.SHOTS)
        await p.screenshot({ path: "/tmp/" + tag + width + ".png" });
    };
    if (width < 500) await click("收起助手");
    await click("节点交易系统");
    await click("体验盘中看盘示例");
    await shot("prompt");
    await press("调度与触发");
    await d.getByText("用模拟值试算触发条件").click();
    await d.getByPlaceholder("当前值").first().fill("1");
    await d.getByPlaceholder("当前值").last().fill("59");
    await d.getByText("未满足或缺少数据").waitFor();
    await d.getByPlaceholder("当前值").last().fill("60");
    await d.getByText("满足本条事件条件").waitFor();
    await shot("signals");
    assert.ok(
      await d.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          el.querySelector(".taskContent").scrollWidth <=
            el.querySelector(".taskContent").clientWidth + 1,
      ),
    );
    await d.getByRole("button", { name: "删除规则" }).first().click();
    await press("执行约束");
    await shot("guard");
    await d.getByText("模拟证据检查").click();
    await d.getByLabel("模拟检查时机").selectOption("提交买入前");
    await d.getByText(/固定组与核心表现 · 阻止提交/).waitFor();
    await d.getByRole("checkbox", { name: "方向与个股快照" }).check();
    await d.getByText(/固定组与核心表现 · 证据已提供/).waitFor();
    await d.getByLabel("允许取消").check();
    await press("上下文与依赖");
    await d.getByText(/上限 3 项，可修改，可取消/).waitFor();
    await press("保存任务");
    await p
      .locator(".workTitle")
      .getByText("盘中看盘", { exact: true })
      .waitFor();
    await p.reload();
    await click("配置盘中看盘");
    await press("调度与触发");
    assert.equal(await d.locator(".ruleCard").count(), 1);
    assert.equal(await d.getByLabel("阈值").count(), 2);
    await press("执行约束");
    assert.ok(await d.getByLabel("允许取消").isChecked());
    await press("取消");
    assert.deepEqual(errors, []);
    console.log(width, "组合触发、证据检查和保存通过");
    await p.close();
  }
} finally {
  await browser.close();
}
