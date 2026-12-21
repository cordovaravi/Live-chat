function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

export const env = {
  get databaseUrl() { return req("DATABASE_URL"); },
  get livekitUrl() { return req("LIVEKIT_URL"); }, // server-to-server, e.g. http://livekit:7880
  get livekitPublicUrl() { return req("NEXT_PUBLIC_LIVEKIT_URL"); }, // wss://live.example.com
  get livekitKey() { return req("LIVEKIT_API_KEY"); },
  get livekitSecret() { return req("LIVEKIT_API_SECRET"); },
  get razorpayKeyId() { return req("RAZORPAY_KEY_ID"); },
  get razorpayKeySecret() { return req("RAZORPAY_KEY_SECRET"); },
  get razorpayWebhookSecret() { return req("RAZORPAY_WEBHOOK_SECRET"); },
  get razorpayxAccountNumber() { return req("RAZORPAYX_ACCOUNT_NUMBER"); },
  get razorpayxWebhookSecret() { return req("RAZORPAYX_WEBHOOK_SECRET"); },
  get encryptionKey() { return req("DATA_ENCRYPTION_KEY"); }, // 32 bytes, base64
  get internalSecret() { return req("INTERNAL_CRON_SECRET"); },
  get adminEmails() {
    return (process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  },
  get chatBlocklist() {
    return (process.env.CHAT_BLOCKLIST ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  },
};
