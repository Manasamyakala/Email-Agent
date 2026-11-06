import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs/promises';
import config from '../config/index.js';
import db from '../db/storage.js';

class BrowserManager {
  constructor() {
    this.context = null;
    this.browserRunning = false;
    this.userDataDir = config.naukri.userDataDir;
  }

  async initUserDataDir() {
    try {
      await fs.mkdir(this.userDataDir, { recursive: true });
    } catch (e) {
      // directory exists
    }
  }

  /**
   * Launch or return persistent Chromium context
   */
  async getPersistentContext(overrideHeadless = null) {
    if (this.context) {
      try {
        // test if context is alive
        const pages = this.context.pages();
        return this.context;
      } catch (e) {
        this.context = null;
      }
    }

    await this.initUserDataDir();

    const settings = await db.getSettings();
    const headless = overrideHeadless !== null ? overrideHeadless : (settings.headless ?? config.naukri.headless);

    const launchArgs = [
      '--disable-blink-features=AutomationControlled',
      '--disable-infobars',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--window-size=1366,768'
    ];

    await db.addLog('info', 'SYSTEM', `Launching Chromium (headless: ${headless}, sessionDir: ${path.basename(this.userDataDir)})`);

    this.context = await chromium.launchPersistentContext(this.userDataDir, {
      headless,
      args: launchArgs,
      viewport: { width: 1366, height: 768 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      locale: 'en-US',
      timezoneId: 'Asia/Kolkata',
      bypassCSP: true,
      ignoreHTTPSErrors: true
    });

    this.browserRunning = true;
    return this.context;
  }

  /**
   * Check if current session is logged into Naukri
   */
  async checkLoginStatus() {
    let page = null;
    try {
      const context = await this.getPersistentContext();
      page = await context.newPage();
      await page.goto('https://www.naukri.com/mnjuser/profile', {
        waitUntil: 'domcontentloaded',
        timeout: 25000
      });

      await page.waitForTimeout(3000);
      const currentUrl = page.url();

      // If redirected to login page or nlogin
      if (currentUrl.includes('login') || currentUrl.includes('nlogin')) {
        await page.close();
        return { isLoggedIn: false, currentUrl };
      }

      // Check for user profile indicators
      const hasProfileElement = await page.$('.user-name, .user-designation, .profile-percent, a[href*="profile"]');
      const pageText = await page.textContent('body').catch(() => '');

      const isLoggedIn = !!hasProfileElement || pageText.includes('My Profile') || pageText.includes('View profile') || currentUrl.includes('/profile');
      await page.close();
      return { isLoggedIn, currentUrl };
    } catch (err) {
      if (page) await page.close().catch(() => {});
      return { isLoggedIn: false, error: err.message };
    }
  }

  /**
   * Attempt automatic or assisted login
   */
  async performLogin(email = null, password = null) {
    const userEmail = email || config.naukri.email;
    const userPass = password || config.naukri.password;

    const context = await this.getPersistentContext(false); // open visible browser for login
    const page = await context.newPage();

    try {
      await db.addLog('info', 'DISCOVERY', `Navigating to Naukri login page for ${userEmail}...`);
      await page.goto('https://www.naukri.com/nlogin/login', { waitUntil: 'domcontentloaded', timeout: 30000 });

      await page.waitForTimeout(2000);

      // Check if already logged in
      if (!page.url().includes('login')) {
        await db.addLog('success', 'DISCOVERY', 'Session already authenticated in Naukri.');
        await page.close();
        return { success: true, message: 'Already logged in' };
      }

      if (userPass) {
        // Attempt automated credential fill
        const emailInput = await page.$('input[placeholder*="Email" i], #usernameField');
        const passInput = await page.$('input[type="password"], #passwordField');

        if (emailInput && passInput) {
          await emailInput.fill(userEmail);
          await passInput.fill(userPass);
          await page.waitForTimeout(1000);

          const submitBtn = await page.$('button[type="submit"], .loginButton');
          if (submitBtn) {
            await submitBtn.click();
            await page.waitForTimeout(4000);
          }
        }
      }

      // Allow 45 seconds for OTP / 2FA / CAPTCHA if needed
      await db.addLog('info', 'SYSTEM', 'Waiting for login confirmation. If OTP/CAPTCHA appears, please complete it in the opened browser window.');
      
      const loggedIn = await page.waitForFunction(() => {
        return !window.location.href.includes('login') && !window.location.href.includes('nlogin');
      }, { timeout: 60000 }).catch(() => false);

      if (loggedIn) {
        await db.addLog('success', 'DISCOVERY', `Successfully authenticated Naukri session for ${userEmail}.`);
        await page.waitForTimeout(2000);
        await page.close();
        return { success: true, message: 'Login successful and session persisted' };
      } else {
        await page.close();
        return { success: false, message: 'Login timed out or requires manual authentication in browser' };
      }
    } catch (err) {
      await page.close().catch(() => {});
      return { success: false, error: err.message };
    }
  }

  async close() {
    if (this.context) {
      await this.context.close().catch(() => {});
      this.context = null;
      this.browserRunning = false;
    }
  }
}

export const browserManager = new BrowserManager();
export default browserManager;
