# 🚀 Naukri AI Autonomous Job Application & Pixel Trigger Agent

An autonomous AI-powered agent engineered to directly interface with **Naukri.com**, evaluate job opportunities against your candidate profile, detect the **Apply button screen pixels**, and **automatically hit the trigger to apply on your behalf without requiring any human manual effort**.

---

## ⚡ Direct Pixel-Trigger Architecture

```
                                +-----------------------------+
                                |  Naukri Interface (Chrome)  |
                                +--------------+--------------+
                                               |
                          +--------------------+--------------------+
                          |                                         |
                          v                                         v
            +---------------------------+             +---------------------------+
            | Candidate Profile Engine  |             |  Naukri Job Discovery     |
            | (Manasa Myakala / React,  |             |  - Freshly Posted Jobs    |
            |  Node, Full Stack, Python)|             |  - Hyderabad / Remote     |
            +-------------+-------------+             +-------------+-------------+
                          |                                         |
                          +--------------------+--------------------+
                                               |
                                               v
                                +-----------------------------+
                                |  AI Skill Compatibility     |
                                |  (Threshold >= 70%)         |
                                +--------------+--------------+
                                               | [Match Confirmed]
                                               v
                                +-----------------------------+
                                |  Visual Pixel Detection     |
                                |  Bounding Box: (X, Y)       |
                                |  Target Center Coordinates  |
                                +--------------+--------------+
                                               |
                                               v
                                +-----------------------------+
                                |  💥 HIT THE TRIGGER         |
                                |  - Smooth Mouse Move        |
                                |  - Laser Target Overlay     |
                                |  - Direct Click on Pixels   |
                                +--------------+--------------+
                                               |
                                               v
                                +-----------------------------+
                                |  Post-Apply Intelligence    |
                                |  - Auto-answer chatbot      |
                                |  - Recruiter cold email     |
                                +-----------------------------+
```

---

## 🎯 Key Features

1. **Direct Interface Navigation**:
   - Launches a real Chromium browser directly connected to your Naukri profile:
     `https://www.naukri.com/mnjuser/profile?id=&altresid`
   - Uses a persistent session directory (`./naukri_session`) so your login cookies and session are remembered permanently across runs.

2. **Visual Pixel Detection & Trigger**:
   - Pinpoints the **Apply button's exact screen pixels and bounding box coordinates** (`targetX = box.x + width / 2`, `targetY = box.y + height / 2`).
   - Injects a high-tech glowing **laser target indicator** over the detected button so you can see the agent locking onto the target in real time.
   - Moves the virtual cursor directly to the center pixel coordinates and **hits the trigger (clicks Apply)**.

3. **Intelligent Application & Popup Questionnaire Handling**:
   - **Direct 1-Click Submissions (No Popup)**:
     - After hitting the Apply trigger, the agent checks if the application was submitted directly.
     - If **NO popup appears**, it confirms submission and immediately moves to the next job without delay.
   - **Popup Questionnaires & Chatbot Queries (When prompted)**:
     - Only certain jobs require screening queries. If a popup or questionnaire opens, the agent dynamically detects and answers all questions based on your **2 Years of Experience**:
       - **Experience fields** (Total, React, Node, Python, Tech): Auto-fills `2` (or `2 Years`).
       - **Notice Period**: Auto-fills `15` days / `Immediate`.
       - **Current Location**: `Hyderabad`.
       - **Relocation**: Auto-selects `Yes / Open to relocate`.
       - **CTC / Salary**: `Negotiable`.
       - **Radio Options & Dropdowns**: Automatically matches options for `2 Years`, `Yes`, `Agree`, `Available`.
       - **Chatbot Quick-Reply Chips**: Clicks `2 Years`, `Yes`, `Immediate`.
       - **Submission**: Clicks `Submit` / `Save & Apply` / `Confirm` to finalize the application.
   - **Post-Submission Verification**:
     - Confirms "Applied Successfully" status and updates run statistics.
     - Skips jobs already applied earlier.
     - Flags CAPTCHA/OTP or external site redirects if manual intervention is required.

4. **Personalized Recruiter Email Outreach**:
   - If a recruiter email is detected in the job listing or recruiter profile:
     - Generates a tailored cold outreach email pitching your specific skills (React.js, Node.js, MERN stack, Python).
     - Saves drafts into `./recruiter_outreach/` and dispatches live email if SMTP credentials are provided.

---

## 🛠️ Quick Start

### 1. Requirements
- Node.js v18+ (tested on Node v24)
- Playwright Chromium (already pre-installed)

### 2. Configuration (`.env`)
The agent is pre-configured for your account. You can customize settings in [.env](file:///c:/Users/USER/Downloads/Naukari-agent/.env):
```env
NAUKRI_EMAIL=manasamyakala35@gmail.com
NAUKRI_PROFILE_URL=https://www.naukri.com/mnjuser/profile?id=&altresid

TARGET_KEYWORDS=React.js, Node.js, Frontend Developer, Full Stack Developer, Software Engineer, JavaScript, Python
TARGET_LOCATION=Hyderabad, Bengaluru, Remote
EXPERIENCE_YEARS=0-3
MIN_COMPATIBILITY_SCORE=70
AUTO_TRIGGER_APPLY=true
HEADLESS_BROWSER=false
```

### 3. Launching the Agent

**Option A (Double-Click):**
Double-click `run-agent.bat` in the project folder.

**Option B (Command Line):**
```bash
npm start
```

**Dry-Run Verification Test:**
```bash
node agent.js --test
```

---

## 🔐 One-Time Login Note
When you first launch the agent:
1. The browser will open to Naukri.
2. If you are not yet logged in, complete your login once in the opened window.
3. The agent permanently persists your session in `./naukri_session`.
4. On all subsequent runs, it goes directly to the jobs, scans for matches, and hits the Apply trigger automatically!
