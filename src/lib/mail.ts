import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { SITE } from "./config";

let transport: Transporter | null = null;

export async function sendMail(to: string, subject: string, text: string) {
  const url = process.env.SMTP_URL;
  if (!url) {
    // Dev without SMTP: print to the server log so you can still sign in.
    console.log(`[mail] to=${to} subject="${subject}"\n${text}`);
    return;
  }
  transport ??= nodemailer.createTransport(url);
  await transport.sendMail({ from: process.env.MAIL_FROM ?? `${SITE.name} <no-reply@localhost>`, to, subject, text });
}
