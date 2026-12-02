import { expect, test } from "@playwright/test";

let browserErrors: string[] = [];
test.beforeEach(async ({ page, request }) => {
  browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("response", (response) => { if (response.status() >= 500) browserErrors.push(`${response.status()} ${response.url()}`); });
  expect((await request.post("/__test/reset")).ok()).toBe(true);
});
test.afterEach(() => { expect(browserErrors).toEqual([]); });

for (const width of [1440, 1080, 390]) {
  test(`empty data and request errors remain usable at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 920 });
    const applications = await (await request.get("/api/applications")).json();
    for (const application of applications.items) expect((await request.delete(`/api/applications/${application.id}`)).status()).toBe(204);
    await page.goto("/");
    await expect(page.getByText("还没有投递记录")).toBeVisible();
    expect(await page.locator("a[href='/applications/new']").count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.route("**/api/dashboard", (route) => route.abort("failed"));
    await page.reload();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `../build/plan-execution/error-${width}.png`, fullPage: true });
  });

  test(`historical progress is opt-in, isolated and survives reload at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 920 });
    await page.goto("/applications");
    await page.getByRole("button", { name: "检查进度", exact: true }).click();
    const results = page.getByRole("region", { name: "历史进度检查" });
    await expect(results.getByRole("checkbox")).toHaveCount(2);
    await expect(results.getByRole("checkbox").nth(0)).not.toBeChecked();
    await expect(page.getByRole("button", { name: "确认校正已选 0 条" })).toBeDisabled();
    await results.getByRole("checkbox").nth(0).check();
    await page.getByRole("button", { name: "确认校正已选 1 条" }).click();
    await expect(page.getByRole("status")).toContainText("已校正 1 条");
    const applications = await (await request.get("/api/applications")).json();
    expect(applications.items.filter((item: { status: string }) => item.status === "笔试")).toHaveLength(1);
    expect(applications.items.filter((item: { status: string }) => item.status === "已投递")).toHaveLength(1);
    await page.reload();
    await page.getByRole("button", { name: "阶段记录", exact: true }).first().click();
    await expect(page.getByText(/历史变更来源不作推断|历史校正/).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("heading", { name: "投递台账", exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `../build/plan-execution/progress-${width}.png`, fullPage: true });
  });
}

test("confirmed notice creates application then completion updates calendar and dashboard", async ({ page, request }) => {
  await page.goto("/smart-entry");
  await page.getByRole("textbox", { name: "招聘通知原文" }).fill("测试笔试通知");
  await page.getByRole("button", { name: "开始识别" }).click();
  await expect(page.getByRole("button", { name: "确认并写入时间线" })).toBeVisible();
  await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/application") && response.status() === 201),
    page.getByRole("button", { name: "创建本次投递" }).click(),
  ]);
  await page.getByRole("button", { name: "确认并写入时间线" }).click();
  await expect(page).toHaveURL(/\/timeline\?/);
  const applications = await (await request.get("/api/applications")).json();
  const application = applications.items.find((item: { position: { company: { name: string } } }) => item.position.company.name === "浏览器测试公司");
  expect(application.status).toBe("笔试");
  const node = page.locator(".timeline-item").filter({ hasText: "浏览器测试公司" });
  const timelineNodeId = Number((await node.getAttribute("id"))?.replace("timeline-node-", ""));
  expect(timelineNodeId).toBeGreaterThan(0);
  await node.getByRole("combobox", { name: "更新节点状态" }).selectOption("已完成");
  await expect(node.getByText("✓ 已完成")).toBeVisible();
  await page.getByRole("button", { name: "月历", exact: true }).click();
  await expect(page.locator(".calendar-completed")).toContainText("已完成");
  await page.reload();
  const dashboard = await (await request.get("/api/dashboard")).json();
  expect(dashboard.feed.some((item: { timeline_node_id: number }) => item.timeline_node_id === timelineNodeId)).toBe(false);
  await page.getByRole("button", { name: "列表", exact: true }).click();
  await node.getByRole("combobox", { name: "更新节点状态" }).selectOption("已取消");
  await expect(node.locator(".timeline-state")).toHaveText("已取消");
  await page.getByRole("button", { name: "月历", exact: true }).click();
  await expect(page.locator(".calendar-completed")).toHaveCount(0);
  await expect(page.getByText("笔试 · 已取消", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "列表", exact: true }).click();
  await node.getByRole("combobox", { name: "更新节点状态" }).selectOption("待处理");
  await expect(node.getByRole("combobox")).toHaveValue("待处理");
  await page.reload();
  await expect(node.getByRole("combobox")).toHaveValue("待处理");
  const restoredDashboard = await (await request.get("/api/dashboard")).json();
  expect(restoredDashboard.feed.some((item: { timeline_node_id: number }) => item.timeline_node_id === timelineNodeId)).toBe(true);
});

test("briefing preserves its snapshot while showing current and deleted states", async ({ page, request }) => {
  await request.patch("/api/timeline/1/status", { data: { status: "已完成" } });
  await page.goto("/daily-briefings");
  await expect(page.getByText("当前：已完成")).toBeVisible();
  await expect(page.getByText(/历史笔试.*临期/)).toBeVisible();
  await expect(page.getByRole("link", { name: "历史笔试" })).toHaveAttribute("href", "/timeline?focus=1");
  expect((await request.delete("/api/applications/1")).status()).toBe(204);
  await page.reload();
  await expect(page.getByText("原记录已删除")).toBeVisible();
  await expect(page.getByText(/历史笔试.*临期/)).toBeVisible();
  await expect(page.getByRole("link", { name: "历史笔试" })).toHaveCount(0);
});

test("older briefings reach the timeline outside its first page and open the linked practice", async ({ page, request }) => {
  const seeded = await request.post("/__test/briefing-history");
  expect(seeded.ok()).toBe(true);
  const { node_id, task_id, today, old_date } = await seeded.json();
  const firstTimelinePage = await (await request.get("/api/timeline?page_size=12")).json();
  expect(firstTimelinePage.items.some((item: { id: number }) => item.id === node_id)).toBe(false);
  await page.goto("/daily-briefings");
  await expect(page.getByText("已保存 32 份简报", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "下一页" }).click();
  await expect(page.getByRole("heading", { name: `${old_date} 简报` })).toBeVisible();
  await expect(page.getByRole("button", { name: "下一页" })).toBeDisabled();
  await page.getByRole("link", { name: "历史简报中的面试" }).click();
  await expect(page.locator(`#timeline-node-${node_id}.is-focused`)).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "下一页" }).click();
  await page.getByRole("link", { name: "历史简报中的练习" }).click();
  await expect(page).toHaveURL(new RegExp(`/practice/${task_id}$`));
  await expect(page.getByRole("heading", { name: "历史简报中的练习" })).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "下一页" }).click();
  await page.getByRole("button", { name: "查看今日简报" }).click();
  await expect(page.getByRole("heading", { name: `${today} 简报` })).toBeVisible();
});
