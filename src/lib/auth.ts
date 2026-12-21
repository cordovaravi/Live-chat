import "server-only";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins/email-otp";
import { nextCookies } from "better-auth/next-js";
import { pool } from "./db";
import { sendMail } from "./mail";
import { SITE } from "./config";

const social: Record<string, { clientId: string; clientSecret: string }> = {};
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  social.google = { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET };
}
if (process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET) {
  social.discord = { clientId: process.env.DISCORD_CLIENT_ID, clientSecret: process.env.DISCORD_CLIENT_SECRET };
}

export const enabledSocialProviders = Object.keys(social) as ("google" | "discord")[];

export const auth = betterAuth({
  appName: SITE.name,
  baseURL: process.env.NEXT_PUBLIC_SITE_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  socialProviders: social,
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  account: { accountLinking: { enabled: true, trustedProviders: ["google", "discord", "email-otp"] } },
  rateLimit: { enabled: true, window: 60, max: 30 },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      async sendVerificationOTP({ email, otp }) {
        await sendMail(email, `Your ${SITE.name} code: ${otp}`, `Your ${SITE.name} sign-in code is ${otp}. It expires in 10 minutes.\n\nIf you did not ask for it, ignore this email.`);
      },
    }),
    nextCookies(),
  ],
});
