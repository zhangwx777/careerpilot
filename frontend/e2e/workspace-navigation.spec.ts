import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/__test/reset")).ok()).toBe(true);
});

test("ledger shortcuts select the exact application and preserve existing drafts", async ({ page }) => {
  const unrelatedSession = [{ id: 99, application_id: 1, status: "生成中" }];
  await page.route("**/api/planner-sessions", (route) => route.fulfill({ json: unrelatedSession }));
  await page.route("**/api/intel-sessions", (route) => route.fulfill({ json: unrelatedSession }));
  await page.goto("/applications");
  await page.evaluate(() => {
    localStorage.setItem("qiuzhao-agent:intel-draft", JSON.stringify({ applicationId: 1, roundType: "一面", paste: "第一条投递的面经草稿", imageTexts: [] }));
    localStorage.setItem("qiuzhao-agent:planner-draft", JSON.stringify({ applicationId: 1, fileName: "" }));
    localStorage.setItem("qiuzhao-agent:intel-active-session", JSON.stringify({ id: 99 }));
    localStorage.setItem("qiuzhao-agent:planner-active-session", JSON.stringify({ id: 99 }));
  });

  const intelShortcut = page.locator('a[href="/intel?application_id=2"]');
  const plannerShortcut = page.locator('a[href="/planner?application_id=2"]');
  const draft = page.getByPlaceholder("粘贴面经、备忘录或面试题…");
  await intelShortcut.click();
  await expect(page.getByRole("combobox", { name: "当前投递" })).toHaveValue("2");
  await expect(draft).toHaveValue("");
  await draft.fill("第二条投递的新面经草稿");
  await page.getByRole("button", { name: "全部档案", exact: true }).click();
  await expect(page).toHaveURL(/application_id=2&tab=library$/);

  const ledger = page.getByRole("link", { name: "投递台账", exact: true });
  await ledger.click();
  await plannerShortcut.click();
  await expect(page.getByRole("combobox", { name: "目标投递" })).toHaveValue("2");
  await expect(page.getByRole("region", { name: "岗位准备复盘" })).toBeVisible();
  await expect(page).toHaveURL(/\/planner\?application_id=2$/);

  await ledger.click();
  await intelShortcut.click();
  await expect(draft).toHaveValue("第二条投递的新面经草稿");
  const defaults = await page.evaluate(() => ({
    intel: JSON.parse(localStorage.getItem("qiuzhao-agent:intel-draft")!),
    planner: JSON.parse(localStorage.getItem("qiuzhao-agent:planner-draft")!),
    intelSession: JSON.parse(localStorage.getItem("qiuzhao-agent:intel-active-session")!),
    plannerSession: JSON.parse(localStorage.getItem("qiuzhao-agent:planner-active-session")!),
  }));
  expect(defaults.intel).toMatchObject({ applicationId: 1, paste: "第一条投递的面经草稿" });
  expect(defaults.planner.applicationId).toBe(1);
  expect(defaults.intelSession.id).toBe(99);
  expect(defaults.plannerSession.id).toBe(99);
});

test("a model ID can be tested and saved without a catalogue", async ({ page }) => {
  const providerPath = "**/api/llm/providers/openai-responses";
  await page.route(`${providerPath}/models`, (route) =>
    route.fulfill({ status: 404, json: { detail: "模型目录不存在" } }));
  await page.route(`${providerPath}/test`, (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ model: "gateway/custom-model" });
    return route.fulfill({ json: { ok: true, message: "模型连接成功" } });
  });
  await page.goto("/settings");
  const format = page.getByRole("combobox", { name: "选择 API 格式" });
  const model = page.getByLabel("Model", { exact: true });
  await format.selectOption("openai-responses");
  await page.getByLabel("API Key", { exact: true }).fill("synthetic-browser-key");
  await model.fill("gateway/custom-model");
  await page.getByRole("button", { name: "读取模型" }).click();
  await expect(page.getByRole("alert")).toContainText("模型目录不存在");
  await expect(model).toHaveValue("gateway/custom-model");
  await page.getByRole("button", { name: "测试连接" }).click();
  await expect(page.getByText("模型连接成功", { exact: true })).toBeVisible();
  await expect(model).toHaveValue("gateway/custom-model");
  await page.getByRole("button", { name: "保存配置" }).click();
  await expect(page.getByText(/配置已保存/)).toBeVisible();
  await page.reload();
  await format.selectOption("openai-responses");
  await expect(model).toHaveValue("gateway/custom-model");

  await page.unroute(`${providerPath}/models`);
  await page.route(`${providerPath}/models`, (route) =>
    route.fulfill({ json: { models: ["catalogue-model"] } }));
  await page.getByRole("button", { name: "读取模型" }).click();
  await expect(page.locator("#provider-models option")).toHaveAttribute("value", "catalogue-model");
  await expect(model).toHaveAttribute("list", "provider-models");
  await expect(model).toHaveValue("gateway/custom-model");
});

