"use client";
import { createContext, useContext, useState, useEffect } from "react";
import words from "./words.json";
declare global {
  interface Window {
    clubTranslate?: (
      value: string,
      lang: string,
      exactOnly?: boolean,
    ) => string;
    clubSaveLanguage?: (lang: string) => void;
  }
}
const langs = ["zh-Hant", "en", "ja"] as const;
type Lang = (typeof langs)[number];
const Locale = createContext<{ lang: Lang; change: (lang: Lang) => void }>({
  lang: "zh-Hant",
  change: () => {},
});
function translated(value: string, lang: Lang, exact = false) {
  if (!value || lang === "zh-Hant") return value;
  const pair =
    !exact && Object.hasOwn(words, value) && words[value as keyof typeof words];
  if (pair) return pair[lang === "en" ? 0 : 1];
  return window.clubTranslate?.(value, lang, exact) ?? value;
}
export function useLanguage() {
  const { lang } = useContext(Locale);
  return {
    lang,
    tr: (value: string) => translated(value, lang),
    sample: (value: string) => translated(value, lang, true),
  };
}
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, set] = useState<Lang>("zh-Hant");
  function apply(code: Lang) {
    set(code);
    try {
      localStorage.setItem("clubLang", code);
    } catch {}
    window.clubSaveLanguage?.(code);
  }
  useEffect(() => {
    const code = lang;
    document.documentElement.lang = code;
  }, [lang]);
  function change(code: Lang) {
    const url = new URL(location.href);
    url.searchParams.set("lang", code);
    history.replaceState(null, "", url);
    apply(code);
  }
  useEffect(() => {
    let code = new URLSearchParams(location.search).get("lang");
    try {
      code ||= localStorage.getItem("clubLang");
    } catch {}
    apply(langs.find((x) => x === code) ?? "zh-Hant");
  }, []);
  return (
    <Locale.Provider value={{ lang, change }}>
      <title>{translated("同組 • Pairing Club｜高爾夫球友媒合", lang)}</title>
      <meta
        name="description"
        content={translated(
          "探索北台灣高爾夫球友，選擇日期、球場與節奏，專人安排同組下場。",
          lang,
        )}
      />
      <meta
        property="og:title"
        content={translated("同組 Pairing Club", lang)}
      />
      <meta
        property="og:description"
        content={translated("找個合拍的人，一起下場。", lang)}
      />
      {children}
    </Locale.Provider>
  );
}
export function LanguageSelect() {
  const { lang, change } = useContext(Locale);
  return (
    <select
      className="locale"
      aria-label={translated("語言", lang)}
      value={lang}
      onChange={(e) => change(e.currentTarget.value as Lang)}
    >
      <option value="zh-Hant" lang="zh-Hant">
        繁中
      </option>
      <option value="en" lang="en">
        EN
      </option>
      <option value="ja" lang="ja">
        日本語
      </option>
    </select>
  );
}
