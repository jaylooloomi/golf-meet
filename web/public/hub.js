"use strict";
const $ = (s) => document.querySelector(s),
  esc = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (a) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[a],
    );
const mode = location.pathname.slice(1),
  adminMode = mode === "admin",
  locale = mode === "club-en" ? 1 : mode === "club-ja" ? 2 : 0;
const t = (zh, en, ja) => [zh, en, ja][locale];
document.documentElement.lang = ["zh-Hant", "en", "ja"][locale];
let s = {},
  h = {},
  me,
  admin,
  staff,
  tab,
  toastTimer,
  active = false,
  month = new Date()
    .toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" })
    .slice(0, 7),
  selected = "",
  otp = "",
  secret = "";
const labels = {
  home: t("我的會所", "My club", "マイクラブ"),
  rounds: t("球局與訊息", "Rounds & chat", "予約・メッセージ"),
  people: t("探索球友", "Explore", "ゴルファー"),
  feed: t("動態與短片", "Feed", "フィード"),
  games: t("揪團與包場", "Group rounds", "グループ"),
  courses: t("球場與天氣", "Courses", "ゴルフ場"),
  library: t("相簿與授權", "My media", "アルバム"),
  account: t("帳號與安全", "Security", "アカウント"),
  support: t("客服與安全", "Support", "サポート"),
  schedule: t("排班與收益", "Schedule", "スケジュール"),
  overview: "營運總覽",
  orders: "派單與報價",
  crm: "會員管理",
  checks: "資格及媒體審核",
  cases: "客服工單",
  cms: "網站與推播",
  audit: "稽核與封鎖",
  legal: "條款與隱私",
  reset: "密碼救援",
};
const status = {
  new: "待媒合",
  invited: "待接單",
  quoted: "待確認",
  paid: "已預約",
  done: "完賽",
  settled: "已結算",
  cancelled: "已取消",
  expired: "逾期",
  issue: "爭議",
  refunded: "已退款",
  hold: "保留中",
  declined: "婉拒",
};
const tag = (v) => `<span class="tag">${esc(v)}</span>`;
const card = (title, x) => `<section><h3>${esc(title)}</h3>${x}</section>`;
const metric = (label, x) =>
  `<article>${esc(label)}<b class="metric">${esc(x)}</b></article>`;
const fold = (title, x) =>
  `<details><summary>${esc(title)}</summary>${x}</details>`;
const hidden = (key, val) =>
  `<input type="hidden" name="${key}" value="${esc(val)}">`;
const field = (key, label, type = "text", value = "", req = true) =>
  `<label class="${type === "checkbox" ? "tick" : type === "textarea" ? "wide" : ""}">${esc(label)}${type === "textarea" ? `<textarea maxlength="500" name="${key}" ${req ? "required" : ""}>${esc(value)}</textarea>` : `<input type="${type}" name="${key}" ${type === "checkbox" ? "" : `value="${esc(value)}"`} ${req ? "required" : ""}>`}</label>`;
const select = (key, label, values) =>
  `<label>${label}<select name="${key}">${values.map((x) => `<option value="${esc(x[0])}">${esc(x[1])}</option>`).join("")}</select></label>`;
const form = (a, label, fields = "", props = {}) =>
  `<form data-act="${a}">${Object.entries(props)
    .map(([k, v]) => hidden(k, v))
    .join(
      "",
    )}${fields}<button ${["erase", "disable", "remove"].includes(a) ? 'class="danger"' : ""}>${label}</button></form>`;
const button = (a, label, props) => form(a, label, "", props);
const list = (arr, f) =>
  arr.length
    ? arr.map(f).join("")
    : `<p class="muted">${t("目前沒有紀錄", "No entries yet", "データがありません")}</p>`;
const avatar = (p) =>
  p.photo
    ? "/api/media/" + encodeURIComponent(p.photo)
    : p.pic >= 0
      ? "/p" + Number(p.pic) + ".webp"
      : "/hero.webp";
const media = (r) =>
  r.mime === "video/mp4"
    ? `<video controls playsinline preload="metadata" src="/api/v3/file/${r.id}"></video>`
    : `<a href="/api/v3/file/${r.id}" target="_blank" rel="noopener"><img alt="檔案 ${r.id}" loading="lazy" src="/api/v3/file/${r.id}"></a>`;
const upload = (kind, id) =>
  form(
    kind === "chat" ? "uploadchat" : "upload",
    "上傳",
    field(
      "file",
      kind === "clip"
        ? "MP4 · 16 MB 內，保留前 30 秒無聲畫面"
        : "圖片 · 2 MB 內",
      "file",
    ) +
      (kind === "chat" ? "" : field("caption", "說明", "text", "", false)) +
      (["album", "clip", "story"].includes(kind)
        ? select("scope", "範圍", [
            ["private", "指定授權"],
            ["public", "會員可見"],
          ])
        : "") +
      field("consent", "本人同意授權此檔案", "checkbox"),
    id ? { id } : { kind },
  );
