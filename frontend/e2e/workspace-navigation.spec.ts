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
