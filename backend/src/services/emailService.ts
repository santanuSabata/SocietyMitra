import nodemailer from 'nodemailer';
import { db, emailLogs } from '../../../src/db';
import { env } from '../config/env';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RwaRegistrationEmailData {
  societyName: string;
  registrationNumber: string;
  city: string;
  state: string;
  address: string;
  pincode: string;
  totalTowers: number;
  totalFlats: number;
  planName: string;
  monthlyPrice: string;
  adminName: string;
  designation: string;
  adminEmail: string;
  adminPhone: string;
  registeredAt: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.smtpHost && env.smtpUser && env.smtpPass);
}

export async function sendNewRwaRegistrationEmail(data: RwaRegistrationEmailData) {
  const toEmail = env.superAdminEmail;
  const subject = `[SocietyMitra] New RWA Registration: ${data.societyName} (${data.city})`;

  const bodyText = [
    `New RWA Society Registered on SocietyMitra`,
    `--------------------------------------------------`,
    `Society Name:        ${data.societyName}`,
    `Registration No.:    ${data.registrationNumber || 'Not provided'}`,
    `Location:            ${data.address}, ${data.city}, ${data.state} - ${data.pincode}`,
    `Scale:               ${data.totalTowers} towers / ${data.totalFlats} flats`,
    `Selected SaaS Plan:  ${data.planName} (INR ${data.monthlyPrice}/month)`,
    `--------------------------------------------------`,
    `RWA Admin Name:      ${data.adminName}`,
    `Designation:         ${data.designation}`,
    `Email:               ${data.adminEmail}`,
    `Phone:               ${data.adminPhone}`,
    `Registered At:       ${data.registeredAt}`,
  ].join('\n');

  const bodyHtml = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#0f172a,#065f46);color:#fff;padding:24px;">
        <h2 style="margin:0;font-size:20px;">New RWA Society Registration</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#d1fae5;">SocietyMitra SaaS Platform Notification</p>
      </div>
      <div style="padding:24px;color:#1e293b;font-size:14px;line-height:1.6;">
        <h3 style="margin:0 0 10px;font-size:15px;color:#065f46;">Society Details</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr><td style="padding:6px 0;color:#64748b;width:160px;">Society Name</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(data.societyName)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Reg. Number</td><td style="padding:6px 0;">${escapeHtml(data.registrationNumber || 'Not provided')}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Address</td><td style="padding:6px 0;">${escapeHtml(`${data.address}, ${data.city}, ${data.state} - ${data.pincode}`)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Towers / Flats</td><td style="padding:6px 0;">${data.totalTowers} towers / ${data.totalFlats} flats</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Selected Plan</td><td style="padding:6px 0;font-weight:700;color:#4f46e5;">${escapeHtml(data.planName)} (₹${escapeHtml(data.monthlyPrice)}/mo)</td></tr>
        </table>
        <h3 style="margin:20px 0 10px;font-size:15px;color:#065f46;">RWA Admin Contact</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr><td style="padding:6px 0;color:#64748b;width:160px;">Full Name</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(data.adminName)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Designation</td><td style="padding:6px 0;">${escapeHtml(data.designation)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Email</td><td style="padding:6px 0;">${escapeHtml(data.adminEmail)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Phone</td><td style="padding:6px 0;">${escapeHtml(data.adminPhone)}</td></tr>
        </table>
        <p style="margin:20px 0 0;font-size:12px;color:#64748b;">
          Review and activate this society inside the <strong>Super Admin Console (/super-admin)</strong>.
        </p>
      </div>
    </div>
  `;

  let status: 'sent' | 'logged_preview' | 'failed' = 'logged_preview';
  let errorMessage: string | null = null;

  if (isSmtpConfigured()) {
    try {
      const transporter = nodemailer.createTransport({
        host: env.smtpHost,
        port: env.smtpPort,
        secure: env.smtpSecure,
        auth: {
          user: env.smtpUser,
          pass: env.smtpPass,
        },
      });
      await transporter.sendMail({
        from: env.smtpFrom,
        to: toEmail,
        subject,
        text: bodyText,
        html: bodyHtml,
      });
      status = 'sent';
    } catch (err) {
      status = 'failed';
      errorMessage = (err as Error).message;
      console.error('[EmailService] SMTP send failed:', errorMessage);
    }
  } else {
    console.log(`\n[Super Admin Email Preview -> ${toEmail}]\n${subject}\n${bodyText}\n`);
  }

  const [logged] = await db
    .insert(emailLogs)
    .values({
      toEmail,
      subject,
      eventType: 'rwa_registration',
      bodyText,
      metadataJson: data as unknown as Record<string, unknown>,
      status,
      errorMessage,
    })
    .returning();

  return {
    id: logged.id,
    status,
    recipient: toEmail,
    subject,
    smtpConfigured: isSmtpConfigured(),
    errorMessage,
  };
}
