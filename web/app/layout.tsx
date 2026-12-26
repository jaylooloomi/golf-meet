import "./style.css";
export const metadata = { title: "同組 • Pairing Club｜高爾夫球友媒合" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