function notice(msg) {
  const x = $("output");
  x.hidden = false;
  x.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (x.hidden = true), 5500);
}
async function api(url, data) {
  const r = await fetch("/api/" + url, {
    cache: "no-store",
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Club": "1" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const x = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(x.detail || "暫時無法處理");
  return x;
}
const labelsI18n = {
  返回首頁: ["Home", "ホーム"],
  回會員中心: ["Member area", "会員ページ"],
  我的會所: ["Club", "クラブ"],
  已預約: ["Booked", "予約済み"],
  收藏: ["Favorites", "お気に入り"],
  未讀對話: ["Unread messages", "未読メッセージ"],
  最近訪客: ["Recent visitors", "最近の訪問者"],
  通知: ["Notifications", "通知"],
  模擬外部寄件匣: ["Demo outbox", "模擬送信履歴"],
  基本資料: ["My profile", "プロフィール"],
  更新資料: ["Save profile", "保存"],
  公開簡介: ["About me", "自己紹介"],
  聯絡驗證: ["Contact verification", "連絡先確認"],
  電子信箱: ["Email", "メール"],
  手機: ["Phone", "携帯番号"],
  索取測試碼: ["Send demo code", "テストコード取得"],
  管道: ["Channel", "方法"],
  再次輸入信箱或手機: ["Confirm contact", "連絡先を確認"],
  一次性碼: ["One-time code", "認証コード"],
  完成驗證: ["Verify", "確認"],
  資料與隱私: ["Data & privacy", "プライバシー"],
  帳號註銷: ["Close account", "退会"],
  查看相簿: ["View album", "アルバムを見る"],
  相簿照片: ["Gallery", "写真"],
  登入: ["Sign in", "ログイン"],
  註冊: ["Sign up", "新規登録"],
  "忘記密碼 →": ["Forgot password →", "パスワード再設定 →"],
  密碼救援: ["Account recovery", "アカウント復旧"],
  邀請碼: ["Invite code", "招待コード"],
  球場: ["Course", "ゴルフ場"],
  人數: ["Group size", "人数"],
  類型: ["Type", "種類"],
  企業: ["Corporate", "法人"],
  私人: ["Private", "プライベート"],
  公開: ["Public", "公開"],
  開團: ["Plan a round", "ラウンド作成"],
  建立球局: ["Create group", "作成"],
  日期: ["Date", "日付"],
  加入球局: ["Join group", "参加"],
  退出球局: ["Leave group", "退出"],
  受邀帳號以逗號分隔: [
    "Invited usernames, comma separated",
    "招待者名をカンマで区切る",
  ],
  球場指南: ["Course guide", "ゴルフ場案内"],
  文字訊息: ["Message", "メッセージ"],
  傳送: ["Send", "送信"],
  附上照片: ["Attach a photo", "写真を送信"],
  標記已讀: ["Mark read", "既読にする"],
  加入行事曆: ["Add to calendar", "予定に追加"],
  協議改期: ["Reschedule", "日程変更"],
  報到: ["Check in", "チェックイン"],
  離場: ["Check out", "チェックアウト"],
  開球時間: ["Tee time", "スタート時間"],
  發送提案: ["Send proposal", "提案する"],
  留言: ["Comment", "コメント"],
  複製連結: ["Copy link", "リンクをコピー"],
  上傳: ["Upload", "アップロード"],
  客服與安全: ["Support & safety", "サポート・安全"],
  建立工單: ["Open ticket", "問い合わせ"],
  詢問助理: ["Ask assistant", "アシスタント"],
  內容: ["Message", "内容"],
  類別: ["Category", "種類"],
  "認證資料 · 請用虛構測試圖片": [
    "Verification · use test images only",
    "本人確認・テスト画像のみ",
  ],
  成年身分審核: ["Age verification", "年齢確認"],
  高爾夫經驗證明: ["Golf experience", "ゴルフ経験"],
  新增媒體: ["Add media", "メディアを追加"],
  限時動態: ["Stories", "ストーリー"],
  短片: ["Video", "動画"],
  "設定／解除休假": ["Toggle day off", "休みを切替"],
  收益明細: ["Earnings", "収益"],
  工作月曆: ["Calendar", "カレンダー"],
  請登入: ["Please sign in", "ログインしてください"],
};
function localize() {
  if (!locale) return;
  for (const node of document.querySelectorAll(
    "h1,h2,h3,summary,button,label,a,option,.metric,article,.tag",
  ))
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = child.textContent.trim();
        if (Object.hasOwn(labelsI18n, text))
          child.textContent = labelsI18n[text][locale - 1];
      }
    }
}

