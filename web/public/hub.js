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
  adminMode = mode === "admin";
const languages = ["zh-Hant", "en", "ja"];
let savedLanguage;
try {
  savedLanguage = localStorage.getItem("clubLang");
} catch {}
let locale =
  mode === "club-en"
    ? 1
    : mode === "club-ja"
      ? 2
      : Math.max(
          0,
          languages.indexOf(
            new URLSearchParams(location.search).get("lang") || savedLanguage,
          ),
        );
const originals = new WeakMap();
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
  home: "我的會所",
  rounds: "球局與訊息",
  people: "探索球友",
  feed: "動態與短片",
  games: "揪團與包場",
  courses: "球場與天氣",
  library: "相簿與授權",
  account: "帳號與安全",
  support: "客服與安全",
  schedule: "排班與收益",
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
const copy = (value) => `<span data-copy>${esc(value)}</span>`;
const identity = (value) => `<span translate="no">${esc(value)}</span>`;
const tag = (v) => `<span class="tag">${esc(v)}</span>`;
const card = (title, x) => `<section><h3>${esc(title)}</h3>${x}</section>`;
const metric = (label, x) =>
  `<article>${esc(label)}<b class="metric">${esc(x)}</b></article>`;
const fold = (title, x, heading = esc(title), orderId) =>
  `<details${orderId ? ` data-order="${orderId}"` : ""}><summary><span class="fit"><span>${heading}</span></span></summary>${x}</details>`;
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
  arr.length ? arr.map(f).join("") : `<p class="muted">${"目前沒有紀錄"}</p>`;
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
  translateTree(x);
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
const picker = document.createElement("div");
picker.id = "languages";
picker.innerHTML = ["中", "EN", "日本語"]
  .map(
    (label, i) =>
      `<button type="button" lang="${languages[i]}" data-locale="${i}">${label}</button>`,
  )
  .join("");
$("header").append(picker);
const tr = (text, exact = false) =>
  window.clubTranslate(text, languages[locale], exact);
function translateTree(root) {
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const child = nodes.currentNode;
    const node = child.parentElement;
    if (node.closest("textarea,script,style,#languages,[translate=no]"))
      continue;
    if (
      node.matches("option") &&
      ["player", "target", "viewer", "agent"].includes(node.parentElement.name)
    )
      continue;
    const original = originals.get(child) ?? child.data;
    if (!original.trim()) continue;
    originals.set(child, original);
    // Dynamic content may only match a complete fixture; never translate substrings in chat.
    const exact = !!node.closest("[data-copy]");
    const next = tr(original, exact);
    if (child.data !== next) child.data = next;
  }
  for (const attr of ["placeholder", "title", "alt", "aria-label"]) {
    for (const el of root.querySelectorAll("[" + attr + "]")) {
      const field = el.getAttributeNode(attr);
      const original = originals.get(field) ?? field.value;
      originals.set(field, original);
      field.value = tr(original);
    }
  }
}
function localize() {
  document.documentElement.lang = languages[locale];
  window.clubSaveLanguage(languages[locale]);
  document.title = tr("同組 · Clubhouse");
  for (const btn of picker.children)
    btn.setAttribute(
      "aria-pressed",
      String(Number(btn.dataset.locale) === locale),
    );
  translateTree(document.body);
  // Intrinsic grid sizing reserves the largest localized line count without cloning controls.
  for (const box of document.querySelectorAll(".fit")) {
    const alternates = languages.filter((_, i) => i !== locale);
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const sizes = ["", ""];
    while (walker.nextNode()) {
      const child = walker.currentNode;
      const original = originals.get(child) ?? child.data;
      const parent = child.parentElement;
      alternates.forEach((lang, i) => {
        sizes[i] += parent.closest("[translate=no]")
          ? original
          : window.clubTranslate(
              original,
              lang,
              !!parent.closest("[data-copy]"),
            );
      });
    }
    box.dataset.other = sizes[0];
    box.dataset.third = sizes[1];
  }
}
picker.addEventListener("click", (e) => {
  const value = e.target.dataset.locale;
  if (value === undefined) return;
  locale = Number(value);
  const url = new URL(location.href);
  if (["club", "club-en", "club-ja"].includes(mode)) {
    url.pathname = ["/club", "/club-en", "/club-ja"][locale];
    url.searchParams.delete("lang");
  } else if (locale) url.searchParams.set("lang", languages[locale]);
  else url.searchParams.delete("lang");
  history.replaceState(null, "", url);
  localize();
});
localize();

