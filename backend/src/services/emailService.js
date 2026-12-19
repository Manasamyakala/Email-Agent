
import nodemailer from 'nodemailer';
import config from '../config/index.js';
import db from '../db/storage.js';
import aiService from './aiService.js';

export class EmailService {
  constructor() {
    this.transporter = null;
    this.initTransporter();
  }

  initTransporter() {
    if (config.email.pass) {
      try {
        this.transporter = nodemailer.createTransport({
          host: config.email.host,
          port: config.email.port,
          secure: config.email.secure,
          auth: {
            user: config.email.user,
            pass: config.email.pass
          }
        });
        console.log(` Nodemailer transporter initialized for ${config.email.user}`);
      } catch (e) {
        console.error('Nodemailer init error:', e.message);
        this.transporter = null;
      }
    }
  }

  /**
   * Draft personalized cold email for a recruiter
   */
  async draftRecruiterEmail(job, profile) {
    if (!job.recruiter || !job.recruiter.email) {
      return null;
    }

    const { subject, body } = await aiService.generateRecruiterEmail(profile, job, job.recruiter);

    const emailDraft = {
      subject,
      body,
      recipientEmail: job.recruiter.email,
      recipientName: job.recruiter.name || 'Hiring Manager',
      status: 'DRAFT',
      draftedAt: new Date().toISOString()
    };

    await db.saveJob({
      jobId: job.jobId,
      recruiterEmailDraft: emailDraft
    });

    await db.addLog('info', 'EMAIL', `Generated personalized recruiter email draft for ${job.recruiter.name} (${job.recruiter.email})`, job.jobId);
    return emailDraft;
  }

  /**
   * Send recruiter email
   */
  async sendRecruiterEmail(jobId, customDraft = null) {
    const job = await db.getJobById(jobId);
    if (!job) throw new Error('Job not found');

    const profile = await db.getProfile();
    let draft = customDraft || job.recruiterEmailDraft;

    if (!draft || !draft.body) {
      draft = await this.draftRecruiterEmail(job, profile);
    }

    if (!draft || !draft.recipientEmail) {
      throw new Error('No recipient email available for this job recruiter');
    }

    // If SMTP is configured, send live email
    if (this.transporter) {
      try {
        const mailOptions = {
          from: `"${config.email.senderName || profile.fullName}" <${config.email.user}>`,
          to: draft.recipientEmail,
          subject: draft.subject,
          text: draft.body,
          html: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; padding: 20px;">
            ${draft.body.split('\n\n').map(p => `<p style="margin-bottom: 14px;">${p.replace(/\n/g, '<br/>')}</p>`).join('')}
          </div>`
        };

        const info = await this.transporter.sendMail(mailOptions);
        
        await db.saveJob({
          jobId: job.jobId,
          applicationStatus: job.applicationStatus === 'Applied Successfully' ? 'Applied Successfully' : 'Email Sent',
          recruiterEmailDraft: {
            ...draft,
            status: 'SENT',
            messageId: info.messageId,
            sentAt: new Date().toISOString()
          }
        });

        await db.addLog('success', 'EMAIL', ` Cold outreach email sent to ${draft.recipientEmail} (${draft.subject})`, job.jobId);
        return { success: true, messageId: info.messageId };
      } catch (err) {
        await db.addLog('error', 'EMAIL', `Failed to send email to ${draft.recipientEmail}: ${err.message}`, job.jobId);
        throw err;
      }
    } else {
      // Simulation / Ready mode when SMTP credentials are not yet entered
      await db.saveJob({
        jobId: job.jobId,
        applicationStatus: job.applicationStatus === 'Applied Successfully' ? 'Applied Successfully' : 'Email Sent',
        recruiterEmailDraft: {
          ...draft,
          status: 'SENT (Simulated)',
          sentAt: new Date().toISOString()
        }
      });
      await db.addLog('info', 'EMAIL', `Email prepared & marked sent to ${draft.recipientEmail}. Configure SMTP_PASS in .env for live dispatch.`, job.jobId);
      return { success: true, simulated: true };
    }
  }

  /**
   * Send notification alert to candidate email
   */
  async sendNotification(subject, text) {
    if (!this.transporter || !config.email.sendNotificationsTo) return;
    try {
      await this.transporter.sendMail({
        from: `"Naukri AI Agent" <${config.email.user}>`,
        to: config.email.sendNotificationsTo,
        subject: `[Naukri Agent Alert] ${subject}`,
        text
      });
    } catch (e) {
      console.warn('Failed to send notification email:', e.message);
    }
  }
}

export const emailService = new EmailService();
export default emailService;
