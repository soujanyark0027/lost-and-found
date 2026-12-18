import nodemailer, { type Transporter } from 'nodemailer';
import { env, getServiceFlags } from '../config/env.ts';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!getServiceFlags().emailConfigured) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }
  return transporter;
}

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
  error?: string;
}

export async function sendVerificationEmail(
  recipientEmail: string,
  recipientName: string,
  rawToken: string
): Promise<EmailSendResult> {
  const mailer = getTransporter();
  if (!mailer) {
    return {
      configured: false,
      sent: false,
      error: 'SMTP email service is not configured.',
    };
  }

  const verifyUrl = `${env.appUrl}/?verifyToken=${encodeURIComponent(rawToken)}`;

  try {
    await mailer.sendMail({
      from: env.smtpFrom,
      to: recipientEmail,
      subject: 'FINDIT — Verify Your Campus Email Address',
      text: `Hello ${recipientName},\n\nPlease verify your FINDIT campus account by opening this link:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
      html: `
        <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
          <h2 style="margin-bottom: 12px;">Verify your FINDIT account</h2>
          <p>Hello ${recipientName.replace(/[<>]/g, '')},</p>
          <p>Please verify your email address to complete your FINDIT campus lost &amp; found account setup.</p>
          <p style="margin: 24px 0;">
            <a href="${verifyUrl}" style="background: #1d4ed8; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: 600;">Verify Email Address</a>
          </p>
          <p style="font-size: 13px; color: #475569;">This verification link expires in 24 hours. If you did not register, you may ignore this email.</p>
        </div>
      `,
    });
    return { configured: true, sent: true };
  } catch (err) {
    console.error('[FINDIT] Failed to send verification email:', err instanceof Error ? err.message : 'Error');
    return {
      configured: true,
      sent: false,
      error: 'Unable to deliver verification email through SMTP.',
    };
  }
}

export async function sendPasswordResetEmail(
  recipientEmail: string,
  recipientName: string,
  rawToken: string
): Promise<EmailSendResult> {
  const mailer = getTransporter();
  if (!mailer) {
    return {
      configured: false,
      sent: false,
      error: 'SMTP email service is not configured.',
    };
  }

  const resetUrl = `${env.appUrl}/?resetToken=${encodeURIComponent(rawToken)}`;

  try {
    await mailer.sendMail({
      from: env.smtpFrom,
      to: recipientEmail,
      subject: 'FINDIT — Password Reset Request',
      text: `Hello ${recipientName},\n\nReset your FINDIT password using this link:\n${resetUrl}\n\nThis link expires in 30 minutes.`,
      html: `
        <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
          <h2 style="margin-bottom: 12px;">Reset your FINDIT password</h2>
          <p>Hello ${recipientName.replace(/[<>]/g, '')},</p>
          <p>A password reset was requested for your FINDIT account.</p>
          <p style="margin: 24px 0;">
            <a href="${resetUrl}" style="background: #1d4ed8; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: 600;">Reset Password</a>
          </p>
          <p style="font-size: 13px; color: #475569;">This link expires in 30 minutes. If you did not request this reset, no changes have been made.</p>
        </div>
      `,
    });
    return { configured: true, sent: true };
  } catch (err) {
    console.error('[FINDIT] Failed to send password reset email:', err instanceof Error ? err.message : 'Error');
    return {
      configured: true,
      sent: false,
      error: 'Unable to deliver password reset email through SMTP.',
    };
  }
}
