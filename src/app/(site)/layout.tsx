import Link from "next/link";
import { BottomTabs, Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { SITE } from "@/lib/config";
import { getViewer } from "@/lib/session";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const v = await getViewer();
  return (
    <>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-ember focus:px-3 focus:py-1">
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto max-w-[1600px] px-3 pb-24 pt-4 sm:px-5 md:pb-10">{children}</main>
        <footer className="mx-auto hidden max-w-[1600px] gap-4 px-5 pb-8 text-xs text-muted md:flex">
          <span>© {new Date().getFullYear()} LiveChat</span>
          <Link href="/rules">Community rules</Link>
          <Link href="/terms">Terms &amp; coins</Link>
          <Link href="/privacy">Privacy</Link>
        </footer>
        <BottomTabs signedIn={!!v?.profile} />
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "Organization", "@id": `${SITE.url}/#org`, name: "LiveChat", url: SITE.url, logo: `${SITE.url}/icon.svg` },
              {
                "@type": "WebSite",
                "@id": `${SITE.url}/#site`,
                name: "LiveChat",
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
