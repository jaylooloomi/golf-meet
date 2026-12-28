import "./style.css";
import Script from "next/script";
export const metadata = {
  manifest: "/manifest.webmanifest",
  icons: { icon: "/club192.png" },
  openGraph: {
    images: ["/hero.webp"],
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL || "http://localhost:8080"),
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <head>
        <link
          rel="preload"
          as="image"
          href="/compact.webp"
          media="(max-width:750px)"
        />
        <link
          rel="preload"
          as="image"
          href="/hero.webp"
          media="(min-width:751px)"
        />
      </head>
      <body>
        <Script src="/server-words.js" strategy="beforeInteractive" />
        <Script src="/club-words.js" strategy="beforeInteractive" />
        <Script src="/translate.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  );
}
