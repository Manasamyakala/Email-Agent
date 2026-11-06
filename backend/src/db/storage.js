import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import config from '../config/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');

// MongoDB Schema Definitions
const jobSchema = new mongoose.Schema({
  jobId: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  company: { type: String, required: true },
  location: String,
  experience: String,
  salary: String,
  postedDate: String,
  jobUrl: { type: String, required: true },
  description: String,
  tags: [String],
  recruiter: {
    name: String,
    designation: String,
    email: String,
    profileUrl: String
  },
  compatibilityScore: { type: Number, default: 0 },
  matchStatus: {
    type: String,
    enum: ['PENDING', 'MATCHED', 'LOW_MATCH', 'REJECTED'],
    default: 'PENDING'
  },
  matchingSkills: [String],
  missingSkills: [String],
  pros: [String],
  cons: [String],
  aiReasoning: String,
  applicationStatus: {
    type: String,
    enum: [
      'New Job Found',
      'Analyzing',
      'Match Found',
      'Awaiting Approval',
      'Applied Successfully',
      'Email Sent',
      'Manual Action Required',
      'Rejected / Not Eligible',
      'Already Applied'
    ],
    default: 'New Job Found'
  },
  appliedAt: Date,
  applicationLog: String,
  recruiterEmailDraft: {
    subject: String,
    body: String,
    sentAt: Date,
    status: { type: String, default: 'DRAFT' } // DRAFT, SENT, FAILED
  },
  discoveredAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const profileSchema = new mongoose.Schema({
  fullName: { type: String, default: 'Manasa Myakala' },
  email: { type: String, default: 'manasamyakala35@gmail.com' },
  phone: { type: String, default: '' },
  headline: { type: String, default: 'Software Engineer | Full Stack & Frontend Developer' },
  naukriProfileUrl: { type: String, default: 'https://www.naukri.com/mnjuser/profile?id=&altresid' },
  experienceYears: { type: Number, default: 2 },
  currentLocation: { type: String, default: 'Hyderabad' },
  preferredLocations: { type: [String], default: ['Hyderabad', 'Bengaluru', 'Remote'] },
  skills: {
    type: [String],
    default: [
      'JavaScript', 'TypeScript', 'React.js', 'Next.js', 'Node.js', 'Express.js',
      'HTML5', 'CSS3', 'Tailwind CSS', 'Redux', 'REST APIs', 'Git', 'MongoDB', 'SQL',
      'Python', 'Problem Solving', 'Data Structures'
    ]
  },
  education: {
    degree: { type: String, default: 'Bachelor of Technology (B.Tech)' },
    field: { type: String, default: 'Computer Science and Engineering' },
    university: { type: String, default: '' },
    graduationYear: { type: String, default: '2024' }
  },
  projects: [
    {
      title: String,
      description: String,
      techStack: [String],
      link: String
    }
  ],
  resumeRawText: String,
  resumeFileName: String,
  resumeUpdatedAt: Date,
  updatedAt: { type: Date, default: Date.now }
});

const logSchema = new mongoose.Schema({
  timestamp: { type: Date, default: Date.now },
  level: { type: String, enum: ['info', 'warn', 'error', 'success'], default: 'info' },
  category: { type: String, default: 'SYSTEM' }, // DISCOVERY, AI_MATCH, APPLY, EMAIL, SYSTEM
  message: String,
  jobId: String,
  meta: mongoose.Schema.Types.Mixed
});

let JobModel = null;
let ProfileModel = null;
let LogModel = null;
let isMongoConnected = false;

// Local JSON File Helper
async function ensureDataFiles() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const files = ['jobs.json', 'profile.json', 'logs.json', 'settings.json'];
  for (const f of files) {
    const filePath = path.join(DATA_DIR, f);
    try {
      await fs.access(filePath);
    } catch {
      let initialData = [];
      if (f === 'profile.json') {
        initialData = {
          fullName: 'Manasa Myakala',
          email: 'manasamyakala35@gmail.com',
          phone: '',
          headline: 'Software Engineer | Full Stack & Frontend Developer',
          naukriProfileUrl: 'https://www.naukri.com/mnjuser/profile?id=&altresid',
          experienceYears: 2,
          currentLocation: 'Hyderabad',
          preferredLocations: ['Hyderabad', 'Bengaluru', 'Remote'],
          skills: [
            'JavaScript', 'TypeScript', 'React.js', 'Next.js', 'Node.js', 'Express.js',
            'HTML5', 'CSS3', 'Tailwind CSS', 'Redux', 'REST APIs', 'Git', 'MongoDB', 'SQL',
            'Python', 'Problem Solving', 'Data Structures'
          ],
          education: {
            degree: 'Bachelor of Technology (B.Tech)',
            field: 'Computer Science and Engineering',
            graduationYear: '2024'
          },
          projects: [
            {
              title: 'AI Automated Job Application Agent',
              description: 'Intelligent full-stack agent using React, Node.js, Playwright and LLMs to automate job discovery and applications on Naukri.com.',
              techStack: ['React', 'Node.js', 'Playwright', 'Gemini AI', 'Tailwind CSS']
            },
            {
              title: 'Full Stack E-Commerce Web Application',
              description: 'Modern responsive web application with user authentication, catalog filtering, cart state management and payment flow.',
              techStack: ['React.js', 'Redux', 'Node.js', 'Express.js', 'MongoDB']
            }
          ],
          updatedAt: new Date().toISOString()
        };
      } else if (f === 'settings.json') {
        initialData = {
          autoApplyEnabled: true,
          minCompatibilityScore: 75,
          maxApplicationsPerRun: 15,
          searchKeywords: 'Software Engineer, Full Stack Developer, Frontend Developer, React.js, Node.js',
          searchLocation: 'Hyderabad, Bengaluru, Remote',
          experienceYears: '0-3',
          headless: false,
          autoSendRecruiterEmails: false,
          notificationsEnabled: true
        };
      }
      await fs.writeFile(filePath, JSON.stringify(initialData, null, 2), 'utf8');
    }
  }
}

async function readJson(filename, defaultValue = []) {
  try {
    const filePath = path.join(DATA_DIR, filename);
    const content = await fs.readFile(filePath, 'utf8');
    return JSON.parse(content);
  } catch (err) {
    return defaultValue;
  }
}

async function writeJson(filename, data) {
  const filePath = path.join(DATA_DIR, filename);
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export async function initStorage() {
  await ensureDataFiles();

  if (config.mongodbUri) {
    try {
      mongoose.set('strictQuery', false);
      const conn = await mongoose.connect(config.mongodbUri, {
        serverSelectionTimeoutMS: 2500
      });
      isMongoConnected = true;
      JobModel = mongoose.model('Job', jobSchema);
      ProfileModel = mongoose.model('Profile', profileSchema);
      LogModel = mongoose.model('Log', logSchema);
      console.log(' Connected to MongoDB Atlas / Local Database.');
      return;
    } catch (err) {
      console.log(`ℹ️ MongoDB connection not available (${err.message}). Falling back to local persistent JSON engine in ./data/ seamlessly.`);
      isMongoConnected = false;
    }
  }
}

// Unified Database CRUD API
export const db = {
  isMongo() {
    return isMongoConnected;
  },

  // === JOBS ===
  async getJobs(filter = {}, sort = { discoveredAt: -1 }, limit = 100) {
    if (isMongoConnected && JobModel) {
      return await JobModel.find(filter).sort(sort).limit(limit).lean();
    }
    const jobs = await readJson('jobs.json', []);
    let filtered = jobs;
    if (filter.applicationStatus) {
      filtered = filtered.filter(j => j.applicationStatus === filter.applicationStatus);
    }
    if (filter.matchStatus) {
      filtered = filtered.filter(j => j.matchStatus === filter.matchStatus);
    }
    filtered.sort((a, b) => new Date(b.discoveredAt || 0) - new Date(a.discoveredAt || 0));
    return filtered.slice(0, limit);
  },

  async getJobById(jobId) {
    if (isMongoConnected && JobModel) {
      return await JobModel.findOne({ jobId }).lean();
    }
    const jobs = await readJson('jobs.json', []);
    return jobs.find(j => j.jobId === jobId || j._id === jobId) || null;
  },

  async saveJob(jobData) {
    const now = new Date();
    if (isMongoConnected && JobModel) {
      return await JobModel.findOneAndUpdate(
        { jobId: jobData.jobId },
        { ...jobData, updatedAt: now },
        { upsert: true, new: true }
      ).lean();
    }
    const jobs = await readJson('jobs.json', []);
    const idx = jobs.findIndex(j => j.jobId === jobData.jobId);
    let updated;
    if (idx >= 0) {
      jobs[idx] = { ...jobs[idx], ...jobData, updatedAt: now.toISOString() };
      updated = jobs[idx];
    } else {
      updated = {
        _id: 'job_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        discoveredAt: now.toISOString(),
        ...jobData,
        updatedAt: now.toISOString()
      };
      jobs.unshift(updated);
    }
    await writeJson('jobs.json', jobs);
    return updated;
  },

  async updateJobStatus(jobId, applicationStatus, additionalData = {}) {
    return await this.saveJob({
      jobId,
      applicationStatus,
      ...additionalData
    });
  },

  // === PROFILE ===
  async getProfile() {
    if (isMongoConnected && ProfileModel) {
      let p = await ProfileModel.findOne().lean();
      if (!p) {
        p = await ProfileModel.create({
          fullName: 'Manasa Myakala',
          email: 'manasamyakala35@gmail.com'
        });
      }
      return p;
    }
    return await readJson('profile.json', {});
  },

  async updateProfile(profileData) {
    const now = new Date();
    if (isMongoConnected && ProfileModel) {
      return await ProfileModel.findOneAndUpdate(
        {},
        { ...profileData, updatedAt: now },
        { upsert: true, new: true }
      ).lean();
    }
    const current = await readJson('profile.json', {});
    const updated = { ...current, ...profileData, updatedAt: now.toISOString() };
    await writeJson('profile.json', updated);
    return updated;
  },

  // === SETTINGS ===
  async getSettings() {
    return await readJson('settings.json', {
      autoApplyEnabled: true,
      minCompatibilityScore: 75,
      maxApplicationsPerRun: 15,
      searchKeywords: 'Software Engineer, Full Stack Developer, Frontend Developer, React.js, Node.js',
      searchLocation: 'Hyderabad, Bengaluru, Remote',
      experienceYears: '0-3',
      headless: false,
      autoSendRecruiterEmails: false,
      notificationsEnabled: true
    });
  },

  async updateSettings(settingsData) {
    const current = await this.getSettings();
    const updated = { ...current, ...settingsData };
    await writeJson('settings.json', updated);
    return updated;
  },

  // === LOGS ===
  async addLog(level, category, message, jobId = null, meta = null) {
    const logItem = {
      _id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      jobId,
      meta
    };
    if (isMongoConnected && LogModel) {
      try {
        await LogModel.create(logItem);
      } catch (e) {
        // quiet fallback
      }
    }
    const logs = await readJson('logs.json', []);
    logs.unshift(logItem);
    // keep max 500 logs
    if (logs.length > 500) logs.length = 500;
    await writeJson('logs.json', logs);
    return logItem;
  },

  async getLogs(limit = 100) {
    if (isMongoConnected && LogModel) {
      return await LogModel.find().sort({ timestamp: -1 }).limit(limit).lean();
    }
    const logs = await readJson('logs.json', []);
    return logs.slice(0, limit);
  },

  async clearLogs() {
    if (isMongoConnected && LogModel) {
      await LogModel.deleteMany({});
    }
    await writeJson('logs.json', []);
  }
};

export default db;