test("ledger separates read failures and retries the current search", async ({ page }) => {
  await page.goto("/applications");
  await expect(page.locator(".ledger-row")).toHaveCount(2);
  const search = page.getByRole("textbox", { name: "搜索投递" });
  await search.pressSequentially("abcdefghijklmnopqrst");
  await expect(search).toHaveValue("abcdefghijklmnopqrst");
  await expect(page.getByText("没有匹配的投递")).toBeVisible();
  await search.fill("");
  await expect(page.locator(".ledger-row")).toHaveCount(2);
  await page.route("**/api/applications?*", (route) => route.abort(), { times: 1 });
  await search.fill("无匹配的示例");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator(".ledger-row, .ledger .empty-state")).toHaveCount(0);
  await page.getByRole("button", { name: "按当前条件重试" }).click();
  await expect(page.getByText("没有匹配的投递")).toBeVisible();
  await page.route("**/api/dashboard", (route) => route.abort(), { times: 1 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "重新读取总览" }).click();
  await expect(page.locator(".dashboard-focus-link")).toBeVisible();
});

test("a stage change can be retried without replacing the focused row", async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 720 });
  await page.goto("/applications");
  const rows = page.locator(".ledger-row");
  await expect(rows.nth(1)).toBeInViewport({ ratio: 1 });
  const stage = rows.first().getByRole("combobox");
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/applications/*/status", async (route) => {
    await pending;
    await route.abort();
  }, { times: 1 });
  await stage.focus();
  await stage.selectOption("一面");
  await expect(stage).toHaveAttribute("aria-disabled", "true");
  await expect(stage.locator("option:checked")).toContainText("更新为一面");
  await expect(stage).toBeFocused();
  release();
  await expect(rows.first().getByRole("alert")).toBeVisible();
  await expect(stage).toHaveValue("已投递");
  await rows.first().getByRole("button", { name: "重试更新为一面" }).click();
  await expect(stage).toHaveValue("一面");
  await expect(stage).toBeFocused();
  const history = rows.first().getByRole("button", { name: "阶段记录" });
  await history.press("Enter");
  await expect(rows.first().locator(".status-rail")).toBeVisible();
  await history.press("Escape");
  await expect(history).toHaveAttribute("aria-expanded", "false");
});

for (const width of [1080, 390]) {
  test(`planner restores the ledger and provides a direct JD round trip at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: width === 1080 ? 720 : 844 });
    for (let i = 0; i < 6; i++) {
      expect((await request.post("/api/applications", {
        data: { company_name: "示例公司" + i, position_title: "设计工程师" },
      })).ok()).toBe(true);
    }
    await page.goto("/applications");
    const link = page.locator('a[href="/planner?application_id=1"]');
    const scroll = () => page.evaluate(() => document.querySelector(".workspace")!.scrollTop + window.scrollY);
    await link.scrollIntoViewIfNeeded();
    await expect.poll(scroll).toBeGreaterThan(0);
    const previous = await scroll();
    await link.click();
    await expect(page.getByRole("heading", { name: "备战中心" })).toBeFocused();
    await expect.poll(scroll).toBe(0);
    await page.goBack();
    await expect.poll(scroll).toBe(previous);
    await link.click();
    await page.getByRole("link", { name: "补充该岗位 JD" }).click();
    await page.getByRole("textbox", { name: /JD/ }).fill("模拟岗位的要求");
    await page.getByRole("button", { name: "保存并返回备战" }).click();
    await expect(page.getByRole("combobox", { name: "目标投递" })).toHaveValue("1");
    await expect(page.locator(".planner-target option:checked")).not.toContainText("缺少 JD");
  });
}

test("long reports track the reading position, short reports omit navigation", async ({ page, request }) => {
  const application = (await (await request.get("/api/applications")).json()).items[0];
  let count = 1;
  await page.route("**/api/planner-sessions/101", (route) => {
    const points = Array.from({ length: count }, (_, index) => ({ name: "项目" + index, evidence: "示例项目经历" }));
    return route.fulfill({ json: {
      id: 101, application, application_id: application.id, status: "已完成", practice_snapshot: [],
      draft_payload: {
        summary: "摘要", strengths: points, gaps: points,
        actions: points.map(({ name }) => ({ title: name, category: "八股", priority: 1, detail: "示例练习" })),
      },
    } });
  });
  await page.setViewportSize({ width: 1080, height: 720 });
  await page.goto("/planner/101");
  await expect(page.locator(".planner-summary")).toBeVisible();
  const contents = page.getByRole("navigation", { name: "备战报告目录" });
  await expect(contents).toBeHidden();
  count = 10;
  await page.reload();
  for (const width of [1080, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await contents.getByRole("button", { name: "准备行动" }).press("Enter");
    await expect(page.locator("#planner-actions")).toBeFocused();
    await expect(contents.locator("[aria-current]")).toHaveText("准备行动");
    await page.locator("#planner-insights").evaluate((element) => element.scrollIntoView());
    await expect(contents.locator("[aria-current]")).toHaveText("优势与差距");
  }
});
