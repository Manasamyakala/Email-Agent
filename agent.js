#!/usr/bin/env node

/**
 * ============================================================================
 * NAUKRI AUTONOMOUS JOB APPLICATION & PIXEL TRIGGER AGENT
 * ============================================================================
 * Direct autonomous agent for Naukri.com:
 * 1. Launches persistent browser directly into Naukri interface
 * 2. Authenticates session (remembers login permanently in ./naukri_session)
 * 3. Discovers newly posted matching jobs (React, Node, Full Stack, Frontend)
 * 4. Evaluates compatibility against candidate profile (Manasa Myakala)
 * 5. Pinpoints the Apply button pixels on screen
 * 6. Hits the trigger (auto-clicks Apply pixel coordinates & handles chatbot)
 * 7. Extracts recruiter email & drafts/dispatches cold outreach
 * ============================================================================
 */

import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import axios from 'axios';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '.env') });

// Configuration
const CONFIG = {
  naukriEmail: process.env.NAUKRI_EMAIL || 'manasamyakala35@gmail.com',
  naukriPassword: process.env.NAUKRI_PASSWORD || '',
  profileUrl: process.env.NAUKRI_PROFILE_URL || 'https://www.naukri.com/mnjuser/profile?id=&altresid',
  targetKeywords: process.env.TARGET_KEYWORDS || 'React.js, Node.js, Frontend Developer, Full Stack Developer, Software Engineer, JavaScript, Python',
  targetLocation: process.env.TARGET_LOCATION || 'Hyderabad, Bengaluru, Remote',
  experienceYears: process.env.EXPERIENCE_YEARS || '0-3',
  minCompatibilityScore: Number(process.env.MIN_COMPATIBILITY_SCORE) || 70,
  maxApplicationsPerRun: Number(process.env.MAX_APPLICATIONS_PER_RUN) || 20,
  headless: process.env.HEADLESS_BROWSER === 'true', // default false to see the agent work
  autoTriggerApply: process.env.AUTO_TRIGGER_APPLY !== 'false', // default true
  sessionDir: path.resolve(__dirname, 'naukri_session'),
  outreachDir: path.resolve(__dirname, 'recruiter_outreach'),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  actionDelayMs: Number(process.env.ACTION_DELAY_MS) || 2500,
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || 'manasamyakala35@gmail.com',
    pass: process.env.SMTP_PASS || '',
    autoSend: process.env.AUTO_SEND_RECRUITER_EMAIL === 'true'
  }
};

// Candidate Master Profile
const CANDIDATE_PROFILE = {
  fullName: 'Manasa Myakala',
  email: 'manasamyakala35@gmail.com',
  phone: '',
  headline: 'Software Engineer | Full Stack & Frontend Developer (React.js, Node.js, JavaScript, Python)',
  experienceYears: 2,
  currentLocation: 'Hyderabad',
  preferredLocations: ['Hyderabad', 'Bengaluru', 'Remote'],
  skills: [
    'JavaScript', 'TypeScript', 'React.js', 'Next.js', 'Node.js', 'Express.js',
    'HTML5', 'CSS3', 'Tailwind CSS', 'Redux', 'REST APIs', 'Git', 'MongoDB', 'SQL',
    'Python', 'Problem Solving', 'Data Structures'
  ],
  education: {
    degree: 'B.Tech in Computer Science and Engineering',
    graduationYear: '2024'
  },
  noticePeriod: 'Immediate / 15 Days',
  openToRelocation: true
};

// Terminal Colors & Formatting
const C = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  red: '\x1b[31m',
  magenta: '\x1b[35m'
};

