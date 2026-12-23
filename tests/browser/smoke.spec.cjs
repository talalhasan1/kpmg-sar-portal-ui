const { test, expect } = require('@playwright/test');

// Synthetic offline fixtures follow the interfaces and paths in sar-api.service.ts.
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL).origin) return route.continue();
    if (url.pathname === '/api/v1/me') return route.fulfill({ json: { userId: 'test-user', username: 'Test User', role: 'sar.user', permissions: { canCreateSar: true, canViewAllSars: true, canEditOwnedSar: true, canActOnOwnedSar: true } } });
    if (url.pathname === '/api/v1/dashboard/summary') return route.fulfill({ json: { sarRequestsReceived: 0, receivedToday: 0, processed: 0, pending: 0, assignedToMe: 0, highRisk: 0, completedThisMonth: 0 } });
    if (url.pathname === '/api/v1/dashboard/filter-options') return route.fulfill({ json: { vendors: [], products: [], statuses: [], assignees: [], risks: [] } });
    if (url.pathname === '/api/v1/dashboard/sar-requests') return route.fulfill({ json: { totalRecords: 0, page: 1, pageSize: 10, totalPages: 0, items: [] } });
    if (url.pathname === '/api/v1/questionnaires/intake/active') return route.fulfill({ json: { intakeQuestionnaireVersionId: 'test-intake', intakeVersion: '1', triageQuestionnaireVersionId: 'test-triage', triageVersion: '1', sections: [{ sectionCode: 'general', questions: [{ questionId: 'test-question', questionCode: 'TEST', label: 'Synthetic question', responseType: 'text', required: false, sectionCode: 'general', questionOrder: 1, riskDomain: '', parentQuestionId: null, triggerOptionId: null, options: [] }] }], triage: [] } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: { message: 'Synthetic service unavailable' } });
    return route.abort();
  });
});

test('HTTP response renders Angular shell without uncaught page errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto('/');
  expect(response.status()).toBe(200);
  await expect(page.locator('sar-root')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Workspace' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('navigation and fallback routes render without crashing', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/nonexistent-route');
  await expect(page.locator('sar-root')).toBeVisible();
  await expect(page).toHaveURL(/\/(workspace|login)(?:\?|$)/);
  expect(errors).toEqual([]);
});

test('development workspace uses synthetic data and filters are accessible', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION === '1', 'Production authentication requires an authorized client environment.');
  await page.goto('/workspace');
  await expect(page.getByPlaceholder('Search by SAR ID, vendor, product or assessment')).toBeVisible();
  await expect(page.getByText('No security assessment requests match these filters.')).toBeVisible();
  await page.getByRole('button', { name: /Filters/ }).click();
  await expect(page.locator('#workspace-filters')).toBeVisible();
  await page.getByPlaceholder('Search by SAR ID, vendor, product or assessment').fill('synthetic');
  await expect(page.getByText('No security assessment requests match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Request', exact: true }).click();
  await expect(page.locator('th[aria-sort]').first()).toHaveAttribute('aria-sort', /ascending|descending/);
});

test('manual assessment entry offers navigation without production records', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION === '1', 'Production authentication requires an authorized client environment.');
  await page.goto('/assessment/new');
  await expect(page.getByRole('heading', { name: 'Create a Security Assessment Request' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Upload from Excel/ })).toBeDisabled();
  await expect(page.getByText('Excel upload and template download are not yet supported.')).toBeVisible();
  await page.getByRole('button', { name: /Fill in manually/ }).click();
  await expect(page).toHaveURL(/\/assessment\/new\/manual/);
});

test('SAR detail shows a retryable error for an unavailable synthetic API', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION === '1', 'Production authentication requires an authorized client environment.');
  await page.goto('/sar/synthetic-id');
  await expect(page.getByRole('alert').filter({ hasText: 'Unable to load this SAR request' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('AI analysis shows a retryable error for an unavailable synthetic API', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION === '1', 'Production authentication requires an authorized client environment.');
  await page.goto('/sar/synthetic-id/ai-analysis');
  await expect(page.getByRole('heading', { name: 'AI Analysis' })).toBeVisible();
  await expect(page.getByText('AI analysis could not be loaded.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('synthetic manual questionnaire renders and accepts an answer', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION === '1', 'Production authentication requires an authorized client environment.');
  await page.goto('/assessment/new/manual');
  await expect(page.getByPlaceholder('Enter the technology name')).toBeVisible();
  await expect(page.getByText('Synthetic question')).toBeVisible();
  await page.getByPlaceholder('Enter response...').fill('Synthetic answer');
  await expect(page.getByPlaceholder('Enter response...')).toHaveValue('Synthetic answer');
});

test('manual questionnaire displays a recoverable API failure', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION === '1', 'Production authentication requires an authorized client environment.');
  await page.route('**/api/v1/questionnaires/intake/active', route => route.fulfill({ status: 503, json: { detail: 'Synthetic service unavailable' } }));
  await page.goto('/assessment/new/manual');
  await expect(page.getByText('The active questionnaire could not be loaded. Refresh the page or contact support if the problem continues.')).toBeVisible();
});

test('production protected route redirects to login without credentials', async ({ page }) => {
  test.skip(process.env.SAR_TEST_PRODUCTION !== '1', 'Development environment disables Entra authentication.');
  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible();
});