async function refresh() {
  [s, h] = await Promise.all([api("state"), api("v3/portal")]);
  me = s.name;
  admin = s.role === "admin";
  staff = ["admin", "broker", "support"].includes(s.role);
  const menu =
    mode === "legal"
      ? ["legal"]
      : !me
        ? ["home", "reset", "legal"]
        : adminMode && staff
          ? [
              ...(admin ? ["overview"] : []),
              ...(s.role !== "support" ? ["orders"] : []),
              "crm",
              ...(admin
                ? ["checks", "cases", "cms", "audit"]
                : s.role === "support"
                  ? ["cases"]
                  : []),
              "account",
            ]
          : [
              "home",
              "rounds",
              "people",
              "feed",
              "games",
              "courses",
              ...(s.role === "player" ? ["schedule"] : []),
              "library",
              "account",
              "support",
              "legal",
            ];
  const key = location.hash.slice(1).split(":")[0];
  tab = menu.includes(key) ? key : menu[0];
  $("nav").innerHTML =
    menu
      .map(
        (x) =>
          `<a class="${x === tab ? "sel" : ""}" href="#${x}">${labels[x]}</a>`,
      )
      .join("") +
    (staff
      ? `<a href="${adminMode ? "/club" : "/admin"}">${adminMode ? "回會員中心" : "仲介後台 ↗"}</a>`
      : "") +
    '<a href="/">返回首頁</a><div class="tools"><a href="/club">中</a><a href="/club-en">EN</a><a href="/club-ja">日本語</a></div>';
  $("#session").innerHTML = me
    ? esc(me) +
      " · " +
      esc(s.role) +
      button("/logout", t("登出", "Logout", "ログアウト"))
    : "SANDBOX";
  $("#banner").innerHTML =
    `<small>PAIRING CLUB　/　${adminMode ? "OPERATIONS" : "MEMBERS"}</small><h1>${labels[tab]}</h1>${esc(h.settings.notice || t("沙盒體驗 · 僅限成年人於公開球場同行", "Demo · Adults only, public golf courses", "デモ · 成人限定、ゴルフ場でのプレーのみ"))}`;
  $("#content").innerHTML =
    tab === "legal"
      ? legal()
      : tab === "reset"
        ? reset()
        : !me
          ? login()
          : adminMode && !staff
            ? card("限工作人員", "請使用仲介帳號登入。")
            : views[tab]();
  localize();
  $("nav .sel")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (location.hash.includes(":"))
    document
      .getElementById("post" + Number(location.hash.split(":")[1]))
      ?.scrollIntoView();
}
const credentials = () =>
  field("name", t("帳號", "Username", "ユーザー名")) +
  field("password", t("密碼", "Password", "パスワード"), "password");