let revision = 0;
const updates = $("#orderUpdate");
async function refresh() {
  const request = ++revision;
  const data = await Promise.all([api("state"), api("v3/portal")]);
  if (revision !== request) return;
  [s, h] = data;
  updates.hidden = true;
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
    '<a href="/">返回首頁</a>';
  $("#session").innerHTML = me
    ? `<span>${identity(me)} · <span>${esc(s.role)}</span></span>` +
      button("/logout", "登出")
    : "SANDBOX";
  $("#banner").innerHTML =
    `<small>PAIRING CLUB　/　${adminMode ? "OPERATIONS" : "MEMBERS"}</small><h1>${labels[tab]}</h1>${esc(h.settings.notice || "沙盒體驗 · 僅限成年人於公開球場同行")}`;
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
  if (tab === "orders" && location.hash.startsWith("#orders:")) {
    const id = Number(location.hash.split(":")[1]);
    const row = document.querySelector(`details[data-order="${id}"]`);
    if (row) {
      row.open = true;
      row.querySelector("summary").focus({ preventScroll: true });
      row.querySelector("summary").scrollIntoView({ block: "start" });
    }
  } else if (location.hash.includes(":"))
    document
      .getElementById("post" + Number(location.hash.split(":")[1]))
      ?.scrollIntoView();
}
const credentials = () =>
  field("name", "帳號") + field("password", "密碼", "password");
