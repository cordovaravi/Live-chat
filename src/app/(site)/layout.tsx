import { cookies } from "next/headers";
import Link from "next/link";
import { AgeGate } from "@/components/AgeGate";
import { CookieBanner } from "@/components/CookieBanner";
import { BottomTabs, Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/lib/config";
import { AGE_COOKIE, CONSENT_COOKIE } from "@/lib/consent";
import { getViewer } from "@/lib/session";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [v, jar] = await Promise.all([getViewer(), cookies()]);
  const ageOk = jar.get(AGE_COOKIE)?.value === "1" || !!v?.profile?.age_confirmed_at;
  const consentSaved = !!jar.get(CONSENT_COOKIE)?.value;
  return (
    <>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-ember focus:px-3 focus:py-1">
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto max-w-[1600px] px-3 pb-24 pt-4 sm:px-5 md:pb-10">{children}</main>
        <footer className="mx-auto hidden max-w-[1600px] gap-4 px-5 pb-8 text-xs text-muted md:flex">
          <span>© {new Date().getFullYear()} {SITE.name}</span>
          <Link href="/rules">Community rules</Link>
          <Link href="/terms">Terms &amp; coins</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/cookies">Cookies</Link>
          <span>18+ only</span>
        </footer>
        <BottomTabs signedIn={!!v?.profile} />
        {!consentSaved && <CookieBanner />}
        {!ageOk && <AgeGate />}
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "Organization", "@id": `${SITE.url}/#org`, name: SITE.name, url: SITE.url, logo: `${SITE.url}/icon.svg` },
              {
                "@type": "WebSite",
                "@id": `${SITE.url}/#site`,
                name: SITE.name,
                url: SITE.url,
                publisher: { "@id": `${SITE.url}/#org` },
                potentialAction: {
                  "@type": "SearchAction",
                  target: { "@type": "EntryPoint", urlTemplate: `${SITE.url}/search?q={query}` },
                  "query-input": "required name=query",
                },
              },
            ],
          }}
        />
    </>
  );
}
