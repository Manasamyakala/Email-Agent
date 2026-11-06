import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from backend/.env or root .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const config = {
  port: process.env.PORT || 5000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/naukri_agent',
  useLocalStorageFallback: process.env.USE_LOCAL_STORAGE_FALLBACK !== 'false',
  
  // AI Keys
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-1.5-flash',
  openaiApiKey: process.env.OPENAI_API_KEY || '',

  // Naukri Credentials & Automation Settings
  naukri: {
    email: process.env.NAUKRI_EMAIL || 'manasamyakala35@gmail.com',
    password: process.env.NAUKRI_PASSWORD || '',
    profileUrl: process.env.NAUKRI_PROFILE_URL || 'https://www.naukri.com/mnjuser/profile?id=&altresid',
    userDataDir: process.env.NAUKRI_SESSION_DIR || path.resolve(__dirname, '../../naukri_browser_session'),
    headless: process.env.HEADLESS_BROWSER === 'true',
    autoApplyEnabled: process.env.AUTO_APPLY_ENABLED !== 'false', // Default true as requested by user
    minCompatibilityScore: Number(process.env.MIN_COMPATIBILITY_SCORE) || 75,
    maxApplicationsPerRun: Number(process.env.MAX_APPLICATIONS_PER_RUN) || 15,
    searchKeywords: process.env.SEARCH_KEYWORDS || 'Software Engineer, Full Stack Developer, Frontend Developer, React.js, Node.js,SQL, Python',
    searchLocation: process.env.SEARCH_LOCATION || 'Hyderabad, Bengaluru, Remote, India',
    experienceYears: process.env.EXPERIENCE_YEARS || '0-3',
    requestDelayMs: Number(process.env.REQUEST_DELAY_MS) || 2500,
  },

  // Recruiter Email Outreach (SMTP/Gmail)
  email: {
    service: process.env.EMAIL_SERVICE || 'gmail',
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || process.env.NAUKRI_EMAIL || 'manasamyakala35@gmail.com',
    pass: process.env.SMTP_PASS || '',
    senderName: process.env.SENDER_NAME || 'Manasa Myakala',
    sendNotificationsTo: process.env.NOTIFICATION_EMAIL || 'manasamyakala35@gmail.com',
    autoSendRecruiterEmails: process.env.AUTO_SEND_RECRUITER_EMAILS === 'true' // safe default or auto
  }
};

export default config;