function login() {
  return (
    card(
      adminMode ? "仲介登入" : "登入",
      form(
        "/login",
        "登入",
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
    `<section class="vip"><small><span>${esc(h.self.tier)}</span>　/　PAIRING CLUB</small><h2 translate="no">${esc(me)}</h2>${copy(h.self.bio)}<p>邀請碼 ${esc(h.self.code)} · 已邀請 ${h.referrals} 人</p></section><div class="grid metrics">${metric("已預約", s.orders.filter((x) => x.status === "paid").length)}${metric("收藏", s.favorites.length)}${metric("未讀對話", s.chats.filter((x) => !x.mine && !x.seen).length)}</div>` +
    card(
      "最近訪客",
      list(
        h.visits,
        (x) => `<p>${identity(x.visitor)} · ${esc(x.stamp.slice(0, 10))}</p>`,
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
  return `<p data-phrase>${"模擬推薦依收藏、地區、節奏與完賽紀錄排序"}</p><div class="grid">${people.map((x) => `<article><img loading="lazy" src="${avatar(x)}" alt="${esc(x.name)}"><h3 translate="no">${esc(x.name)}</h3>${tag(x.area)}${tag(x.language)}<p>${copy(x.bio)}</p>NT$ ${x.price} + 交通 ${x.transport} · ${esc(x.travel)}${button("visit", "查看相簿", { target: x.name })}</article>`).join("")}</div>`;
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
        `<article>${media(r)}${tag(r.status)}${tag(r.scope)}<p>${copy(r.caption)}</p>${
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
        `<article>${media(r)}${tag(r.kind)} ${esc(r.owner)}<p>${copy(r.caption)}</p></article>`,
    )}</div>` +
    list(
      s.posts.filter((p) => !selected || selected === p.author),
      (p) =>
        `<section id="post${p.id}"><b>${identity(p.author)}</b><p>${copy(p.body)}</p><div class="tools">${button("like", "♡ " + (h.likes.find((x) => x.post === p.id)?.total || 0), { id: p.id })}<button data-share="${p.id}">複製連結</button></div>${h.replies
          .filter((x) => x.post === p.id)
          .map(
            (x) =>
              `<blockquote>${identity(x.actor)} · ${copy(x.body)}</blockquote>`,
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
function roundActions(o) {
  const id = { id: o.id };
  if (o.player === me && o.status === "invited")
    return button("/quoted", "接受邀請", id) + button("/declined", "婉拒", id);
  if (o.owner === me && o.status === "quoted")
    return button("/hold", "保留時段", id);
  if (o.owner === me && o.status === "hold")
    return button("/pay", "模擬付款", id);
  if (
    o.status === "paid" &&
    ((o.owner === me && !o.customer_done) ||
      (o.player === me && !o.player_done))
  )
    return button("/finish", "確認完賽", id);
  return "";
}
function rounds() {
  return list(s.orders, (o) =>
    card(
      "#" + o.id + " · " + o.course,
      tag(o.day) +
        tag(o.tee) +
        tag(status[o.status]) +
        (o.fee
          ? `<p>${identity(o.player)} · NT$ ${o.fee} + ${o.rate}% · 合計 NT$ ${o.fee + Math.round((o.fee * o.rate) / 100)} · 額外上限 NT$ ${o.extra}</p>`
          : "") +
        roundActions(o) +
        (o.status !== "paid"
          ? ""
          : `<div class="tools">${button("arrive", "報到", { id: o.id })}${button("leave", "離場", { id: o.id })}<button data-ics="${o.id}">加入行事曆</button></div><p>已報到 ${o.arrival.length} 人 · 已離場 ${o.departure.length} 人</p>${o.proposal ? tag(o.proposal + " " + o.newtee) + (o.proposer === me ? "等待確認" : button("agree", "同意改期", { id: o.id }) + button("reject", "拒絕改期", { id: o.id })) : !o.arrival.length ? fold("協議改期", form("propose", "發送提案", dates(), { id: o.id })) : ""}<div class="messages" data-id="${o.id}">${messages(o.id)}</div>${form("/chat", "傳送", field("body", "文字訊息"), { id: o.id })}${fold("附上照片", upload("chat", o.id))}${button("read", "標記已讀", { id: o.id })}`),
    ),
  );
}
function messages(id, state = s, portal = h) {
  return [
    ...state.chats.filter((m) => m.booking === id),
    ...portal.assets
      .filter((m) => m.booking === id)
      .map((m) => ({ ...m, mine: m.owner === me })),
  ]
    .sort((a, b) => String(a.created).localeCompare(String(b.created)))
    .map(
      (m) =>
        `<div class="bubble ${m.mine ? "mine" : ""}">${m.mime ? media(m) : copy(m.body)} <small>${m.seen ? "已讀" : "未讀"}</small></div>`,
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
        copy(x.body) +
        (x.answer
          ? "<blockquote>" + copy(x.answer) + "</blockquote>"
          : staff
            ? form("answer", "回覆", field("answer", "處理回覆"), { id: x.id })
            : tag("處理中")),
    ),
  );
}
const needsMatch = (x) => ["new", "declined", "expired"].includes(x.status);
function overview() {
  return (
    `<div class="grid metrics">${metric("待媒合", s.orders.filter(needsMatch).length)}${metric("會員總數", h.people.length)}${metric("未回覆工單", h.cases.filter((x) => !x.answer).length)}${metric(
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
            .filter((x) => needsMatch(x) || x.status === "issue")
            .slice(0, 10),
          (x) =>
            `<p><a class="taskLink" href="#orders:${x.id}">#${x.id} · ${esc(x.course)} ↗</a> ${tag(status[x.status])} ${tag(x.assigned || "未分派")}</p>`,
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
          `<div class="fit">${copy(x.preference)}</div>` +
          `<p class="fit"><span>${x.owner ? identity(x.owner) : "會員"} → ${x.player ? identity(x.player) : "待邀請"} · ${x.assigned ? identity(x.assigned) : "未分派"}</span></p>` +
          (x.reason ? `<p>${copy(x.reason)}</p>` : "") +
          (admin && x.status === "done" && Date.parse(x.deadline) <= Date.now()
            ? button("/settle", "完成結算", { id: x.id })
            : "") +
          (admin && ["paid", "issue", "done"].includes(x.status)
            ? form("/refund", "確認退款", field("reason", "退款原因"), {
                id: x.id,
              })
            : "") +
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
          (needsMatch(x)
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
              `<p>${identity(q.agent)} → ${identity(q.player)}　NT$ ${q.fee} · ${q.rate}% · 上限 ${q.extra}</p>`,
          ),
        undefined,
        x.id,
      ),
  );
}
function crm() {
  return (
    '<input id="search" placeholder="姓名、偏好或備註">' +
    list(h.people, (p) =>
      fold(
        p.name,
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
        `${identity(p.name)} · <span>${esc(p.role)}</span> · <span>${esc(p.tier)}</span>${p.disabled ? " · 停權" : ""}`,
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
          copy(p.bio) +
          button("/approve", "核准球友", { player: p.name }),
      ),
    ) +
    `<div class="grid">${list(
      h.assets.filter((x) => x.kind !== "chat"),
      (r) =>
        `<article>${media(r)}${tag(r.kind)}${tag(r.status)}<p>${esc(r.owner)} · ${copy(r.caption)}</p><p>${esc(r.screening)}</p>${button("review", "核准", { id: r.id, status: "approved" })}${button("review", "拒絕／撤下", { id: r.id, status: "rejected" })}</article>`,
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
          `<p>${esc(x.created)} · ${identity(x.actor)} · ${esc(x.action)} · ${esc(x.ref)}</p>`,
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
    [
      "/settle",
      "/refund",
      "/pay",
      "/finish",
      "erase",
      "role",
      "disable",
      "announce",
      "remove",
      "unblock",
    ].includes(a) &&
    !confirm(tr("請確認執行此操作"))
  )
    return;
  if (a === "help") {
    $("#answer").textContent = /改期|reschedul|change.*date|日程|変更/i.test(
      d.question,
    )
      ? "從球局與訊息提出日期，對方同意後才生效。"
      : /費|fee|price|cost|料金/i.test(d.question)
        ? "請在接受前核對報價和場費上限。"
        : /隱私|privacy|private|プライバシー|個人情報/i.test(d.question)
          ? "私人相簿可逐一撤銷授權。"
          : "請建立工單，由客服追蹤。";
    translateTree($("#answer"));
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
        await reg.showNotification(tr("同組 · 沙盒測試"), {
          body: tr("你的球局有新消息"),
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
        translateTree(f);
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
// Keep the rendered order snapshot intact until the user accepts an update.
// A response started before navigation or a submission must never replace it.
let polling = false;
function updatePrompt(offline) {
  updates.children[0].hidden = offline;
  updates.children[1].hidden = !offline;
  updates.hidden = false;
}
async function pollOrders() {
  if (
    polling ||
    active ||
    document.hidden ||
    !["rounds", "orders", "overview"].includes(tab)
  )
    return;
  const current = revision;
  polling = true;
  try {
    const [state, portal] = await Promise.all([
      api("state"),
      tab === "rounds" ? api("v3/portal") : null,
    ]);
    if (current !== revision || active) return;
    if (state.name !== me || state.role !== s.role) return location.reload();
    if (JSON.stringify(state.orders) !== JSON.stringify(s.orders))
      updatePrompt(false);
    else updates.hidden = true;
    if (portal) {
      document.querySelectorAll(".messages").forEach((x) => {
        x.innerHTML = messages(+x.dataset.id, state, portal);
        translateTree(x);
      });
    }
  } catch {
    // Leave a manual retry available during a network interruption.
    if (current === revision && !active) updatePrompt(true);
  } finally {
    polling = false;
  }
}
function hasDraft() {
  return Array.from(document.querySelectorAll("#content form")).some((form) =>
    Array.from(form.elements).some((el) => {
      if (el instanceof HTMLSelectElement)
        return (
          el.selectedIndex !==
          Math.max(
            0,
            Array.from(el.options).findIndex((o) => o.defaultSelected),
          )
        );
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
        return el.type === "checkbox"
          ? el.checked !== el.defaultChecked
          : el.value !== el.defaultValue;
      return false;
    }),
  );
}
updates.querySelector("button").onclick = async () => {
  if (
    active ||
    (hasDraft() && !confirm(tr("更新將捨棄未送出的內容，繼續嗎？")))
  )
    return;
  active = true;
  try {
    await refresh();
  } catch (e) {
    notice(e.message);
  } finally {
    active = false;
  }
};
document.addEventListener("visibilitychange", pollOrders);
setInterval(pollOrders, 5000);