function login() {
  return (
    card(
      adminMode ? "仲介登入" : t("登入", "Sign in", "ログイン"),
      form(
        "/login",
        t("登入", "Sign in", "ログイン"),
        credentials() +
          (otp ? field("code", "動態碼") : "") +
          "<small>" +
          esc(otp) +
          "</small>",
      ) +
        `<p>沙盒 · ${adminMode ? "desk" : "guest"} / ClubDemo88</p><a href="#reset">忘記密碼 →</a>`,
    ) +
    (!adminMode
      ? fold(
          "註冊",
          form(
            "/register",
            "註冊",
            credentials() +
              field("referral", "邀請碼", "text", "", false) +
              field("adult", "我已成年且同意服務條款", "checkbox"),
          ),
        )
      : "")
  );
}
function reset() {
  return card(
    "找回密碼",
    `<p>限已綁定電子信箱的會員或球友。僅為測試，請勿使用真實個資。</p>` +
      form("recover", "索取驗證碼", field("name", "帳號")) +
      esc(otp) +
      form(
        "reset",
        "重設密碼",
        field("name", "帳號") +
          field("otp", "驗證碼") +
          field("password", "新密碼至少 10 字", "password"),
      ),
  );
}
function legal() {
  return (
    card(
      "服務條款 · 沙盒草案",
      "本平台提供成年球友公開球場媒合。禁止騷擾、冒用、不實經歷、站外加價及非球場私約。請自行確認訂場、球場規章及同行風險。所有示例價格與付款均為模擬，沒有實際扣款。未付款可取消，已確認可由雙方協議改期，爭議交由客服。",
    ) +
    card(
      "陪打同行約定",
      "下場前核對日期、集合地點、場費上限及陪打費。不得未經同意更換人員或拍攝。天候不安全應停止活動並通報仲介。遇緊急事件請直接聯繫當地緊急服務。",
    ) +
    card(
      "個資與肖像",
      "帳號、訂單和訊息供配對與爭議處理。會員可匯出資料、撤回媒體授權及註銷。限時內容 24 小時後停止展示，模擬證明檔案 30 日後清除。歷史交易、稽核及必要的關聯記錄保留，備份按週輪替。禁止提供真實證件。",
    ) +
    card(
      h.settings.company || "同組 · 測試營運方",
      esc(h.settings.contact || "請至會員中心建立工單"),
    )
  );
}
function home() {
  return (
    `<section class="vip"><small>${esc(h.self.tier)}　/　PAIRING CLUB</small><h2>${esc(me)}</h2>${esc(h.self.bio)}<p>邀請碼 ${esc(h.self.code)} · 已邀請 ${h.referrals} 人</p></section><div class="grid metrics">${metric("已預約", s.orders.filter((x) => x.status === "paid").length)}${metric("收藏", s.favorites.length)}${metric("未讀對話", s.chats.filter((x) => !x.mine && !x.seen).length)}</div>` +
    card(
      "最近訪客",
      list(
        h.visits,
        (x) => `<p>${esc(x.visitor)} · ${esc(x.stamp.slice(0, 10))}</p>`,
      ),
    ) +
    card(
      "通知",
      list(s.inbox, (x) => `<p>${esc(x.body)}</p>`),
    ) +
    card(
      "模擬外部寄件匣",
      list(h.deliveries, (x) => `<p>${esc(x.channel)} · ${esc(x.body)}</p>`),
    )
  );
}
function account() {
  const p = s.players.find((x) => x.name === me);
  return (
    card(
      "基本資料",
      form(
        "profile",
        "更新資料",
        field("bio", "公開簡介", "textarea", p?.bio || h.self.bio) +
          (p
            ? field("price", "陪打定價", "number", p.price) +
              field("transport", "交通費", "number", p.transport) +
              field("travel", "跨區說明", "text", p.travel, false)
            : ""),
      ),
    ) +
    card(
      "聯絡驗證",
      `<p>${esc(h.self.email || "尚未設定信箱")}　${esc(h.self.phone || "尚未設定手機")}</p>` +
        ["email", "phone"]
          .map((channel) =>
            form(
              "request",
              "索取測試碼",
              field(
                "target",
                channel === "email" ? "電子信箱" : "手機",
                channel === "email" ? "email" : "tel",
              ),
              { channel },
            ),
          )
          .join("") +
        esc(otp) +
        form(
          "confirm",
          "完成驗證",
          select("channel", "管道", [
            ["email", "信箱"],
            ["phone", "簡訊"],
          ]) +
            field("target", "再次輸入信箱或手機") +
            field("otp", "一次性碼"),
        ),
    ) +
    card(
      "驗證器 MFA",
      h.self.secure
        ? "已啟用驗證器"
        : form(
            "enroll",
            "取得設定金鑰",
            field("password", "目前密碼", "password"),
          ) +
            esc(secret) +
            form("activate", "啟用並登出", field("otp", "驗證器動態碼")),
    ) +
    card(
      "資料與隱私",
      button("export", "下載 JSON") +
        button("push", "測試 Web Push") +
        (!staff
          ? fold(
              "帳號註銷",
              form(
                "erase",
                "永久註銷",
                field("target", "輸入帳號確認") +
                  field("password", "密碼", "password"),
              ),
            )
          : ""),
    )
  );
}
function people() {
  function score(p) {
    const games = s.orders.filter((x) => x.owner === me);
    return (
      (s.favorites.includes(p.name) ? 9 : 0) +
      games.reduce(
        (w, o) =>
          w +
          (o.area === p.area ? 2 : 0) +
          (o.player === p.name && o.status === "settled" ? 5 : 0) +
          (o.preference.includes(p.bio.split("｜")[0]) ? 3 : 0),
        0,
      )
    );
  }
  const people = s.players
    .filter(
      (x) =>
        x.visible && x.approved && x.name !== me && !s.blocked.includes(x.name),
    )
    .sort((a, b) => score(b) - score(a));
  return `<p>${t("模擬推薦依收藏、地區、節奏與完賽紀錄排序", "Ranked using favorites, region, pace and past rounds", "お気に入り、地域、ペースと履歴で並べ替え")}</p><div class="grid">${people.map((x) => `<article><img loading="lazy" src="${avatar(x)}" alt="${esc(x.name)}"><h3>${esc(x.name)}</h3>${tag(x.area)}${tag(x.language)}<p>${esc(x.bio)}</p>NT$ ${x.price} + 交通 ${x.transport} · ${esc(x.travel)}${button("visit", "查看相簿", { target: x.name })}</article>`).join("")}</div>`;
}
function library() {
  return (
    card(
      "認證資料 · 請用虛構測試圖片",
      fold("成年身分審核", upload("identity")) +
        fold("高爾夫經驗證明", upload("experience")),
    ) +
    (s.role === "player"
      ? card(
          "新增媒體",
          ["album", "clip", "story"]
            .map((x, i) => fold(["相簿照片", "短片", "限時動態"][i], upload(x)))
            .join(""),
        )
      : "") +
    `<div class="grid">${list(
      h.assets.filter((r) => r.owner === me && r.kind !== "chat"),
      (r) =>
        `<article>${media(r)}${tag(r.status)}${tag(r.scope)}<p>${esc(r.caption)}</p>${
          r.scope === "private" && ["album", "clip", "story"].includes(r.kind)
            ? form("grant", "授權觀看", field("target", "帳號"), { id: r.id }) +
              h.grants
                .filter((g) => g.asset === r.id)
                .map((g) =>
                  button("revoke", "撤回 " + esc(g.viewer), {
                    target: g.viewer,
                    id: r.id,
                  }),
                )
                .join("")
            : ""
        }${button("remove", "刪除檔案", { id: r.id })}</article>`,
    )}</div>`
  );
}
function feed() {
  return (
    (selected
      ? card(selected + " 的相簿", "<button data-all>查看全部</button>")
      : "") +
    `<div class="grid">${list(
      h.assets.filter(
        (x) =>
          ["album", "story", "clip"].includes(x.kind) &&
          x.status === "approved" &&
          (!selected || x.owner === selected),
      ),
      (r) =>
        `<article>${media(r)}${tag(r.kind)} ${esc(r.owner)}<p>${esc(r.caption)}</p></article>`,
    )}</div>` +
    list(
      s.posts.filter((p) => !selected || selected === p.author),
      (p) =>
        `<section id="post${p.id}"><b>${esc(p.author)}</b><p>${esc(p.body)}</p><div class="tools">${button("like", "♡ " + (h.likes.find((x) => x.post === p.id)?.total || 0), { id: p.id })}<button data-share="${p.id}">複製連結</button></div>${h.replies
          .filter((x) => x.post === p.id)
          .map(
            (x) => `<blockquote>${esc(x.actor)} · ${esc(x.body)}</blockquote>`,
          )
          .join(
            "",
          )}${form("reply", "留言", field("body", "留言"), { id: p.id })}</section>`,
    )
  );
}
function games() {
  return (
    card(
      "開團",
      form(
        "game",
        "建立球局",
        field("course", "球場") +
          field("day", "日期", "date") +
          field("capacity", "人數", "number", 4) +
          select("kind", "類型", [
            ["open", "公開"],
            ["private", "私人"],
            ["corporate", "企業"],
          ]) +
          field("guests", "受邀帳號以逗號分隔", "text", "", false),
      ),
    ) +
    list(h.games, (g) =>
      card(
        g.course,
        tag(g.kind) +
          tag(g.day) +
          esc(g.host) +
          " · " +
          g.size +
          "/" +
          g.capacity +
          (g.host === me
            ? "<p>" + esc(g.roster.join("、")) + "</p>"
            : button("join", g.joined ? "退出球局" : "加入球局", { id: g.id })),
      ),
    )
  );
}

