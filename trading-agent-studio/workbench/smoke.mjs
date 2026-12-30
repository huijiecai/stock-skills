import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const p = await b.newPage({
  viewport: { width: 1350, height: 850 },
  deviceScaleFactor: 0.6,
});
const errors = [];
p.on("pageerror", (e) => errors.push(e));
p.setDefaultTimeout(2500);
await p.goto(process.env.TEST_URL || "http://127.0.0.1:5199/");
await p.waitForSelector("h1");

const click = (name) => p.getByRole("button", { name }).first().click();

await click("节点交易");
await click("系统设计");
await click("读案例");
await p.getByText(/11:30.*8\/28/).waitFor();
await click("逆势走强后的二次检验");
await click("查看修改影响");
await p.getByText(/直接使用 · 3 个任务/).waitFor();
await click("编辑正文");
const body = p.locator("#edit-body");
const original = await body.inputValue();
await body.fill(original + "\n测试补充证据");
await click("复核方向强度");
await click("关系画布");
await click("任务与信息流");
await p.getByText("展开任务可见的规则全文").click();
await p
  .locator(".flow details")
  .getByText(/测试补充证据/)
  .waitFor();
if ((await p.locator(".flow").innerText()).includes("18/28"))
  throw Error("泄漏了研究案例");
await p.locator(".transfer").getByText("评估买入或等待").first().click();
await p.locator(".flow b").first().getByText("评估买入或等待").waitFor();
await click("系统设计");
await click("系统概览");
await click("判断方法");
await click("逆势走强后的二次检验");
await click("编辑正文");
await body.fill(original);
await click("系统概览");
await click("浮动窗口");
await click("停靠左侧");
await click("停靠右侧");
await click("冻结");
await click("下一事件");
await p.reload();
await click("下一事件");
await click("加入复核");
await click("应用到草稿");
await click("冻结");
await click("下一事件");
await click("下一事件");

await click("对比两次");
await click("创建长期");
await click("运行 v2");

await click("工作台");
await click("新建空白系统");
if (await p.getByRole("button", { name: "创建草稿" }).isEnabled())
  throw Error("空名称可提交");
await p.getByPlaceholder("例如，主线分歧修复").fill("分歧修复研究");
await click("取消");
await click("新建空白系统");
await p.getByPlaceholder("例如，主线分歧修复").fill("分歧修复研究");
await click("创建草稿");
await p.locator("#edit-thought").waitFor();
if (
  /默认配置|默认模型|A股市场|Markdown|冻结前需完善/.test(
    await p.locator(".document").innerText(),
  )
)
  throw Error("空白草稿显示了多余字段");
await p.locator("#edit-thought").fill("顺势");
await p.getByTitle("小标题").click();
await click("专注写作");
await click("预览");
await p.locator(".reader h3").getByText("顺势").waitFor();
await click("退出专注写作");
await click("资源流转");
await click("新建资源");
await p.locator("#edit-body").fill("观察时间和理由");
await click("工作任务");
await click("新建工作任务");
await p.locator("details").last().getByRole("checkbox").first().check();
await p.locator("#edit-task").fill("观察");
await click("关系画布");
await click("任务与信息流");
await click("读写画布");
await p.locator('.react-flow__node[data-id="live"]').click();
await click("取消");
await click("系统设计");
await p.locator("#edit-task").waitFor();

await p.locator(".compose textarea").fill("任务：复核方向");
await click("发送");
await click("应用到草稿");
if ((await p.locator("#edit-task").inputValue()) !== "复核方向")
  throw Error("edit");
await click("撤销");
await click("浮动窗口");
let rect = await p.locator(".bar").boundingBox();
await p.mouse.move(rect.x + 60, rect.y + 15);
await p.mouse.down();
await p.mouse.move(240, 230, { steps: 10 });
await p.mouse.up();
if ((await p.locator(".bar").boundingBox()).x > 250) throw Error("drag");
await click("收起助手");
await click("研究助手");
await click("停靠左侧");
await click("冻结");
await click("交易系统");
await p.locator(".sys").last().getByText("编辑").click();
await click("版本记录");
await p.locator("summary").first().click();
await click("复制到当前草稿");
await click("工作台");
await click("节点交易系统");
await click("系统设计");
await click("判断方法");
await click("逆势走强后的二次检验");
await click("删除");
await p.getByText(/请先解除研究笔记关联/).waitFor();
await click("取消");
await click("交易系统");
await p.locator(".sys").last().getByText("复制").click();
await click("系统列表");
await p.locator(".sys").last().getByText("归档").click();
await click("已归档");
await p.locator(".sys").getByText("恢复").click();
await p.locator(".sys").last().getByText("编辑").click();

await p.locator("header select").selectOption("0");
await p.setViewportSize({ width: 390, height: 844 });
await click("收起助手");

await click("系统设计");
await click("读案例");
await click("逆势走强后的二次检验");
await click("编辑正文");
await body.fill("仅修改当前草稿");
await p.waitForFunction(
  () =>
    JSON.parse(
      localStorage.getItem("trade.workbench.p11"),
    ).items[0].c.parts.find((x) => x.id === "repair").body === "仅修改当前草稿",
);
const versions = await p.evaluate(() =>
  JSON.parse(localStorage.getItem("trade.workbench.p11")).items[0].vs.map(
    (v) => v.parts.find((x) => x.id === "repair").body,
  ),
);
if (versions.length !== 2 || !versions.every((value) => value === original))
  throw Error("冻结版本发生变化");
await click("系统概览");
await click("查看关系图");
await p
  .locator(".flow .tree")
  .getByText(/复核方向强度/)
  .click();
if (
  await p
    .locator(".flow .document")
    .evaluate((el) => el.scrollWidth > el.clientWidth + 1)
)
  throw Error("窄屏溢出");
await b.close();
if (errors.length) throw errors[0];
