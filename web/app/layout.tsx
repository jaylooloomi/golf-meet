import "./style.css";
export const metadata = {
  manifest: "/manifest.webmanifest",
  description: "探索北台灣高爾夫球友，選擇日期、球場與節奏，專人安排同組下場。",
  icons: { icon: "/club192.png" },
  openGraph: {
    title: "同組 Pairing Club",
    description: "找個合拍的人，一起下場。",
    images: ["/hero.webp"],
  },
  metadataBase: new URL(process.env.NEXT_PUBLIC_URL || "http://localhost:8080"),
  title: "同組 • Pairing Club｜高爾夫球友媒合",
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
      <body>{children}</body>
    </html>
  );
}
