"use strict";
(() => {
  const words = new Map(
    Object.entries({
      ...window.serverWords,
      ...window.clubWords,
      "正在載入…": ["Loading…", "読み込み中…"],
      "同組 · Clubhouse": [
        "Pairing Club · Clubhouse",
        "ペアリングクラブ · クラブハウス",
      ],
      "同組 · 沙盒測試": ["Pairing Club demo", "ペアリングクラブ・テスト"],
      你的球局有新消息: ["New round update", "予約の更新があります"],
      請確認執行此操作: ["Confirm this action?", "この操作を実行しますか？"],
      暫時無法處理: [
        "Please try again later.",
        "時間をおいて再度お試しください。",
      ],
      操作完成: ["Done", "完了しました"],
      會員總數: ["Members", "会員数"],
      "早場練習，偏好策略型球友。": [
        "Early practice round with a partner who enjoys course strategy.",
        "早朝の練習ラウンド。コース攻略が得意な同伴者を希望します。",
      ],
      "末次 無": ["No previous rounds", "前回なし"],
    }),
  );
  // Only match complete tokens for short or non-Chinese keys.
  const keys = [...words.keys()]
    .filter((k) => k.length > 1 && /[\u3400-\u9fff]/.test(k))
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(keys.join("|"), "gu");
  window.clubTranslate = (value, lang, exactOnly = false) => {
    if (typeof value !== "string" || !["en", "ja"].includes(lang)) return value;
    const index = lang === "en" ? 0 : 1;
    const exact = words.get(value) || words.get(value.trim());
    if (exact) return value.replace(value.trim(), () => exact[index]);
    if (exactOnly) {
      const ticket = value.match(/^(#\d+\s+)(.+)$/u);
      const body = ticket && words.get(ticket[2]);
      return body ? ticket[1] + body[index] : value;
    }
    return value
      .replace(pattern, (key) => words.get(key)[index])
      .replace(/(\d+)場/g, index ? "$1件" : "$1 games");
  };
  window.clubSaveLanguage = (lang) => {
    if (!["zh-Hant", "en", "ja"].includes(lang)) return;
    try {
      localStorage.setItem("clubLang", lang);
    } catch {}
    navigator.serviceWorker?.ready
      .then((reg) => reg.active?.postMessage({ clubLang: lang }))
      .catch(() => {});
  };
})();
