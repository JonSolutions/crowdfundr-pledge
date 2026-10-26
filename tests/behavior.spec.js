const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function createCampaign(request, title, goal) {
  const resp = await request.post(`${BACKEND}/api/campaigns`, { data: { title, goal } });
  expect(resp.ok(), `creating campaign "${title}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can create a campaign', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('camp');
  await page.fill('input[placeholder="Campaign Title"]', uId);
  await page.fill('input[placeholder="Target Goal"]', '500');
  await page.click('[data-testid="create-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] $19.99 pledges process cleanly without float drift dropping cents', async ({ request }) => {
  const camp = await createCampaign(request, uniqueId('d1-float'), 100);

  const resp = await request.post(`${BACKEND}/api/campaigns/${camp.id}/pledge`, { data: { amount: 19.99 } });
  const updated = await resp.json();
  writeJson('d1_pledge.json', updated.pledges[0]);

  expect(
    updated.pledges[0].amount,
    'a pledge of $19.99 must be recorded as exactly 19.99, not silently dropped to 19.98'
  ).toBe(19.99);
});

test('[F2P][D2] canceled pledges are excluded from the backers count', async ({ request }) => {
  const camp = await createCampaign(request, uniqueId('d2-cancel'), 100);

  await request.post(`${BACKEND}/api/campaigns/${camp.id}/pledge`, { data: { amount: 10 } });
  const secondResp = await request.post(`${BACKEND}/api/campaigns/${camp.id}/pledge`, { data: { amount: 20 } });
  const withTwoPledges = await secondResp.json();
  const secondPledgeId = withTwoPledges.pledges[1].id;

  await request.delete(`${BACKEND}/api/campaigns/${camp.id}/pledges/${secondPledgeId}`);

  const list = await (await request.get(`${BACKEND}/api/campaigns`)).json();
  const found = list.find((c) => c.id === camp.id);
  writeJson('d2_campaign.json', found);

  expect(found.backersCount, 'a canceled pledge must not be counted toward the backers total').toBe(1);
});

test('[F2P][D3] canceling a pledge instantly updates the raised total in the UI', async ({ request, page }) => {
  const camp = await createCampaign(request, uniqueId('d3-stale'), 100);
  const pledgeResp = await request.post(`${BACKEND}/api/campaigns/${camp.id}/pledge`, { data: { amount: 50 } });
  const withPledge = await pledgeResp.json();
  const pledgeId = withPledge.pledges[0].id;

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId(`raised-${camp.id}`)).toContainText('50.00');

  await page.getByTestId(`cancel-${pledgeId}`).click();

  // A loose substring check for "0.00" would also match "50.00" (the
  // value before cancellation) since it ends in that exact substring --
  // assert the exact displayed text instead of merely containing it.
  await expect(
    page.getByTestId(`raised-${camp.id}`),
    'the raised total must update immediately after canceling a pledge, without a page reload'
  ).toHaveText('Raised: $0.00', { timeout: 8000 });
});

test('[F2P][D4] editing a campaign goal successfully updates it', async ({ request, page }) => {
  const camp = await createCampaign(request, uniqueId('d4-edit'), 100);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId(`edit-btn-${camp.id}`).click();

  const input = page.getByTestId(`goal-input-${camp.id}`);
  await input.fill('250');
  await input.blur();

  await expect(page.getByTestId(`goal-${camp.id}`)).toContainText('250.00', { timeout: 8000 });

  const list = await (await request.get(`${BACKEND}/api/campaigns`)).json();
  const found = list.find((c) => c.id === camp.id);
  expect(found.goal, 'the update route must correctly coerce the ID, not silently fail').toBe(250);
});

test('[F2P][D5] rapidly double-clicking Pledge Now only logs one pledge', async ({ page, request }) => {
  const camp = await createCampaign(request, uniqueId('d5-race'), 100);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const amountInput = page.locator(`[data-testid="camp-${camp.id}"] input[placeholder="Pledge Amount"]`);
  await amountInput.fill('15');

  const pledgeButtonTestId = `pledge-btn-${camp.id}`;
  await page.getByTestId(pledgeButtonTestId).waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first pledge already
  // completed, which would pass vacuously either way.
  await page.evaluate((tid) => {
    const btn = document.querySelector(`[data-testid="${tid}"]`);
    btn.click();
    btn.click();
  }, pledgeButtonTestId);

  await page.waitForTimeout(1000);
  const list = await (await request.get(`${BACKEND}/api/campaigns`)).json();
  const found = list.find((c) => c.id === camp.id);
  writeJson('d5_pledges.json', found.pledges);

  expect(found.pledges.length, 'a rapid double-click on Pledge Now must not log the same pledge twice').toBe(1);
});

test('[F2P][D6] the Edit Goal button does not overlap a long campaign title', async ({ request, page }) => {
  const longTitle = `${uniqueId('d6-layout')} This is a very long campaign title that extends across the card`;
  const camp = await createCampaign(request, longTitle, 100);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });

  const titleBox = await page.getByTestId(`title-${camp.id}`).boundingBox();
  const btnBox = await page.getByTestId(`edit-btn-${camp.id}`).boundingBox();
  writeJson('d6_boxes.json', { titleBox, btnBox });

  const overlap = !(
    titleBox.x + titleBox.width < btnBox.x ||
    titleBox.x > btnBox.x + btnBox.width ||
    titleBox.y + titleBox.height < btnBox.y ||
    titleBox.y > btnBox.y + btnBox.height
  );

  expect(overlap, 'the Edit Goal button must not physically overlap the campaign title text').toBe(false);
});

test('[F2P][D7] pledging exactly the target goal marks the campaign Successful', async ({ request }) => {
  const camp = await createCampaign(request, uniqueId('d7-boundary'), 50);

  await request.post(`${BACKEND}/api/campaigns/${camp.id}/pledge`, { data: { amount: 50 } });

  const list = await (await request.get(`${BACKEND}/api/campaigns`)).json();
  const found = list.find((c) => c.id === camp.id);
  writeJson('d7_campaign.json', found);

  expect(
    found.status,
    'a campaign whose total raised exactly equals its goal must be marked Successful'
  ).toBe('Successful');
});

test('[P2P] pledging less than the goal keeps the campaign Active', async ({ request }) => {
  const camp = await createCampaign(request, uniqueId('p2p-active'), 100);
  await request.post(`${BACKEND}/api/campaigns/${camp.id}/pledge`, { data: { amount: 40 } });

  const list = await (await request.get(`${BACKEND}/api/campaigns`)).json();
  const found = list.find((c) => c.id === camp.id);

  expect(found.status, 'a campaign below its goal should remain Active').toBe('Active');
});
