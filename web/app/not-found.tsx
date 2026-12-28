"use client";
import { LanguageProvider, LanguageSelect, useLanguage } from "./locale";
function Missing() {
  const { tr } = useLanguage();
  return (
    <main style={{ padding: "10vh 8vw" }}>
      <LanguageSelect />
      <p>PAIRING CLUB · 404</p>
      <h2>{tr("找不到頁面")}</h2>
      <a href="/">{tr("返回首頁")}</a>
    </main>
  );
}
export default function NotFound() {
  return (
    <LanguageProvider>
      <Missing />
    </LanguageProvider>
  );
}
