// Background worker: pings the app's internal tick endpoint every TICK_SECONDS.
const url = `${process.env.APP_INTERNAL_URL ?? "http://localhost:3000"}/api/internal/tick`;
const every = Number(process.env.TICK_SECONDS ?? 15) * 1000;

async function tick() {
  try {
    const res = await fetch(url, { method: "POST", headers: { "x-internal-secret": process.env.INTERNAL_CRON_SECRET ?? "" } });
    if (!res.ok) console.error("tick", res.status, await res.text());
  } catch (e) {
    console.error("tick failed", e.message);
  }
}

console.log("worker started, ticking", url, "every", every / 1000, "s");
for (;;) {
  await tick();
  await new Promise((r) => setTimeout(r, every));
}
