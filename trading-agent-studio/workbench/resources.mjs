import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [1350, 390]) {
    const p = await b.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    p.setDefaultTimeout(3500);
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:5199/");
    const click = (name) => p.getByRole("button", { name }).first().click();
    if (width === 390) await click("收起助手");
    await click("节点交易系统");
    await click("系统设计");
    await click("制定次日预案");
    await p.locator(".stage.current .route.out").getByText("每日预案").click();
    const readers = p.locator(".taskList").last().locator("button");
    assert.equal(await readers.count(), 5);
    await click("设置读写");
    await p.getByLabel("持仓与退出读取").check();
    await click("完成设置");
    assert.equal(await readers.count(), 6);
    await readers.filter({ hasText: "持仓与退出" }).click();
    await p.locator(".inputs").getByText("每日预案").waitFor();
    await click("关系画布");
    await click("任务与信息流");
    await p.locator(".flow .inputs").getByText("每日预案").waitFor();
    await click("系统设计");
    await click("返回每日预案");
    await click("设置读写");
    await p.getByLabel("持仓与退出读取").uncheck();
    await click("完成设置");
    assert.equal(await readers.count(), 5);
    await click("编辑定义");
    await p.getByLabel("用途（选填）").fill("盘中验证事前假设");
    await click("收起定义");
    await click("资源流转");
    await p.getByLabel("资源类型").selectOption("快照");
    await p.getByLabel("查找资源或任务").fill("事前假设");
    assert.equal(await p.locator(".resourceItem").count(), 1);
    await p.locator(".itemName").click();
    await click("返回资源流转");
    assert.equal(await p.locator(".resourceItem").count(), 1);
    await p.getByLabel("查找资源或任务").fill("");
    await p.getByLabel("资源类型").selectOption("");
    await p.getByLabel("读写关系").selectOption("both");
    assert.match(await p.locator(".catalog").innerText(), /活跃预期/);
    assert.doesNotMatch(await p.locator(".catalog").innerText(), /每日预案/);
    assert.ok(
      await p
        .locator(".document")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await click("判断方法");
    await p
      .getByLabel("按任务查看判断方法")
      .selectOption({ label: "复核方向强度" });
    await p
      .locator(".itemName")
      .filter({ hasText: "逆势走强后的二次检验" })
      .waitFor();
    assert.equal(await p.locator(".itemName").count(), 2);
    await p.reload();
    await click("系统设计");
    await click("资源流转");
    await p.getByText("盘中验证事前假设", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "资源流转通过");
    await p.close();
  }
} finally {
  await b.close();
}
