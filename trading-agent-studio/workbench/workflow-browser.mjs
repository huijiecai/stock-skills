import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [1350, 390]) {
    const p = await b.newPage({
      viewport: { width, height: 850 },
      deviceScaleFactor: 0.65,
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    p.setDefaultTimeout(3200);
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:5199/");
    const click = (name) => p.getByRole("button", { name }).first().click();
    const dialog = p.locator(".taskDialog");
    const press = (name) =>
      dialog.getByRole("button", { name, exact: true }).click();
    const shot = async (n) => {
      if (process.env.SHOTS) {
        await p.waitForTimeout(250);
        await p.screenshot({ path: "/tmp/test" + n + width + ".png" });
      }
    };
    if (width < 500) await click("收起助手");
    await click("节点交易系统");
    await p.locator(".stages").waitFor();
    assert.equal(await p.locator(".dayTask").count(), 8);
    await shot("stage");
    await p.locator(".workTitle").filter({ hasText: "记录盘中变化" }).click();
    await press("调度与触发");
    await p.getByLabel("间隔（秒）").fill("0");
    await press("保存任务");
    await dialog.getByText(/正整数/).waitFor();
    await p.getByLabel("间隔（秒）").fill("45");
    await press("任务指令");
    const body = p.getByLabel("执行指令", { exact: true });
    await body.focus();
    await body.press("Control+End");
    await p.keyboard.type("@");
    await shot("pick");
    await dialog.locator(".mentionMenu").getByText("市场认知").click();
    await press("上下文与依赖");
    await dialog.getByText("市场认知", { exact: true }).waitFor();
    await press("保存任务");
    await p.locator(".dayTask").getByText(/45 秒/).waitFor();
    await click("关系画布");
    await p.locator('[data-id="in-market"]').waitFor();
    await shot("board");
    assert.match(await p.locator('[data-id="scan"]').innerText(), /45 秒/);
    await p.locator('[data-id="in-market"]').click();
    await p.locator('[data-id="out-scan"]').waitFor();
    await p.getByLabel("画布中心").selectOption("scan");
    await click("配置任务");
    assert.match(await body.inputValue(), /@读取「市场认知」/);
    await press("调度与触发");
    await press("事件");
    await p.getByLabel("触发事件").fill("取消测试");
    await press("取消");
    await click("阶段视图");
    await p.locator(".dayTask").getByText(/45 秒/).waitFor();
    await p.reload();
    await p.locator(".dayTask").getByText(/45 秒/).waitFor();
    await click("新建任务");
    await dialog.getByLabel("任务名称").fill("试验工作");
    await body.fill("记录进度。");
    await press("插入引用");
    await press("写入");
    await dialog.locator(".mentionMenu").getByText("盘中观察记录").click();
    await press("调度与触发");
    await p.getByLabel("工作阶段").fill("自定义阶段");
    await press("定时");
    await press("保存任务");
    await p.locator(".dayTask").getByText("试验工作").waitFor();
    await click("关系画布");
    await p.locator('[data-id="out-log"]').waitFor();
    assert.deepEqual(errors, []);
    await p.close();
    console.log(width, "阶段、调度、引用、画布通过");
  }
} finally {
  await b.close();
}
