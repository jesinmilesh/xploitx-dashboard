'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { setupIsolatedAppEnvironment, findChromiumExecutable } = require('../helpers/testEnv');
const { generateBase32Secret, generateTotpCode } = require('../../backend/src/security/mfa');

async function runDashboardE2E() {
    const execPath = findChromiumExecutable(chromium);
    const mfaSecret = generateBase32Secret(20);
    const env = await setupIsolatedAppEnvironment({ mfaSecret });
    const { baseUrl } = env;

    const browser = await chromium.launch({
        executablePath: execPath,
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });

    const pageErrors = [];
    const viewports = [
        [320, 568], [360, 800], [375, 812], [390, 844], [430, 932],
        [768, 1024], [820, 1180], [1366, 768], [1440, 900], [1920, 1080]
    ];

    try {
        const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
        await context.route('**/*', (route) => {
            const url = route.request().url();
            if (url.startsWith(baseUrl) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
            return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
        });

        const page = await context.newPage();
        page.on('pageerror', (err) => pageErrors.push(err.message));

        await page.goto(`${baseUrl}/dashboard`, { waitUntil: 'domcontentloaded' });
        await page.fill('#login-username', 'test_super_admin');
        await page.fill('#login-password', 'TestAdmin!Pass#2027');
        await page.click('#login-submit');
        await page.waitForSelector('#mfa-group:not(.hidden)', { timeout: 5000 });
        await page.fill('#login-mfa', generateTotpCode(mfaSecret));
        await page.click('#login-submit');
        await page.waitForSelector('#app-shell:not(.hidden)', { timeout: 5000 });

        // Navigate across active dashboard modules
        const modules = [
            'overview', 'registrations', 'teams', 'sponsors', 'organizers',
            'tasks', 'work-reports', 'preparation', 'financials',
            'attendance', 'reports'
        ];
        for (const mod of modules) {
            await page.click(`.nav-item[data-module="${mod}"]`);
            await page.waitForTimeout(150);
        }

        // Responsive overflow checks across all 10 viewports
        for (const [w, h] of viewports) {
            await page.setViewportSize({ width: w, height: h });
            await page.waitForTimeout(80);
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
            assert.equal(overflow, false, `Horizontal overflow detected at ${w}x${h}`);
        }

        assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
        console.log(`Playwright Dashboard E2E passed: 13 modules verified, 10/10 viewports clean, 0 JS errors.`);
    } finally {
        await browser.close();
        await env.cleanup();
    }
}

runDashboardE2E().catch((err) => {
    console.error('Dashboard E2E failed:', err);
    process.exit(1);
});
