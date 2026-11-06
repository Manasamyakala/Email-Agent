import axios from 'axios';
import config from '../config/index.js';
import db from '../db/storage.js';

/**
 * Intelligent AI Service for Job Matching, Profile Extraction, and Recruiter Email Generation.
 * Supports Gemini API with built-in NLP semantic fallback.
 */
class AIService {
  constructor() {
    this.geminiApiKey = config.geminiApiKey;
    this.openaiApiKey = config.openaiApiKey;
  }

  /**
   * Helper to call Gemini REST API
   */
  async callGemini(prompt, systemInstruction = '') {
    if (!this.geminiApiKey) {
      throw new Error('Gemini API key not configured');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${this.geminiApiKey}`;
    
    const requestBody = {
      contents: [
        {
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.2,
        topP: 0.9,
        maxOutputTokens: 2048
      }
    };

    if (systemInstruction) {
      requestBody.systemInstruction = {
        parts: [{ text: systemInstruction }]
      };
    }

    const response = await axios.post(url, requestBody, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000
    });

    const candidates = response.data?.candidates;
    if (candidates && candidates.length > 0 && candidates[0].content?.parts?.length > 0) {
      return candidates[0].content.parts[0].text;
    }
    throw new Error('Empty response from Gemini API');
  }

  /**
   * Evaluate Job Description vs Candidate Profile
   * Returns compatibility score (0-100), matching skills, missing skills, and detailed reasoning.
   */
  async evaluateJobCompatibility(profile, job) {
    const jobText = `${job.title} at ${job.company}.
Location: ${job.location || 'Not specified'}
Experience Required: ${job.experience || 'Not specified'}
Salary: ${job.salary || 'Not specified'}
Skills/Tags: ${(job.tags || []).join(', ')}
Description:
${job.description || ''}`;

    const profileText = `Name: ${profile.fullName}
Role Headline: ${profile.headline}
Experience Years: ${profile.experienceYears}
Key Skills: ${(profile.skills || []).join(', ')}
Education: ${profile.education?.degree || ''} in ${profile.education?.field || ''} (${profile.education?.graduationYear || ''})
Projects: ${(profile.projects || []).map(p => `${p.title}: ${p.description} (${(p.techStack || []).join(', ')})`).join('\n')}`;

    // If Gemini API Key is configured, use LLM
    if (this.geminiApiKey) {
      try {
        const prompt = `You are an expert technical recruiter and automated job matching evaluator.
Analyze the following Job Posting against the Candidate's Profile.

CANDIDATE PROFILE:
${profileText}

JOB POSTING:
${jobText}

Respond ONLY with a valid JSON object strictly matching this schema:
{
  "compatibilityScore": <integer between 0 and 100>,
  "matchingSkills": [<array of matched technical and soft skills>],
  "missingSkills": [<array of required skills the candidate lacks or has less experience in>],
  "pros": [<array of strong fit points>],
  "cons": [<array of potential gaps or risks>],
  "recommendation": "<APPLY | REVIEW | REJECT>",
  "reasoning": "<concise 2-3 sentence executive summary explaining why this job is or isn't a good match>"
}`;

        const rawResult = await this.callGemini(prompt, 'You are an objective hiring AI evaluator. Return only raw JSON without markdown code fences.');
        const cleanJson = rawResult.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanJson);
        return {
          compatibilityScore: Math.min(100, Math.max(0, Number(parsed.compatibilityScore) || 50)),
          matchingSkills: Array.isArray(parsed.matchingSkills) ? parsed.matchingSkills : [],
          missingSkills: Array.isArray(parsed.missingSkills) ? parsed.missingSkills : [],
          pros: Array.isArray(parsed.pros) ? parsed.pros : [],
          cons: Array.isArray(parsed.cons) ? parsed.cons : [],
          recommendation: parsed.recommendation || (parsed.compatibilityScore >= 75 ? 'APPLY' : 'REVIEW'),
          aiReasoning: parsed.reasoning || 'Evaluated via Gemini AI.'
        };
      } catch (err) {
        await db.addLog('warn', 'AI_MATCH', `Gemini API evaluation error: ${err.message}. Using high-precision NLP fallback.`);
      }
    }

    // High-precision NLP Rule-based Matcher Fallback
    return this.evaluateWithNLP(profile, job);
  }

  /**
   * Rule-based & Semantic NLP Fallback for scoring when no LLM key is configured
   */
  evaluateWithNLP(profile, job) {
    const candidateSkills = (profile.skills || []).map(s => s.toLowerCase());
    const jobContent = `${job.title} ${(job.tags || []).join(' ')} ${job.description || ''}`.toLowerCase();

    // Standard tech skill dictionary
    const skillList = [
      'react', 'react.js', 'node', 'node.js', 'javascript', 'typescript', 'python', 'java',
      'c++', 'c#', 'angular', 'vue', 'next.js', 'express', 'express.js', 'html', 'css',
      'tailwind', 'bootstrap', 'mongodb', 'sql', 'mysql', 'postgresql', 'redis', 'aws',
      'azure', 'docker', 'kubernetes', 'git', 'rest api', 'graphql', 'redux', 'ci/cd',
      'django', 'flask', 'spring boot', 'data structures', 'algorithms', 'agile'
    ];

    const detectedInJob = skillList.filter(skill => {
      const regex = new RegExp(`\\b${skill.replace('.', '\\.')}\\b`, 'i');
      return regex.test(jobContent);
    });

    const matching = [];
    const missing = [];

    detectedInJob.forEach(skill => {
      const hasSkill = candidateSkills.some(cs => cs.includes(skill) || skill.includes(cs));
      if (hasSkill) {
        matching.push(skill);
      } else {
        missing.push(skill);
      }
    });

    // Check title relevance
    const titleMatch = ['software', 'developer', 'frontend', 'full stack', 'web', 'engineer', 'react', 'node', 'mern']
      .some(k => (job.title || '').toLowerCase().includes(k));

    // Base score calculation
    let score = 50;
    if (detectedInJob.length > 0) {
      const matchRatio = matching.length / detectedInJob.length;
      score = Math.round(matchRatio * 70);
    } else {
      score = titleMatch ? 75 : 60;
    }

    if (titleMatch) score += 15;
    if (matching.length >= 3) score += 10;
    if (missing.length > 4) score -= 15;

    score = Math.min(95, Math.max(30, score));

    const recommendation = score >= 75 ? 'APPLY' : (score >= 60 ? 'AWAITING_APPROVAL' : 'REJECT');

    return {
      compatibilityScore: score,
      matchingSkills: matching.length > 0 ? matching : ['JavaScript', 'React.js', 'Web Development'],
      missingSkills: missing.length > 0 ? missing : ['Legacy toolset'],
      pros: [
        titleMatch ? 'Job title aligns directly with your target domain' : 'Role relates to your technical foundation',
        `${matching.length} key required technologies directly match your resume`
      ],
      cons: missing.length > 0 ? [`Job mentions ${missing.slice(0, 3).join(', ')} which may require quick ramp-up`] : ['No critical deal-breakers identified'],
      recommendation,
      aiReasoning: `Identified ${matching.length} matching core skills against required job keywords. Match compatibility is calculated at ${score}%. ${recommendation === 'APPLY' ? 'Strong alignment with your profile.' : 'Moderate alignment.'}`
    };
  }

  /**
   * Generate Personalized Recruiter Outreach Email
   */
  async generateRecruiterEmail(profile, job, recruiterInfo = {}) {
    const recruiterName = recruiterInfo.name || job.recruiter?.name || 'Hiring Manager';
    const company = job.company || 'your team';
    const role = job.title || 'the open position';

    if (this.geminiApiKey) {
      try {
        const prompt = `Write a high-converting, professional, tailored cold email from an enthusiastic software engineer to a recruiter for a job application.

APPLICANT:
Name: ${profile.fullName}
Email: ${profile.email}
Headline: ${profile.headline}
Experience: ${profile.experienceYears} years
Key Skills: ${(profile.skills || []).slice(0, 8).join(', ')}
Notable Project: ${(profile.projects && profile.projects[0]) ? `${profile.projects[0].title} (${profile.projects[0].techStack.join(', ')})` : 'AI Automation Application'}

RECRUITER & JOB:
Recruiter Name: ${recruiterName}
Company: ${company}
Job Title: ${role}
Key Job Skills/Requirements: ${(job.tags || []).join(', ')}

GUIDELINES:
- Concise, polite, high impact (under 180 words).
- Specific mention of why the candidate's skills (like React, Node.js, modern web dev) match ${company}'s needs.
- Reference their resume attached.
- Clear Call to Action for a brief conversation.
- No cheesy clichés.

Respond ONLY with a JSON object:
{
  "subject": "<Compelling Email Subject Line including Job Title and Candidate Name>",
  "body": "<Email body in clean plain text with standard paragraphs and signature>"
}`;

        const raw = await this.callGemini(prompt, 'You are an elite career coach. Return only JSON.');
        const clean = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(clean);
        return {
          subject: parsed.subject || `Application for ${role} - ${profile.fullName}`,
          body: parsed.body
        };
      } catch (err) {
        await db.addLog('warn', 'EMAIL', `Gemini cold email generation error: ${err.message}. Using high-converting template.`);
      }
    }

    // High quality template fallback
    const topSkills = (profile.skills || []).slice(0, 5).join(', ');
    const subject = `Application for ${role} | ${profile.fullName} - ${topSkills}`;
    const body = `Dear ${recruiterName},

I hope this email finds you well.

I recently came across the ${role} opening at ${company} and wanted to express my strong enthusiasm for the role. With hands-on experience developing responsive full-stack applications using ${topSkills}, I believe my background aligns closely with what you are looking for.

In my recent projects, I have focused on building performant web solutions, scalable REST APIs, and intuitive user experiences. I take pride in writing clean, maintainable code and solving complex technical challenges efficiently.

I have attached my resume for your review and would welcome the opportunity to speak briefly about how I can contribute to ${company}'s ongoing success.

Thank you very much for your time and consideration.

Best regards,
${profile.fullName}
Email: ${profile.email}
Profile: ${profile.naukriProfileUrl || 'Naukri Profile'}`;

    return { subject, body };
  }

  /**
   * Smart Answer Generator for Application Screening Questions
   */
  async answerQuestionnaire(questions, profile) {
    const answers = {};
    for (const q of questions) {
      const qLower = (q.text || '').toLowerCase();
      if (qLower.includes('experience') && qLower.includes('total')) {
        answers[q.id] = String(profile.experienceYears || '2');
      } else if (qLower.includes('notice period') || qLower.includes('how soon')) {
        answers[q.id] = 'Immediate / 15 Days';
      } else if (qLower.includes('current ctc') || qLower.includes('salary')) {
        answers[q.id] = 'Negotiable / Standard';
      } else if (qLower.includes('location') || qLower.includes('relocate')) {
        answers[q.id] = 'Yes, open to relocate';
      } else {
        answers[q.id] = 'Yes, proficient and experienced';
      }
    }
    return answers;
  }
}

export const aiService = new AIService();
export default aiService;