function dates() {
  return (
    field("day", "日期", "date") + field("tee", "開球時間", "time", "08:00")
  );
}
function rounds() {
  return list(s.orders, (o) =>
    card(
      "#" + o.id + " · " + o.course,
      tag(o.day) +
        tag(o.tee) +
        tag(status[o.status]) +
        (o.status !== "paid"
          ? ""
          : `<div class="tools">${button("arrive", "報到", { id: o.id })}${button("leave", "離場", { id: o.id })}<button data-ics="${o.id}">加入行事曆</button></div><p>已報到 ${o.arrival.length} 人 · 已離場 ${o.departure.length} 人</p>${o.proposal ? tag(o.proposal + " " + o.newtee) + (o.proposer === me ? "等待確認" : button("agree", "同意改期", { id: o.id }) + button("reject", "拒絕改期", { id: o.id })) : !o.arrival.length ? fold("協議改期", form("propose", "發送提案", dates(), { id: o.id })) : ""}<div class="messages" data-id="${o.id}">${messages(o.id)}</div>${form("/chat", "傳送", field("body", "文字訊息"), { id: o.id })}${fold("附上照片", upload("chat", o.id))}${button("read", "標記已讀", { id: o.id })}`),
    ),
  );
}
function messages(id) {
  return [
    ...s.chats.filter((m) => m.booking === id),
    ...h.assets
      .filter((m) => m.booking === id)
      .map((m) => ({ ...m, mine: m.owner === me })),
  ]
    .sort((a, b) => String(a.created).localeCompare(String(b.created)))
    .map(
      (m) =>
        `<div class="bubble ${m.mine ? "mine" : ""}">${m.mime ? media(m) : esc(m.body)} <small>${m.seen ? "已讀" : "未讀"}</small></div>`,
    )
    .join("");
}
function schedule() {
  const earned = s.orders.filter(
    (x) => x.player === me && x.status === "settled",
  );
  const [y, m] = month.split("-").map(Number),
    offset = new Date(y, m - 1, 1).getDay();
  return (
    `<div class="grid metrics">${metric(
      "已結算收入",
      earned.reduce((v, x) => v + x.fee, 0),
    )}${metric("完成場次", earned.length)}${metric("接單率", h.stats.answered ? Math.round((h.stats.accepted * 100) / h.stats.answered) + "%" : "—")}${metric("回購率", h.stats.customers ? Math.round((h.stats.repeat * 100) / h.stats.customers) + "%" : "—")}</div>` +
    card(
      "工作月曆",
      `<input type="month" id="month" value="${month}"><div class="cal">${[..."日一二三四五六"].map((x) => "<b>" + x + "</b>").join("")}${"<span></span>".repeat(offset)}${Array.from(
        { length: new Date(y, m, 0).getDate() },
        (_, i) => {
          const d = month + "-" + String(i + 1).padStart(2, "0");
          const n = s.orders.filter(
              (x) =>
                x.day === d &&
                x.player === me &&
                ["paid", "done", "settled", "hold"].includes(x.status),
            ).length,
            off = s.off.some((x) => x.player === me && x.day === d),
            shift = h.shifts.some((x) => x.day === d && x.player === me);
          return `<button data-day="${d}" class="${off ? "vacation" : n || shift ? "busy" : ""}">${i + 1}<i>${off ? "休" : n ? n + "場" : shift ? "排班" : ""}</i></button>`;
        },
      ).join("")}</div>` +
        form(
          "shift",
          "新增時段",
          field("day", "日期", "date") +
            field("start", "開始", "time", "07:00") +
            field("end", "結束", "time", "18:00"),
        ) +
        form("/off", "設定／解除休假", field("day", "日期", "date")) +
        "<p>未設定時段預設可接單，9 洞保留 3 小時、18 洞 6 小時，包含移動緩衝。</p>" +
        h.shifts
          .filter((x) => x.player === me)
          .map((x) =>
            button(
              "unshift",
              x.day + " " + x.starttime + " – " + x.endtime + " ×",
              { day: x.day, start: x.starttime.slice(0, 5) },
            ),
          )
          .join(""),
    ) +
    card(
      "收益明細",
      list(earned, (x) => `<p>${x.day} · ${esc(x.course)} · NT$ ${x.fee}</p>`),
    )
  );
}
const coursesDB = [
  ["林口高爾夫俱樂部", "新北", 25.09, 121.35],
  ["台灣高爾夫俱樂部", "新北", 25.17, 121.43],
  ["美麗華高爾夫鄉村俱樂部", "新北", 25.11, 121.33],
  ["大溪高爾夫俱樂部", "桃園", 24.89, 121.31],
  ["揚昇高爾夫鄉村俱樂部", "桃園", 24.83, 121.16],
  ["老爺關西高爾夫球場", "新竹", 24.79, 121.18],
  ["霧峰高爾夫俱樂部", "台中", 24.06, 120.72],
  ["信誼高爾夫球場", "高雄", 22.81, 120.35],
];
function courses() {
  return (
    card("球場指南", "位置為區域示意，請與球場確認實際地址、開場和天氣。") +
    `<div class="grid">${coursesDB.map(([name, area], i) => `<article><h3>${name}</h3>${tag(area)}<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}">Google Maps ↗</a><p>${i % 2 ? "模擬降雨機率 70% · 請先確認停打規則" : "模擬降雨機率 20% · 注意補水"}</p><a href="https://www.cwa.gov.tw/" target="_blank" rel="noopener">查詢氣象署 ↗</a></article>`).join("")}</div>`
  );
}
function support() {
  return (
    card(
      "客服與安全",
      "如有人身危險，請立即向球場求助，並撥打 110 或 119。此沙盒不提供緊急救援。" +
        form(
          "ticket",
          "建立工單",
          select(
            "kind",
            "類別",
            [
              "客服",
              "安全通報",
              "VIP 專員",
              "私人球局",
              "企業包場",
              "個資刪除",
            ].map((x) => [x, x]),
          ) + field("body", "內容", "textarea"),
        ) +
        form(
          "help",
          "詢問助理",
          field("question", "模擬客服 · 可詢問改期、費用、隱私"),
        ) +
        '<blockquote id="answer"></blockquote>',
    ) + cases()
  );
}
function cases() {
  return list(h.cases, (x) =>
    card(
      "#" + x.id + " " + x.kind,
      tag(x.actor) +
        esc(x.body) +
        (x.answer
          ? "<blockquote>" + esc(x.answer) + "</blockquote>"
          : staff
            ? form("answer", "回覆", field("answer", "處理回覆"), { id: x.id })
            : tag("處理中")),
    ),
  );
}
function overview() {
  return (
    `<div class="grid metrics">${metric("待媒合", s.orders.filter((x) => ["new", "declined", "expired"].includes(x.status)).length)}${metric("會員", h.people.length)}${metric("未回覆工單", h.cases.filter((x) => !x.answer).length)}${metric(
      "平台收入",
      s.orders
        .filter((x) => x.status === "settled")
        .reduce((v, x) => v + x.paid - x.fee, 0),
    )}</div>` +
    card(
      "處理順序",
      "優先列出 Black、Gold，再依訂單編號。請在「派單與報價」指派承辦人或發送邀請。" +
        list(
          s.orders
            .filter((x) => ["new", "issue", "expired"].includes(x.status))
            .slice(0, 10),
          (x) =>
            `<p>#${x.id} · ${esc(x.course)} ${tag(status[x.status])} ${tag(x.assigned || "未分派")}</p>`,
        ),
    ) +
    card(
      "正式服務設定",
      Object.entries(h.providers)
        .map(([k, v]) => tag(k + " · " + (v ? "已配置，待驗證" : "沙盒")))
        .join("") + "<p>不顯示金鑰。請從主機環境變數設定。</p>",
    )
  );
}
function orders() {
  return list(
    s.orders.filter((x) => admin || x.assigned === me),
    (x) =>
      fold(
        "#" + x.id + " · " + x.day + " " + x.course + " · " + status[x.status],
        tag(x.tee) +
          tag(x.holes + " 洞") +
          esc(x.preference) +
          (admin
            ? form(
                "assign",
                "分派",
                select(
                  "target",
                  "仲介",
                  h.people
                    .filter(
                      (p) =>
                        !p.disabled && ["admin", "broker"].includes(p.role),
                    )
                    .map((p) => [p.name, p.name]),
                ),
                { id: x.id },
              )
            : "") +
          (["new", "expired", "declined"].includes(x.status)
            ? form(
                "/invite",
                "送出邀請",
                select(
                  "player",
                  "候選球友",
                  s.players
                    .filter(
                      (p) =>
                        p.approved &&
                        p.visible &&
                        (p.area === x.area || p.travel.includes(x.area)),
                    )
                    .map((p) => [p.name, p.name + " · " + p.price]),
                ) +
                  field("fee", "實收", "number", 3000) +
                  field("extra", "額外費用上限", "number", 4000) +
                  field("rate", "服務費 %", "number", 20),
                { id: x.id },
              )
            : "") +
          list(
            h.quotes.filter((q) => q.booking === x.id),
            (q) =>
              `<p>${esc(q.agent)} → ${esc(q.player)}　NT$ ${q.fee} · ${q.rate}% · 上限 ${q.extra}</p>`,
          ),
      ),
  );
}
function crm() {
  return (
    '<input id="search" placeholder="姓名、偏好或備註">' +
    list(h.people, (p) =>
      fold(
        p.name +
          " · " +
          p.role +
          " · " +
          p.tier +
          (p.disabled ? " · 停權" : ""),
        tag("結算 " + p.total + " 場") +
          tag("末次 " + (p.last || "無")) +
          tag(
            p.last && Date.now() - Date.parse(p.last) > 90 * 86400000
              ? "90 日未回訪"
              : "追蹤中",
          ) +
          form(
            "crm",
            "儲存紀錄",
            field("tags", "偏好標籤", "text", p.tags, false) +
              field("note", "內部備註", "textarea", p.note),
            { target: p.name },
          ) +
          (admin && p.name !== "desk" && p.name !== me
            ? button(
                p.disabled ? "enable" : "disable",
                p.disabled ? "解除停權" : "停權",
                { target: p.name },
              ) +
              form(
                "role",
                "調整權限",
                select("role", "角色", [
                  ["member", "會員"],
                  ["broker", "仲介"],
                  ["support", "客服"],
                  ["admin", "管理員"],
                ]),
                { target: p.name },
              ) +
              form(
                "vip",
                "調整會籍",
                select(
                  "tier",
                  "等級",
                  ["Member", "Gold", "Black"].map((x) => [x, x]),
                ),
                { target: p.name },
              )
            : ""),
      ),
    )
  );
}
function checks() {
  return (
    card(
      "申請人",
      list(
        s.players.filter((x) => !x.approved),
        (p) =>
          esc(p.name) +
          " · " +
          esc(p.bio) +
          button("/approve", "核准球友", { player: p.name }),
      ),
    ) +
    `<div class="grid">${list(
      h.assets.filter((x) => x.kind !== "chat"),
      (r) =>
        `<article>${media(r)}${tag(r.kind)}${tag(r.status)}<p>${esc(r.owner)} · ${esc(r.caption)}</p><p>${esc(r.screening)}</p>${button("review", "核准", { id: r.id, status: "approved" })}${button("review", "拒絕／撤下", { id: r.id, status: "rejected" })}</article>`,
    )}</div>`
  );
}
function cms() {
  return (
    card(
      "首頁設定",
      form(
        "settings",
        "儲存首頁",
        field("title", "主標題", "text", h.settings.title || "找個合拍的人，") +
          select("scene", "主視覺", [
            ["0", "晨光"],
            ["1", "午後"],
            ["2", "黃昏"],
          ]) +
          field("company", "公司", "text", h.settings.company || "同組") +
          field(
            "contact",
            "聯絡方式",
            "text",
            h.settings.contact || "站內客服",
          ),
      ),
    ) +
    card(
      "站內推播",
      form("announce", "向全部會員發布", field("body", "公告", "textarea")),
    )
  );
}
function audit() {
  return (
    card(
      "封鎖清單",
      list(h.blocks, (x) =>
        button("unblock", esc(x.actor) + " → " + esc(x.target) + " · 解除", x),
      ),
    ) +
    card(
      "近期操作",
      list(
        s.events,
        (x) =>
          `<p>${esc(x.created)} · ${esc(x.actor)} · ${esc(x.action)} · ${esc(x.ref)}</p>`,
      ),
    )
  );
}
const views = {
  home,
  account,
  people,
  feed,
  library,
  games,
  rounds,
  courses,
  overview,
  orders,
  crm,
  checks,
  cases,
  cms,
  audit,
  schedule,
  support,
};
function save(name, body, type) {
  const url = URL.createObjectURL(new Blob([body], { type })),
    el = document.createElement("a");
  el.download = name;
  el.href = url;
  el.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (active) return;
  const f = e.target,
    a = f.dataset.act,
    d = Object.fromEntries(new FormData(f));
  if (
    ["erase", "role", "disable", "announce", "remove", "unblock"].includes(a) &&
    !confirm("請確認執行此操作")
  )
    return;
  if (a === "help") {
    $("#answer").textContent = /改期/.test(d.question)
      ? "從球局與訊息提出日期，對方同意後才生效。"
      : /費/.test(d.question)
        ? "請在接受前核對報價和場費上限。"
        : /隱私/.test(d.question)
          ? "私人相簿可逐一撤銷授權。"
          : "請建立工單，由客服追蹤。";
    return;
  }
  if (a === "push") {
    try {
      await api("v3/simulate_push", {});
      if (
        "Notification" in window &&
        navigator.serviceWorker &&
        (await Notification.requestPermission()) === "granted"
      ) {
        await navigator.serviceWorker.register("/sw.js");
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification("同組 · 沙盒測試", {
          body: "你的球局有新消息",
          icon: "/club192.png",
        });
      }
      notice("已建立沙盒通知，請從我的會所查看投遞紀錄。");
    } catch (e) {
      notice(e.message);
    }
    return;
  }
  active = true;
  f.querySelector("button").disabled = true;
  try {
    if (d.file) {
      if (d.file.size > 16000000) throw Error("檔案過大");
      const file = d.file;
      d.file = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result.split(",")[1]);
        r.onerror = rej;
        r.readAsDataURL(file);
      });
    }
    const r = await api(a.startsWith("/") ? a.slice(1) : "v3/" + a, d);
    if (r.code || r.sample || r.secret) {
      otp = r.code || r.sample || "";
      secret = r.secret || "";
      if (a === "/login") {
        if (!f.querySelector("[name=code]"))
          f.insertAdjacentHTML("afterbegin", field("code", "動態碼"));
        notice(otp);
        return;
      }
      await refresh();
      notice(r.message);
      return;
    }
    if (a === "export") {
      save("club.json", JSON.stringify(r, null, 2), "application/json");
      return;
    }
    otp = secret = "";
    if (r.exit || a === "/logout") {
      location.replace("/club");
      return;
    }
    if (a === "visit") {
      selected = d.target;
      location.hash = "feed";
    }
    const idx = [...document.querySelectorAll("details")].map((x, i) =>
      x.open ? i : -1,
    );
    await refresh();
    idx
      .filter((i) => i !== -1)
      .forEach((i) => {
        let x = document.querySelectorAll("details")[i];
        if (x) x.open = true;
      });
    notice(r.message || "操作完成");
  } catch (err) {
    notice(err.message);
  } finally {
    active = false;
    f.querySelector("button").disabled = false;
  }
});
document.addEventListener("click", async (e) => {
  const d = e.target.closest("button")?.dataset || {};
  if (d.day)
    document.querySelectorAll("[name=day]").forEach((x) => (x.value = d.day));
  if (d.all !== undefined) {
    selected = "";
    refresh();
  }
  if (d.share) {
    const link = location.origin + "/club#feed:" + d.share;
    try {
      await navigator.clipboard.writeText(link);
      notice("已複製");
    } catch {
      notice(link);
    }
  }
  if (d.ics) {
    const o = s.orders.find((x) => x.id === Number(d.ics)),
      dt = new Date(o.day + "T" + o.tee + ":00+08:00");
    const fmt = (x) => x.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    save(
      "round.ics",
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//PAIRING CLUB//TW",
        "BEGIN:VEVENT",
        "UID:round-" + o.id + "@pairing.club",
        "DTSTAMP:" + fmt(new Date()),
        "DTSTART:" + fmt(dt),
        "DTEND:" + fmt(new Date(+dt + (o.holes === 9 ? 3 : 6) * 3600000)),
        "SUMMARY:Golf " + o.course.replace(/[\r\n;,\\]/g, " "),
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
      "text/calendar",
    );
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "search")
    document
      .querySelectorAll("details")
      .forEach(
        (x) =>
          (x.hidden = ![
            x.textContent,
            ...Array.from(x.querySelectorAll("input,textarea")).map(
              (i) => i.value,
            ),
          ]
            .join(" ")
            .toLowerCase()
            .includes(e.target.value.toLowerCase())),
      );
});
document.addEventListener("change", (e) => {
  if (e.target.id === "month" && e.target.value) {
    month = e.target.value;
    refresh();
  }
});
window.addEventListener("hashchange", () =>
  refresh().catch((e) => notice(e.message)),
);
refresh().catch((e) => notice(e.message));
setInterval(async () => {
  if (tab === "rounds" && !active && !document.hidden) {
    try {
      [s, h] = await Promise.all([api("state"), api("v3/portal")]);
      if (!s.name) return location.reload();
      document
        .querySelectorAll(".messages")
        .forEach((x) => (x.innerHTML = messages(+x.dataset.id)));
    } catch {}
  }
}, 5000);
