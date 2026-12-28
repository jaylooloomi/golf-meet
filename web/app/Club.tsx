"use client";
import { useLanguage } from "./locale";
import { status } from "./status";
import { useState } from "react";
export function Dashboard({ s, run }: any) {
  const { tr, lang, sample } = useLanguage();

  const [filter, F] = useState("");
  const orders = s.orders.filter((o: any) =>
    [
      o.area,
      o.course,
      tr(o.area),
      sample(o.course),
      o.player,
      o.owner,
      o.broker,
    ]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const settled = orders.filter((o: any) => o.status === "settled");
  const cash = (a: any[]) => a.reduce((v, o) => v + o.paid, 0);
  const ranking = (key: string, data = settled) => {
    const keys = Array.from(
      new Set<string>(data.map((o: any) => o[key]).filter(Boolean)),
    );
    return keys
      .map((k) => {
        const rows = data.filter((o: any) => o[key] === k);
        return { k, count: rows.length, sum: cash(rows) };
      })
      .sort((a, b) => b.sum - a.sum || b.count - a.count);
  };
  const buyers = ranking("owner");
  const trend = [6, 5, 4, 3, 2, 1, 0].map((d) => {
    const day = new Date(Date.now() - 86400000 * d).toISOString().slice(0, 10);
    return {
      day,
      value: cash(settled.filter((o: any) => o.created.startsWith(day))),
    };
  });
  function csv() {
    const safe = (v: any) =>
      '"' +
      String(v ?? "")
        .replace(/^[\s=+@-]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const url = URL.createObjectURL(
      new Blob(
        [
          "\uFEFF" +
            tr("訂單,球場,日期,球友,主揪,狀態,實收總額,仲介") +
            "\r\n" +
            orders
              .map((o: any) =>
                [
                  o.id,
                  sample(o.course),
                  o.day,
                  o.player,
                  o.owner,
                  tr(status[o.status]),
                  o.paid,
                  o.broker,
                ]
                  .map(safe)
                  .join(","),
              )
              .join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "club.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <input
        placeholder={tr("搜尋球場、地區、客戶或仲介")}
        value={filter}
        onChange={(e) => F(e.target.value)}
      />
      <div className="vip">
        <small>{tr("CLUB REPORT　·　已結算")}</small>
        <h2>NT$ {cash(settled).toLocaleString()}</h2>
        {tr("平台收入 NT$")}{" "}
        {cash(settled) - settled.reduce((v: number, o: any) => v + o.fee, 0)}　
        {tr("回購率")}{" "}
        {Math.round(
          (buyers.filter((x) => x.count > 1).length * 100) /
            (buyers.length || 1),
        )}
        %
      </div>
      {tr("近七日訂單結算額（依建單日 UTC）")}
      <div className="chart">
        {trend.map((x) => (
          <div key={x.day}>
            <small>{x.value}</small>
            <div
              style={{
                background: "#dc7b39",
                height:
                  3 +
                  (x.value * 80) / Math.max(1, ...trend.map((d) => d.value)),
              }}
            />
            <small>{x.day.slice(5)}</small>
          </div>
        ))}
      </div>
      <button className="solid" onClick={csv}>
        {tr("匯出 Excel 用 CSV")}
      </button>
      {Object.entries({
        player: "球友業績",
        owner: "客戶消費",
        broker: "仲介成交",
        course: "熱門球場",
        area: "熱門地區",
      }).map(([key, title]) => (
        <details key={key}>
          <summary>{tr(title)}</summary>
          {ranking(key).map((x) => (
            <div key={x.k}>
              {key === "area" ? tr(x.k) : key === "course" ? sample(x.k) : x.k}{" "}
              · {x.count} {tr("場 · NT$")} {x.sum}
            </div>
          ))}
        </details>
      ))}
      <details>
        <summary>{tr("球友接單率（已回覆）")}</summary>
        {ranking("player", orders).map((x) => {
          const replied = orders.filter(
            (o: any) =>
              o.player === x.k && !["invited", "cancelled"].includes(o.status),
          );
          return (
            <div key={x.k}>
              {x.k} ·{" "}
              {replied.length
                ? Math.round(
                    (100 *
                      replied.filter((o: any) => o.status !== "declined")
                        .length) /
                      replied.length,
                  ) + "%"
                : tr("尚未回覆")}
            </div>
          );
        })}
      </details>
      {s.reports.map((r: any) => (
        <section key={r.id}>
          {tr("檢舉")} {r.target} · {r.reason}
          <button onClick={() => run("resolve", { id: r.id }, "營運中心")}>
            {tr("標記已處理")}
          </button>
        </section>
      ))}
    </>
  );
}
export function Member({ s, form, run, code }: any) {
  const { tr, lang, sample } = useLanguage();

  const me = s.players.find((p: any) => p.name === s.name);
  return (
    <>
      <div className="vip">
        PAIRING CLUB　 /　 {tr(s.account.tier)}
        <h2>{s.name}</h2>
        {s.account.verified ? tr("已模擬驗證") : tr("尚未驗證")} ·{" "}
        {s.account.mfa ? tr("兩步驟登入") : tr("密碼登入")}
      </div>
      <details>
        <summary>{tr("會員等級 · 免費模擬")}</summary>
        {["Member", "Gold", "Black"].map((x, i) => (
          <button key={x} onClick={() => run("tier", { tier: x }, "會員中心")}>
            {tr(x)} ·{" "}
            {[tr("一般預約"), tr("進階篩選"), tr("進階篩選與私人球局需求")][i]}
          </button>
        ))}
      </details>
      <details>
        <summary>{tr("驗證中心 · 沙盒收件匣")}</summary>
        <p>{tr("模擬手機與信箱驗證。測試碼僅供本機體驗，沒有對外發送。")}</p>
        <button onClick={() => run("code", {}, "會員中心")}>
          {tr("取得測試碼")}
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(
              "verify",
              { code: f.get("code"), mfa: f.has("mfa") },
              "會員中心",
            );
          }}
        >
          {code}
          <input name="code" required placeholder={tr("六位驗證碼")} />
          <label>
            <input type="checkbox" name="mfa" defaultChecked={s.account.mfa} />{" "}
            {tr("啟用登入二次驗證模擬")}
          </label>
          <button>{tr("確認設定")}</button>
        </form>
      </details>
      {s.role === "player" && me && (
        <>
          <details>
            <summary>{tr("球友檔案與隱私")}</summary>
            <form onSubmit={form("profile", "會員中心")}>
              {tr("常打球場")}
              <input name="course" defaultValue={me.course} required />
              {tr("語言")}
              <input name="language" defaultValue={me.language} required />
              {tr("簡介")}
              <textarea name="bio" required defaultValue={me.bio} />
              <label>
                <input
                  type="checkbox"
                  name="visible"
                  defaultChecked={me.visible}
                />
                {tr("公開檔案、照片與動態")}
              </label>
              <button>{tr("儲存檔案")}</button>
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const file = new FormData(e.currentTarget).get("photo") as File;
                if (file.size >= 2000000)
                  return alert(tr("請選擇小於 2MB 的照片"));
                const r = new FileReader();
                r.onload = () =>
                  run(
                    "media/upload",
                    { image: String(r.result).split(",")[1], consent: true },
                    "會員中心",
                  );
                r.readAsDataURL(file);
              }}
            >
              <input
                type="file"
                name="photo"
                accept="image/png,image/jpeg,image/webp"
                required
              />
              <label>
                <input type="checkbox" required />{" "}
                {tr("本人授權此照片用於個人頁及動態")}
              </label>
              <button>{tr("更新照片")}</button>
            </form>
          </details>
          <form onSubmit={form("post", "球場動態")}>
            <textarea
              required
              name="body"
              placeholder={tr("分享今天的球場故事")}
              maxLength={160}
            />
            <button>{tr("發布動態")}</button>
          </form>
        </>
      )}
      <details open>
        <summary>{tr("站內通知 · 同步模擬 LINE／Email")}</summary>
        {s.inbox.map((m: any) => (
          <p key={m.id}>
            {tr(m.body)} · {m.sent ? tr("已投遞") : tr("傳送中")}
          </p>
        ))}
      </details>
    </>
  );
}
export function Round({ o, s, form }: any) {
  const { tr, lang, sample } = useLanguage();

  const [hint, H] = useState("");
  if (s.role === "admin") return null;
  if (["new", "expired", "declined"].includes(o.status) && o.owner === s.name)
    return (
      <details>
        <summary>{tr("調整日期")}</summary>
        <form onSubmit={form("reschedule", "我的預約", { id: o.id })}>
          <input type="date" required name="day" />
          <button>{tr("申請新日期")}</button>
        </form>
      </details>
    );
  if (o.status !== "paid") return null;
  const invite = [
    sample(o.course),
    o.day,
    o.tee,
    o.holes + " " + tr("洞"),
    tr("開球前 20 分鐘，會館大廳見。"),
  ].join(" · ");
  return (
    <details>
      <summary>{tr("球局邀請卡與對話")}</summary>
      <div className="vip">
        {invite}
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(invite);
              H("已複製");
            } catch {
              H("請直接選取文字分享");
            }
          }}
        >
          {tr("複製邀請卡")}
        </button>
        {tr(hint)}
      </div>
      {s.chats
        .filter((x: any) => x.booking === o.id)
        .reverse()
        .map((x: any) => (
          <p key={x.id}>
            {x.mine ? tr("我") : tr("同組球友")} · {sample(x.body)}
          </p>
        ))}
      <form
        onSubmit={(e) => {
          form("chat", "我的預約", { id: o.id })(e);
          e.currentTarget.reset();
        }}
      >
        <input name="body" required placeholder={tr("確認集合時間或穿著")} />
        <button>{tr("傳送訊息")}</button>
      </form>
    </details>
  );
}
export function Alternatives({ s, o, form, run }: any) {
  const { tr, lang, sample } = useLanguage();

  const names = s.options.filter((x: any) => x.booking === o.id);
  if (s.role === "admin" && ["invited", "quoted"].includes(o.status))
    return (
      <details>
        <summary>
          {tr("加邀候選 ·")} {names.length}/2
        </summary>
        {names.map((x: any) => (
          <p key={x.candidate}>
            {x.candidate} ·{" "}
            {tr(
              x.reply === "yes"
                ? "已接受"
                : x.reply === "no"
                  ? "婉拒"
                  : "等待球友回覆",
            )}
          </p>
        ))}
        {names.length < 2 && (
          <form onSubmit={form("alternative", "我的預約", { id: o.id })}>
            <select name="player" required>
              {s.players
                .filter(
                  (p: any) =>
                    p.visible &&
                    p.approved &&
                    p.area === o.area &&
                    p.name !== o.player &&
                    !names.some((x: any) => x.candidate === p.name),
                )
                .map((p: any) => (
                  <option key={p.name}>{p.name}</option>
                ))}
            </select>
            {tr("陪打實收")}
            <input type="number" name="fee" required defaultValue={o.fee} />
            <button>{tr("加邀球友")}</button>
          </form>
        )}
      </details>
    );
  if (o.owner !== s.name) return null;
  return names.map((x: any) => (
    <div key={x.candidate}>
      {tr("另一位球友 ·")} {x.candidate} {tr("· 含服務費 NT$")}{" "}
      {x.fee + Math.round((x.fee * x.rate) / 100)}
      {tr("，場費上限")} {x.extra}
      <button onClick={() => run("choose", { id: o.id, player: x.candidate })}>
        {tr("選擇")} {x.candidate}
      </button>
    </div>
  ));
}
export function Suggestions({ s, o }: any) {
  const { tr, lang, sample } = useLanguage();

  const matches = s.players
    .filter(
      (p: any) =>
        p.area === o.area &&
        p.visible &&
        p.approved &&
        p.name !== o.owner &&
        ![...s.off, ...s.busy].some(
          (x) => x.player === p.name && x.day === o.day,
        ),
    )
    .map((p: any) => {
      const tags = [
        o.preference.includes(p.name) && "指定球友",
        o.preference.includes(p.bio.split("｜")[0]) && "節奏相符",
        o.course.includes(p.course) && "熟悉球場",
      ].filter(Boolean);
      return {
        p,
        tags,
        score: tags.length + (tags.includes("指定球友") ? 5 : 0),
      };
    })
    .sort((a: any, b: any) => b.score - a.score);
  return (
    <small>
      {matches.length
        ? tr("推薦") +
          " " +
          matches
            .slice(0, 3)
            .map(
              ({ p, tags }: any) =>
                p.name +
                "（" +
                (tags.map(tr).join(lang === "en" ? ", " : "、") ||
                  tr("同區有空")) +
                "）",
            )
            .join(lang === "en" ? ", " : "、")
        : tr("目前無人可約，請協調改期")}
    </small>
  );
}