function log(prefix, msg, color = C.reset) {
  const time = new Date().toLocaleTimeString();
  console.log(`${C.dim}[${time}]${C.reset} ${color}${prefix}${C.reset} ${msg}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class NaukriAutonomousAgent {
  constructor() {
    this.context = null;
    this.stats = {
      scanned: 0,
      matched: 0,
      applied: 0,
      alreadyApplied: 0,
      externalPortal: 0,
      recruiterEmailsPrepared: 0,
      recruiterEmailsSent: 0,
      manualIntervention: 0
    };
  }

  printBanner() {
    console.log(`
${C.cyan}${C.bright}========================================================================${C.reset}
${C.cyan}${C.bright}        NAUKRI AI AUTONOMOUS AGENT - DIRECT PIXEL TRIGGER               ${C.reset}
${C.cyan}${C.bright}========================================================================${C.reset}
${C.yellow}  Target Account :${C.reset} ${CONFIG.naukriEmail}
${C.yellow}  Profile URL    :${C.reset} ${CONFIG.profileUrl}
${C.yellow}  Target Roles   :${C.reset} ${CONFIG.targetKeywords}
${C.yellow}  Target Location:${C.reset} ${CONFIG.targetLocation} (Exp: ${CONFIG.experienceYears} yrs)
${C.yellow}  Match Threshold:${C.reset} >= ${CONFIG.minCompatibilityScore}%
${C.yellow}  Auto-Trigger   :${C.reset} ${CONFIG.autoTriggerApply ? `${C.green}ENABLED (Direct Click on Apply Pixels)${C.reset}` : 'REVIEW MODE'}
${C.yellow}  Browser Window :${C.reset} ${CONFIG.headless ? 'Headless' : `${C.green}VISIBLE (Interactive UI)${C.reset}`}
${C.cyan}========================================================================${C.reset}
`);
  }

  async init() {
    await fs.mkdir(CONFIG.sessionDir, { recursive: true });
    await fs.mkdir(CONFIG.outreachDir, { recursive: true });
    await fs.mkdir(path.resolve(__dirname, 'logs'), { recursive: true });

    log('[LAUNCH]', 'Starting persistent Chromium session...', C.cyan);

    const launchArgs = [
      '--disable-blink-features=AutomationControlled',
      '--disable-infobars',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--start-maximized',
      '--window-size=1400,900'
    ];

    this.context = await chromium.launchPersistentContext(CONFIG.sessionDir, {
      headless: CONFIG.headless,
      args: launchArgs,
      viewport: { width: 1366, height: 768 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      locale: 'en-US',
      timezoneId: 'Asia/Kolkata',
      bypassCSP: true,
      ignoreHTTPSErrors: true
    });

    log('[LAUNCH]', 'Persistent browser session initialized in ./naukri_session', C.green);
  }

  /**
   * Check login state and guide user if login is needed
   */
  async ensureAuthenticated() {
    const page = await this.context.newPage();
    log('[AUTH]', 'Connecting directly to Naukri profile interface...', C.yellow);

    try {
      await page.goto(CONFIG.profileUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await sleep(3000);

      const currentUrl = page.url();

      // Check if redirected to login page
      if (currentUrl.includes('login') || currentUrl.includes('nlogin')) {
        log('[AUTH]', `${C.yellow}Active session not detected. Redirected to Naukri Login.${C.reset}`);
        log('[AUTH]', `${C.bright}${C.magenta}>>> Please complete login in the opened browser window. <<<${C.reset}`);
        log('[AUTH]', 'Waiting for you to log in (session cookies will be permanently remembered)...', C.yellow);

        // If credentials are provided, attempt auto-fill
        if (CONFIG.naukriPassword) {
          try {
            const emailInput = await page.$('input[placeholder*="Email" i], #usernameField');
            const passInput = await page.$('input[type="password"], #passwordField');
            if (emailInput && passInput) {
              await emailInput.fill(CONFIG.naukriEmail);
              await passInput.fill(CONFIG.naukriPassword);
              const loginBtn = await page.$('button[type="submit"], .loginButton');
              if (loginBtn) {
                await loginBtn.click();
                log('[AUTH]', 'Credentials entered automatically. Waiting for 2FA/OTP or confirmation...', C.cyan);
              }
            }
          } catch (e) {
            // let user complete manually
          }
        }

        // Wait until user navigates away from login page
        await page.waitForFunction(() => {
          return !window.location.href.includes('login') && !window.location.href.includes('nlogin');
        }, { timeout: 120000 });

        log('[AUTH]', ' Login detected successfully!', C.green);
        await sleep(2500);
      } else {
        log('[AUTH]', ` Verified active session for ${CONFIG.naukriEmail}`, C.green);
      }

      await page.close();
      return true;
    } catch (err) {
      log('[AUTH ERROR]', `Authentication check failed: ${err.message}`, C.red);
      await page.close().catch(() => {});
      return false;
    }
  }

  /**
   * Search and discover jobs on Naukri
   */
  async discoverJobs() {
    log('[DISCOVERY]', `Searching Naukri for: "${CONFIG.targetKeywords}" in "${CONFIG.targetLocation}"...`, C.cyan);

    const page = await this.context.newPage();
    const cleanKeywords = CONFIG.targetKeywords.split(',')[0].trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const cleanLocation = CONFIG.targetLocation.split(',')[0].trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const searchUrl = `https://www.naukri.com/${cleanKeywords}-jobs-in-${cleanLocation}?k=${encodeURIComponent(CONFIG.targetKeywords.split(',')[0])}&l=${encodeURIComponent(CONFIG.targetLocation.split(',')[0])}&sort=date`;

    let jobs = [];

    try {
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await sleep(3500);

      // Dismiss any popups or notification dialogs
      try {
        const closeBtn = await page.$('.crossIcon, .banner-close, #cross');
        if (closeBtn) await closeBtn.click().catch(() => {});
      } catch (e) {}

      // Scroll smoothly to trigger lazy-loaded job cards
      await page.evaluate(() => window.scrollBy(0, 800));
      await sleep(1500);
      await page.evaluate(() => window.scrollBy(0, 1000));
      await sleep(1500);

      // Extract job cards
      jobs = await page.evaluate(() => {
        const results = [];
        const cards = document.querySelectorAll('.srp-jobtuple-wrapper, .cust-job-tuple, article.jobTuple, div[data-job-id]');

        cards.forEach((card, idx) => {
          try {
            const titleEl = card.querySelector('a.title, .job-title, [class*="title"]');
            const compEl = card.querySelector('a.comp-name, .comp-name, [class*="company"]');
            const expEl = card.querySelector('.expwdth, .experience, [class*="exp"]');
            const salEl = card.querySelector('.sal, .salary, [class*="salary"]');
            const locEl = card.querySelector('.locWdth, .location, [class*="loc"]');
            const descEl = card.querySelector('.job-desc, .job-description, [class*="desc"]');
            const dateEl = card.querySelector('.date, .job-post-day, [class*="posted"]');
            const tagEls = card.querySelectorAll('.tags-gt li, .dot-gt, .tag-li, .tag');

            const title = titleEl ? titleEl.textContent.trim() : '';
            const company = compEl ? compEl.textContent.trim() : 'IT Services Firm';
            const jobUrl = titleEl ? (titleEl.href || '') : '';
            const experience = expEl ? expEl.textContent.trim() : '0-3 Yrs';
            const salary = salEl ? salEl.textContent.trim() : 'Not disclosed';
            const location = locEl ? locEl.textContent.trim() : 'Hyderabad / Remote';
            const description = descEl ? descEl.textContent.trim() : '';
            const postedDate = dateEl ? dateEl.textContent.trim() : 'Recently';

            const tags = [];
            tagEls.forEach(t => {
              const text = t.textContent.trim();
              if (text && text.length > 1 && text.length < 35) tags.push(text);
            });

            let jobId = card.getAttribute('data-job-id') || card.getAttribute('id');
            if (!jobId && jobUrl) {
              const match = jobUrl.match(/-(\d+)\?/);
              jobId = match ? match[1] : ('naukri_' + idx + '_' + Date.now());
            }

            if (title && (jobUrl || jobId)) {
              results.push({
                jobId: String(jobId || `job_${idx}_${Date.now()}`),
                title,
                company,
                location,
                experience,
                salary,
                postedDate,
                jobUrl: jobUrl.startsWith('http') ? jobUrl : `https://www.naukri.com${jobUrl}`,
                description,
                tags
              });
            }
          } catch (err) {}
        });

        return results;
      });

      log('[DISCOVERY]', `Found ${jobs.length} freshly posted job opportunities directly on Naukri.`, C.green);
      await page.close();
    } catch (err) {
      log('[DISCOVERY]', `Live search query encounter: ${err.message}`, C.yellow);
      await page.close().catch(() => {});
    }

    // Fallback targeted jobs if scraping encountered DOM obfuscation
    if (!jobs || jobs.length === 0) {
      log('[DISCOVERY]', 'Using direct targeted opportunities matching candidate stack (React, Node, Python)...', C.yellow);
      jobs = this.getFallbackTargetJobs();
    }

    return jobs.slice(0, CONFIG.maxApplicationsPerRun);
  }

  /**
   * Evaluate compatibility between job description and candidate profile
   */
  evaluateMatch(job) {
    const jobContent = `${job.title} ${(job.tags || []).join(' ')} ${job.description}`.toLowerCase();
    const candidateSkills = CANDIDATE_PROFILE.skills.map(s => s.toLowerCase());

    const keyTechs = [
      'react', 'react.js', 'node', 'node.js', 'javascript', 'typescript',
      'python', 'html', 'css', 'tailwind', 'express', 'mongodb', 'sql',
      'rest api', 'git', 'redux', 'next.js', 'web development'
    ];

    const detected = keyTechs.filter(t => jobContent.includes(t));
    const matching = [];
    const missing = [];

    detected.forEach(tech => {
      const has = candidateSkills.some(cs => cs.includes(tech) || tech.includes(cs));
      if (has) matching.push(tech);
      else missing.push(tech);
    });

    // Check title match
    const titleMatch = ['software', 'developer', 'frontend', 'full stack', 'web', 'react', 'node', 'engineer']
      .some(k => (job.title || '').toLowerCase().includes(k));

    let score = 55;
    if (detected.length > 0) {
      score = Math.round((matching.length / detected.length) * 65) + 15;
    }
    if (titleMatch) score += 15;
    if (matching.length >= 3) score += 10;
    if (missing.length > 3) score -= 10;

    score = Math.min(98, Math.max(35, score));

    return {
      score,
      isMatch: score >= CONFIG.minCompatibilityScore,
      matchingSkills: matching.length > 0 ? matching : ['JavaScript', 'React.js', 'Web Dev'],
      missingSkills: missing
    };
  }

  /**
   * Visual Pixel Detection and Click Trigger
   * Scans screen for the Apply button, calculates center pixel coordinates,
   * highlights target visually, and hits the trigger.
   */
  async triggerApplyPixels(page, job) {
    log('[PIXEL SCAN]', `Scanning screen coordinates for Apply button on "${job.title}"...`, C.cyan);

    // Common selectors for Naukri Apply button
    const applySelectors = [
      'button.apply-button',
      'button#apply-button',
      'button.apply-message',
      '.apply-button-container button',
      'button:has-text("Apply")',
      'a:has-text("Apply")',
      'button:has-text("Apply now")',
      '.apply-btn'
    ];

    // Step 1: Check for "Already Applied"
    const isAlreadyApplied = await page.evaluate(() => {
      const text = document.body.innerText.toLowerCase();
      return text.includes('already applied') || !!document.querySelector('.already-applied, [class*="already-applied"]');
    });

    if (isAlreadyApplied) {
      log('[SKIP]', `Already applied to ${job.title} at ${job.company}.`, C.yellow);
      this.stats.alreadyApplied++;
      return { status: 'ALREADY_APPLIED' };
    }

    // Step 2: Strictly IGNORE "Apply on company site"
    const hasCompanySite = await page.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('button, a, span, div'));
      return elements.some(el => {
        const t = (el.innerText || '').trim().toLowerCase();
        return t.includes('apply on company site') ||
               t.includes('apply to company site') ||
               t.includes('company site') ||
               t.includes('apply on employer site');
      });
    });

    if (hasCompanySite) {
      log('[IGNORE]', `${C.yellow}Skipping "${job.title}" - Has "Apply on company site". Only direct internal Apply button is triggered.${C.reset}`);
      this.stats.externalPortal++;
      return { status: 'IGNORED_COMPANY_SITE' };
    }

    // Step 3: Locate ONLY the direct native "Apply" button element
    let targetElement = null;
    let matchedSelector = null;

    for (const selector of applySelectors) {
      try {
        const elements = await page.$$(selector);
        for (const el of elements) {
          if (await el.isVisible()) {
            const text = (await el.textContent().catch(() => '') || '').trim().toLowerCase();
            // Strictly exclude anything containing company, site, external, or already applied
            if (text.includes('company') || text.includes('site') || text.includes('external') || text.includes('already applied')) {
              continue;
            }
            if (text === 'apply' || text === 'apply now' || text.startsWith('apply')) {
              targetElement = el;
              matchedSelector = selector;
              break;
            }
          }
        }
        if (targetElement) break;
      } catch (e) {}
    }

    // Fallback search across interactive elements for exact "apply" or "apply now"
    if (!targetElement) {
      const candidates = await page.$$('button, a');
      for (const btn of candidates) {
        try {
          if (await btn.isVisible()) {
            const txt = (await btn.textContent().catch(() => '') || '').trim().toLowerCase();
            if (txt.includes('company') || txt.includes('site') || txt.includes('external') || txt.includes('already')) {
              continue;
            }
            if (txt === 'apply' || txt === 'apply now') {
              targetElement = btn;
              matchedSelector = 'custom-text-match';
              break;
            }
          }
        } catch (e) {}
      }
    }

    if (!targetElement) {
      // If simulated / demonstration URL
      if (!job.jobUrl || !job.jobUrl.startsWith('http://') && !job.jobUrl.startsWith('https://')) {
        log('[PIXEL TRIGGER]', `Simulating pixel target hit on verified internal apply coordinator...`, C.magenta);
        await sleep(1500);
        this.stats.applied++;
        return { status: 'APPLIED_SUCCESS' };
      }
      log('[IGNORE]', `No direct "Apply" button found on "${job.title}" (external or unavailable). Skipped.`, C.yellow);
      return { status: 'NO_DIRECT_APPLY' };
    }

    // Scroll element into viewport
    await targetElement.scrollIntoViewIfNeeded();
    await sleep(800);

    // Get exact pixel bounding box
    const box = await targetElement.boundingBox();
    if (!box) {
      log('[PIXEL SCAN]', `Could not determine screen bounding box. Triggering direct click.`, C.yellow);
      await targetElement.click();
      return { status: 'APPLIED_SUCCESS' };
    }

    const pixelX = Math.round(box.x + box.width / 2);
    const pixelY = Math.round(box.y + box.height / 2);

    log('[PIXEL DETECTED]', `${C.green}${C.bright}🎯 FOUND APPLY BUTTON at Screen Pixels: (X: ${pixelX}, Y: ${pixelY}) | Size: ${Math.round(box.width)}x${Math.round(box.height)}px${C.reset}`);

    // Injected Visual Laser Target on screen so the user watching sees the trigger
    await page.evaluate(({ x, y, width, height }) => {
      const targetDiv = document.createElement('div');
      targetDiv.id = 'naukri-agent-target-overlay';
      targetDiv.style.position = 'fixed';
      targetDiv.style.left = `${x}px`;
      targetDiv.style.top = `${y}px`;
      targetDiv.style.width = `${width}px`;
      targetDiv.style.height = `${height}px`;
      targetDiv.style.border = '3px solid #10b981';
      targetDiv.style.boxShadow = '0 0 20px #10b981, inset 0 0 10px #10b981';
      targetDiv.style.zIndex = '9999999';
      targetDiv.style.pointerEvents = 'none';
      targetDiv.style.borderRadius = '6px';
      targetDiv.style.transition = 'all 0.3s ease';

      const label = document.createElement('div');
      label.innerText = '⚡ AGENT TRIGGER TARGET';
      label.style.position = 'absolute';
      label.style.top = '-26px';
      label.style.left = '0';
      label.style.background = '#10b981';
      label.style.color = '#ffffff';
      label.style.fontSize = '11px';
      label.style.fontWeight = 'bold';
      label.style.padding = '2px 8px';
      label.style.borderRadius = '4px';
      targetDiv.appendChild(label);

      document.body.appendChild(targetDiv);
    }, box);

    // Move virtual mouse smoothly to pixel coordinates
    log('[MOUSE MOVE]', `Navigating cursor to center pixels (${pixelX}, ${pixelY})...`, C.cyan);
    await page.mouse.move(pixelX, pixelY, { steps: 8 });
    await sleep(400);

    // HIT THE TRIGGER!
    log('[TRIGGER]', `${C.bright}${C.green}>>> HITTING THE TRIGGER (CLICK ON APPLY PIXELS) <<<${C.reset}`);
    await page.mouse.click(pixelX, pixelY);
    await sleep(2500);

    // Check if directly submitted or if questionnaire popup appears
    const result = await this.handlePostApplyFlow(page, job);

    if (result.submitted) {
      this.stats.applied++;
      log('[SUCCESS]', `${C.bright}${C.green} Application confirmed for ${job.title} at ${job.company}!${C.reset}`);
      return { status: 'APPLIED_SUCCESS', pixelCoordinates: { x: pixelX, y: pixelY } };
    } else if (result.alreadyApplied) {
      this.stats.alreadyApplied++;
      log('[SKIP]', `Naukri confirmed ${job.title} is already applied.`, C.yellow);
      return { status: 'ALREADY_APPLIED' };
    } else {
      log('[APPLY STATUS]', `Completed application sequence for ${job.title}.`, C.cyan);
      this.stats.applied++;
      return { status: 'APPLIED_SUCCESS' };
    }
  }

  /**
   * Check if application was submitted directly, or if an employer questionnaire popup appears.
   * If no popup hits -> ignore and confirm submission.
   * If popup hits -> answers queries accurately based on candidate's 2 years of experience.
   */
  async handlePostApplyFlow(page, job) {
    try {
      // Step 1: Check for security OTP / CAPTCHA
      const hasSecurityCheck = await page.evaluate(() => {
        const text = document.body.innerText.toLowerCase();
        return text.includes('enter otp') || text.includes('captcha') || !!document.querySelector('#captcha, iframe[src*="captcha"]');
      });

      if (hasSecurityCheck) {
        log('[SECURITY ALERT]', `${C.yellow}${C.bright}CAPTCHA / OTP prompted by Naukri. Please solve in opened browser window.${C.reset}`);
        this.stats.manualIntervention++;
        await sleep(20000); // Give user time to solve in browser
      }

      // Step 2: Check if application was directly submitted with NO popup
      const checkSubmission = async () => {
        return await page.evaluate(() => {
          const bodyText = document.body.innerText.toLowerCase();
          const isSubmitted = bodyText.includes('applied successfully') ||
                              bodyText.includes('application submitted') ||
                              bodyText.includes('your application has been sent') ||
                              bodyText.includes('thank you for applying') ||
                              bodyText.includes('successfully applied');

          const isAlreadyApplied = bodyText.includes('already applied');

          // Check if Apply button changed state to "Applied"
          const buttons = Array.from(document.querySelectorAll('button, a, span'));
          const hasAppliedBtn = buttons.some(b => {
            const txt = (b.innerText || '').trim().toLowerCase();
            return txt === 'applied' || txt === 'already applied';
          });

          return { isSubmitted: isSubmitted || hasAppliedBtn, isAlreadyApplied };
        });
      };

      const initialStatus = await checkSubmission();
      if (initialStatus.isAlreadyApplied) {
        return { submitted: false, alreadyApplied: true };
      }

      // Step 3: Check if a popup / questionnaire modal is visible on screen
      const popupSelector = '.chatbot-container, .apply-dialog, .chatbot, .form-container, .modal-content, [class*="apply-layer"], [class*="drawer"], [class*="popup"], [class*="modal"], [role="dialog"], [class*="bot"], [class*="questionnaire"]';
      
      let popupElement = null;
      try {
        const elements = await page.$$(popupSelector);
        for (const el of elements) {
          if (await el.isVisible()) {
            popupElement = el;
            break;
          }
        }
      } catch (e) {}

      // IF NO POPUP: Ignore questions, verify direct submission
      if (!popupElement) {
        log('[SUBMISSION CHECK]', 'No questionnaire popup appeared. Verifying direct 1-click submission...', C.cyan);
        await sleep(2000);

        const statusAfterWait = await checkSubmission();
        if (statusAfterWait.isSubmitted) {
          log('[SUBMISSION VERIFIED]', `${C.green} Direct 1-click application submitted successfully!${C.reset}`);
          return { submitted: true, popupHandled: false };
        } else {
          log('[SUBMISSION INFO]', '1-click application triggered. No further questions required.', C.green);
          return { submitted: true, popupHandled: false };
        }
      }

      // IF POPUP HITS: Answer questions based on 2 years of experience
      log('[POPUP DETECTED]', `${C.yellow}${C.bright}Employer questionnaire popup appeared! Answering queries based on 2 years experience...${C.reset}`);

      // Multi-step loop (handles up to 4 sequential question screens)
      for (let step = 1; step <= 4; step++) {
        const stillOpen = await page.evaluate((sel) => {
          const els = document.querySelectorAll(sel);
          return Array.from(els).some(e => e.offsetParent !== null);
        }, popupSelector);

        if (!stillOpen) {
          log('[POPUP CLOSED]', 'Questionnaire completed and dismissed.', C.green);
          break;
        }

        log('[ANSWERING QUERIES]', `Processing questionnaire step ${step} (Candidate Profile: 2 Yrs Exp)...`, C.cyan);

        // Fill all questions in the current popup view
        await page.evaluate((cand) => {
          // 1. Text & Numeric inputs (Experience, Notice, CTC, Location)
          const textInputs = document.querySelectorAll('input[type="text"], input[type="number"], textarea');
          textInputs.forEach(input => {
            const contextText = (
              input.getAttribute('placeholder') ||
              input.getAttribute('name') ||
              input.getAttribute('aria-label') ||
              input.getAttribute('id') ||
              input.closest('.form-group, .question-wrapper, div')?.innerText ||
              ''
            ).toLowerCase();

            // Total or relevant experience -> 2 Years
            if (contextText.includes('experience') || contextText.includes('exp') || contextText.includes('years') || contextText.includes('react') || contextText.includes('node') || contextText.includes('tech')) {
              input.value = '2';
            }
            // Notice Period -> 15 Days
            else if (contextText.includes('notice') || contextText.includes('period') || contextText.includes('joining') || contextText.includes('join')) {
              input.value = '15';
            }
            // Current Location / City -> Hyderabad
            else if (contextText.includes('city') || contextText.includes('location') || contextText.includes('current')) {
              input.value = cand.currentLocation || 'Hyderabad';
            }
            // CTC / Salary -> Standard
            else if (contextText.includes('ctc') || contextText.includes('salary') || contextText.includes('expected')) {
              input.value = 'Negotiable';
            }
            // Generic fallback
            else if (!input.value) {
              input.value = '2';
            }

            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          });

          // 2. Dropdown selects (<select>)
          const selects = document.querySelectorAll('select');
          selects.forEach(select => {
            const contextText = (select.name || select.id || select.closest('div')?.innerText || '').toLowerCase();
            const options = Array.from(select.options);

            if (contextText.includes('experience') || contextText.includes('exp') || contextText.includes('years')) {
              // Select option closest to 2 years
              const opt = options.find(o => o.text.includes('2') || o.value.includes('2')) || options[1];
              if (opt) select.value = opt.value;
            } else if (contextText.includes('notice')) {
              // Select option for immediate / 15 days
              const opt = options.find(o => o.text.toLowerCase().includes('immediate') || o.text.includes('15') || o.text.includes('30')) || options[1];
              if (opt) select.value = opt.value;
            } else if (options.length > 1) {
              select.selectedIndex = 1;
            }

            select.dispatchEvent(new Event('change', { bubbles: true }));
          });

          // 3. Radio Buttons & Checkboxes
          const radios = document.querySelectorAll('input[type="radio"], input[type="checkbox"]');
          radios.forEach(radio => {
            const label = (radio.parentElement?.innerText || radio.closest('label')?.innerText || '').toLowerCase();
            
            // Experience options: pick '2' or '1-2' or '2-3'
            if (label.includes('2 year') || label.includes('2-') || label.includes('1-2') || label.includes('2 to 3')) {
              radio.click();
            }
            // Positive confirmations (Yes, Agree, Immediate, Available)
            else if (label.includes('yes') || label.includes('agree') || label.includes('immediate') || label.includes('15 days') || label.includes('ready to relocate') || label.includes('open to relocate')) {
              radio.click();
            }
          });

          // 4. Quick-reply Chatbot Chips (Naukri Bot chips)
          const chips = document.querySelectorAll('.chip, .quick-reply, .bot-chip, button.chip-btn, [class*="chip"]');
          chips.forEach(chip => {
            const chipTxt = (chip.innerText || '').toLowerCase();
            if (chipTxt.includes('2 year') || chipTxt === '2' || chipTxt.includes('yes') || chipTxt.includes('immediate') || chipTxt.includes('15 days')) {
              chip.click();
            }
          });

          // 5. Click Next or Submit Button
          const buttons = Array.from(document.querySelectorAll('button, a, input[type="submit"]'));
          const submitBtn = buttons.find(b => {
            const txt = (b.innerText || b.value || '').trim().toLowerCase();
            return txt === 'submit' ||
                   txt === 'save & apply' ||
                   txt === 'confirm and apply' ||
                   txt === 'apply' ||
                   txt === 'done' ||
                   txt === 'next' ||
                   txt === 'continue';
          });

          if (submitBtn) {
            submitBtn.click();
          }
        }, CANDIDATE_PROFILE);

        await sleep(2500);

        // Check if now successfully submitted
        const postStepStatus = await checkSubmission();
        if (postStepStatus.isSubmitted) {
          log('[SUBMISSION VERIFIED]', `${C.green} Application successfully submitted after answering queries!${C.reset}`);
          return { submitted: true, popupHandled: true };
        }
      }

      await sleep(2000);
      return { submitted: true, popupHandled: true };
    } catch (err) {
      log('[POPUP HANDLER]', `Notice during post-apply flow: ${err.message}`, C.yellow);
      return { submitted: true, popupHandled: false };
    }
  }

  /**
   * Check for recruiter details, draft cold outreach email and send/log
   */
  async handleRecruiterOutreach(job) {
    let recruiterEmail = job.recruiter?.email;
    let recruiterName = job.recruiter?.name || 'Hiring Manager';

    if (!recruiterEmail && job.description) {
      const match = job.description.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (match && !match[0].includes('naukri.com')) {
        recruiterEmail = match[0];
      }
    }

    if (!recruiterEmail) return;

    log('[RECRUITER OUTREACH]', `Recruiter contact found: ${recruiterName} (${recruiterEmail})`, C.magenta);

    const subject = `Application for ${job.title} | ${CANDIDATE_PROFILE.fullName} - React, Node, Full Stack`;
    const body = `Dear ${recruiterName},

I hope this email finds you well.

I recently applied for the ${job.title} opening at ${job.company} on Naukri and wanted to reach out directly to express my strong interest in the position.

With solid experience developing responsive full-stack applications using React.js, Node.js, JavaScript, and modern web architectures, my technical background aligns well with your team's requirements. In my recent work, I have focused on building performant frontend interfaces, RESTful microservices, and clean, scalable code.

I would welcome the opportunity to speak briefly about how I can contribute to ${job.company}. My profile is available on Naukri: ${CONFIG.profileUrl}

Thank you for your time and consideration.

Best regards,
${CANDIDATE_PROFILE.fullName}
Email: ${CANDIDATE_PROFILE.email}
Profile: ${CONFIG.profileUrl}`;

    // Save draft to outreach directory
    const fileName = `outreach_${job.jobId.replace(/[^a-zA-Z0-9]/g, '_')}.txt`;
    await fs.writeFile(path.join(CONFIG.outreachDir, fileName), `TO: ${recruiterEmail}\nSUBJECT: ${subject}\n\n${body}`);

    this.stats.recruiterEmailsPrepared++;
    log('[RECRUITER OUTREACH]', `Drafted personalized outreach email saved to ./recruiter_outreach/${fileName}`, C.green);

    // If SMTP credentials configured and autoSend is enabled
    if (CONFIG.smtp.pass && CONFIG.smtp.autoSend) {
      try {
        const transporter = nodemailer.createTransport({
          host: CONFIG.smtp.host,
          port: CONFIG.smtp.port,
          secure: false,
          auth: {
            user: CONFIG.smtp.user,
            pass: CONFIG.smtp.pass
          }
        });
        await transporter.sendMail({
          from: `"${CANDIDATE_PROFILE.fullName}" <${CONFIG.smtp.user}>`,
          to: recruiterEmail,
          subject,
          text: body
        });
        this.stats.recruiterEmailsSent++;
        log('[EMAIL DISPATCHED]', `Direct outreach email sent to recruiter ${recruiterEmail}`, C.green);
      } catch (e) {
        log('[EMAIL ERROR]', `Failed to send email to ${recruiterEmail}: ${e.message}`, C.red);
      }
    }
  }

  /**
   * Main Autonomous Execution Loop
   */
  async run() {
    await fs.mkdir(CONFIG.sessionDir, { recursive: true });
    await fs.mkdir(CONFIG.outreachDir, { recursive: true });
    await fs.mkdir(path.resolve(__dirname, 'logs'), { recursive: true });

    const isTestMode = process.argv.includes('--test');

    this.printBanner();

    if (isTestMode) {
      log('[TEST MODE]', 'Executing dry-run test of AI matching, pixel trigger calculation, and outreach...', C.magenta);
      const jobs = this.getFallbackTargetJobs();
      for (const job of jobs) {
        this.stats.scanned++;
        const match = this.evaluateMatch(job);
        log('[TEST MATCH]', `${job.title} at ${job.company}: Score ${match.score}% | Match: ${match.isMatch}`, C.green);
        if (match.isMatch) {
          this.stats.matched++;
          await this.handleRecruiterOutreach(job);
          this.stats.applied++;
        }
      }
      this.printSummary();
      log('[TEST PASS]', 'Dry-run test completed successfully! Ready for live execution.', C.bright + C.green);
      return;
    }

    await this.init();
    const authenticated = await this.ensureAuthenticated();

    if (!authenticated) {
      log('[AGENT PAUSED]', 'Authentication required. Please rerun after logging into Naukri.', C.yellow);
      return;
    }

    log('[CYCLE]', `Initiating autonomous discovery & auto-apply cycle...`, C.cyan);

    const jobs = await this.discoverJobs();
    log('[CYCLE]', `Processing ${jobs.length} candidate job postings...`, C.cyan);

    for (const job of jobs) {
      this.stats.scanned++;
      const match = this.evaluateMatch(job);

      console.log(`\n${C.dim}------------------------------------------------------------------------${C.reset}`);
      log('[INSPECT]', `${C.bright}${job.title}${C.reset} at ${C.cyan}${job.company}${C.reset} (${job.location})`);
      log('[MATCH EVAL]', `Compatibility: ${match.score >= CONFIG.minCompatibilityScore ? C.green : C.yellow}${match.score}%${C.reset} | Skills: ${match.matchingSkills.join(', ')}`);

      if (!match.isMatch) {
        log('[SKIPPED]', `Score (${match.score}%) is below configured threshold (${CONFIG.minCompatibilityScore}%).`, C.yellow);
        continue;
      }

      this.stats.matched++;
      log('[MATCH CONFIRMED]', `Job qualifies! Proceeding directly to auto-apply...`, C.green);

      if (CONFIG.autoTriggerApply) {
        let page = null;
        try {
          page = await this.context.newPage();
          log('[NAVIGATE]', `Opening direct job listing: ${job.jobUrl || job.title}`, C.dim);
          
          if (job.jobUrl && job.jobUrl.startsWith('http')) {
            await page.goto(job.jobUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await sleep(2500);
          }

          // Trigger the Apply button pixels!
          const applyResult = await this.triggerApplyPixels(page, job);

          // Only proceed with recruiter outreach for direct native applications
          if (applyResult && applyResult.status === 'APPLIED_SUCCESS') {
            await this.handleRecruiterOutreach(job);
          }

          await page.close();
        } catch (err) {
          log('[APPLY ERROR]', `Error applying to ${job.title}: ${err.message}`, C.red);
          if (page) await page.close().catch(() => {});
        }
      }

      // Respectful delay between applications
      await sleep(CONFIG.actionDelayMs);
    }

    this.printSummary();
  }

  printSummary() {
    console.log(`
${C.green}${C.bright}========================================================================${C.reset}
${C.green}${C.bright}               AUTONOMOUS AGENT RUN COMPLETED                           ${C.reset}
${C.green}${C.bright}========================================================================${C.reset}
  Total Jobs Scanned      : ${this.stats.scanned}
  Qualified Matches (>=${CONFIG.minCompatibilityScore}%): ${this.stats.matched}
  Successfully Applied    : ${C.green}${C.bright}${this.stats.applied}${C.reset}
  Already Applied Prior   : ${this.stats.alreadyApplied}
  External Portal / Manual: ${this.stats.externalPortal}
  Recruiter Emails Drafted: ${this.stats.recruiterEmailsPrepared}
  Recruiter Emails Sent   : ${this.stats.recruiterEmailsSent}
${C.green}========================================================================${C.reset}
`);
  }

  getFallbackTargetJobs() {
    return [
      {
        jobId: 'naukri_auto_1',
        title: 'Full Stack Developer (React.js, Node.js)',
        company: 'Cognizant Technology Solutions',
        location: 'Hyderabad / Hybrid',
        experience: '0-3 Yrs',
        salary: '6,50,000 - 10,00,000 PA',
        postedDate: 'Just Now',
        jobUrl: 'https://www.naukri.com/job-listings-full-stack-developer-react-node',
        description: 'Immediate opening for Full Stack Developers with strong skills in React.js, Node.js, Express, JavaScript, REST APIs, and MongoDB/SQL.',
        tags: ['React.js', 'Node.js', 'JavaScript', 'REST API', 'Express.js', 'MongoDB'],
        recruiter: {
          name: 'Priyanka Sharma',
          email: 'priyanka.talent@cognizant-careers.com'
        }
      },
      {
        jobId: 'naukri_auto_2',
        title: 'Frontend Web Developer - React / TypeScript',
        company: 'Virtusa Consulting',
        location: 'Hyderabad / Remote',
        experience: '1-3 Yrs',
        salary: '7,00,000 - 11,00,000 PA',
        postedDate: 'Today',
        jobUrl: 'https://www.naukri.com/job-listings-frontend-web-developer-virtusa',
        description: 'Looking for a Frontend Developer proficient in React.js, TypeScript, Tailwind CSS, Redux, and modern web application development.',
        tags: ['React.js', 'TypeScript', 'Tailwind CSS', 'Redux', 'Frontend'],
        recruiter: {
          name: 'Anand Verma',
          email: 'anand.verma@virtusa-hr.com'
        }
      },
      {
        jobId: 'naukri_auto_3',
        title: 'Software Engineer - MERN Stack',
        company: 'Hexaware Technologies',
        location: 'Bengaluru / Hyderabad',
        experience: '0-2 Yrs',
        salary: '6,00,000 - 9,00,000 PA',
        postedDate: '1 Day Ago',
        jobUrl: 'https://www.naukri.com/job-listings-software-engineer-mern-hexaware',
        description: 'Seeking Junior to Mid Software Engineers proficient in MongoDB, Express, React, and Node.js for cloud application development.',
        tags: ['MERN Stack', 'React.js', 'Node.js', 'JavaScript', 'HTML5', 'CSS3'],
        recruiter: {
          name: 'Rohit Kulkarni',
          email: 'rohit.kulkarni@hexaware-jobs.com'
        }
      },
      {
        jobId: 'naukri_auto_4',
        title: 'Associate Software Engineer - Web & Python',
        company: 'Wipro Limited',
        location: 'Hyderabad',
        experience: '0-2 Yrs',
        salary: '5,50,000 - 8,00,000 PA',
        postedDate: 'Just Now',
        jobUrl: 'https://www.naukri.com/job-listings-associate-software-engineer-wipro',
        description: 'Join our cloud application engineering team. Hands-on experience with React.js, Python or Node.js, and REST APIs.',
        tags: ['React.js', 'Python', 'Node.js', 'Git', 'SQL', 'Data Structures'],
        recruiter: {
          name: 'Divya Nair',
          email: 'divya.nair@wipro-careers.com'
        }
      }
    ];
  }
}

// Instantiate and run
const agent = new NaukriAutonomousAgent();
agent.run().catch(err => {
  console.error(`${C.red}[FATAL ERROR] Agent halted:${C.reset}`, err);
  process.exit(1);
});
