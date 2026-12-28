"use client";
import { Alternatives, Suggestions, Member, Dashboard, Round } from "./Club";
import Sound from "./Sound";
import { useState, useEffect, useRef } from "react";
import {
  Flag,
  MapPin,
  CalendarDays,
  ArrowRight,
  Heart,
  UserRound,
  X,
  Menu,
  ChevronDown,
  SlidersHorizontal,
  Check,
  ArrowUpRight,
} from "lucide-react";
const areas = ["新北", "桃園", "台北"],
  styles = ["全部", "新手友善", "穩定快打", "輕鬆聊天", "我的收藏"];
const status: any = {
  new: "待配對",
  invited: "等待球友回覆",
  declined: "重新配對",
  quoted: "待確認報價",
  hold: "待付款",
  paid: "已預約",
  issue: "爭議處理中",
  done: "完賽待結算",
  settled: "已結算",
  expired: "保留到期",
  cancelled: "已取消",
  refunded: "已退款",
};
const price = (x: number) => "NT$ " + x.toLocaleString("en-US");
export default function Home() {
  const [s, S] = useState<any>({ players: [], orders: [], off: [] }),
    [panel, P] = useState(""),
    [err, E] = useState(""),
    [area, A] = useState("新北"),
    [day, D] = useState(""),
    [holes, H] = useState("18"),
    [style, F] = useState("全部"),
    [who, W] = useState<any>(null),
    [fav, V] = useState<string[]>([]),
    [region, R] = useState(""),
    [busy, B] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    next = useRef(""),
    lock = useRef(false);
  const [code, C] = useState(""),
    [q, Q] = useState(""),
    [years, Y] = useState(0);
  const [scene, Scene] = useState(0);
  const touch = useRef(0);
  const [site, setSite] = useState<any>({});
  const admin = s.role === "admin";
  const load = async () => {
    let r = await fetch("/api/state", { cache: "no-store" });
    if (!r.ok) throw Error("連線失敗");
    const data = await r.json();
    S(data);
    if (data.name) V(data.favorites);
  };
  useEffect(() => {
    load().catch(() => E("連線失敗，請重新整理"));
    let t = setInterval(() => load().catch(() => {}), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!s.name) V(JSON.parse(localStorage.getItem("fav:" + s.name) || "[]"));
  }, [s.name]);
  useEffect(() => {
    fetch("/api/v3/portal")
      .then((x) => x.json())
      .then((x) => {
        setSite(x.settings);
        Scene(Number(x.settings.scene || 0));
      })
      .catch(() => {});
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    document.body.classList.toggle("night", localStorage.dark === "true");
  }, []);
  useEffect(() => {
    if (!s.name) return;
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/live",
    );
    ws.onmessage = (e) => {
      if (e.data === "refresh") load().catch(() => {});
    };
    return () => ws.close();
  }, [s.name]);
  function open(p: string) {
    E("");
    C("");
    P(p);
    if (p) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else dialog.current?.close();
  }
  function auth(p: string) {
    next.current = p;
    open(s.name ? p : "登入");
  }
  async function run(a: string, d: any = {}, to = "我的預約") {
    if (lock.current) return;
    lock.current = true;
    B(true);
    E("");
    try {
      const r = await fetch("/api/" + a, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Club": "1" },
        body: JSON.stringify(d),
      });
      if (!r.ok) throw Error((await r.json()).detail || "操作失敗");
      const json = await r.json();
      if (json.code) {
        C(json.code);
        return;
      }
      await load();
      if (!["favorite", "chat"].includes(a)) open(to);
    } catch (e: any) {
      E(e.message);
    } finally {
      lock.current = false;
      B(false);
    }
  }
  const form =
    (a: string, to: string, extra = {}) =>
    (e: any) => {
      e.preventDefault();
      run(
        a,
        { ...Object.fromEntries(new FormData(e.currentTarget)), ...extra },
        to,
      );
    };
  const opts = (xs: string[]) => xs.map((x) => <option key={x}>{x}</option>);
  const loc = (
    <select
      aria-label="地區"
      name="area"
      value={area}
      onChange={(e) => A(e.target.value)}
    >
      {opts(areas)}
    </select>
  );
  const date = (
    <input
      aria-label="日期"
      name="day"
      type="date"
      required
      min={new Date(Date.now() + 32 * 3600000).toISOString().slice(0, 10)}
      value={day}
      onChange={(e) => D(e.target.value)}
    />
  );
  const count = (
    <select
      aria-label="洞數"
      name="holes"
      value={holes}
      onChange={(e) => H(e.target.value)}
    >
      <option value="18">18 洞</option>
      <option value="9">9 洞</option>
    </select>
  );
  function book(p: any = null) {
    W(p);
    if (p) A(p.area);
    auth("預約需求");
  }
  const links = (
    <>
      <a href="#players" onClick={() => open("")}>
        探索球友
      </a>
      <button onClick={() => open("球場動態")}>球場動態</button>
      <a href="/club">我的會所</a>
      <button onClick={() => open("媒合方式")}>媒合方式</button>
      <button onClick={() => open("費用說明")}>費用說明</button>
      <button onClick={() => auth("成為陪打球友")}>成為陪打球友</button>
    </>
  );
  const players = s.players.filter(
    (p: any) =>
      p.approved &&
      p.visible &&
      p.years >= years &&
      [p.name, p.language, p.course, p.bio]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (!day || !s.off.some((x: any) => x.player === p.name && x.day === day)) &&
      (!region || region === p.area) &&
      (style === "全部" ||
        (style === "我的收藏" ? fav.includes(p.name) : p.bio.includes(style))),
  );
  const portrait = (p: any) => (
    <img
      loading="lazy"
      src={
        p.photo
          ? "/api/media/" + p.photo
          : p.pic < 0
            ? "/hero.webp"
            : "/p" + p.pic + ".webp"
      }
      alt={p.name}
    />
  );
  return (
    <>
      <header>
        <div className="wrap row">
          <a className="logo" href="#">
            <svg
              width="44"
              height="46"
              viewBox="0 0 44 46"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <ellipse cx="20" cy="33" rx="18" ry="7" />
              <path d="M19 33V3l19 7-19 7" fill="currentColor" />
              <circle cx="32" cy="27" r="4" fill="#f57738" stroke="none" />
            </svg>
            同組{" "}
            <small>
              PAIRING
              <br />
              CLUB
            </small>
          </a>
          <nav>{links}</nav>
          <Sound />
          <button className="login" onClick={() => auth("我的預約")}>
            <UserRound size={17} />
            {s.name ? s.name + " · 我的預約" : "登入 / 註冊"}
          </button>
          <button
            className="menu"
            aria-label="選單"
            onClick={() => open("選單")}
          >
            <Menu />
          </button>
        </div>
      </header>
      <main>
        {site.notice && (
          <div className="wrap" role="status">
            {site.notice}
          </div>
        )}
        <section className={"hero time" + scene}>
          <div className="wrap">
            <div className="eyebrow">GOLF PAIRING CLUB</div>
            <div className="scene">
              {["晨光", "午後", "黃昏"].map((x, i) => (
                <button
                  key={i}
                  aria-pressed={scene === i}
                  onClick={() => Scene(i)}
                >
                  {x}
                </button>
              ))}
            </div>
            <h1>
              {site.title || "找個合拍的人，"}
              <br />
              一起下場<span>。</span>
            </h1>
            <p>精選有經驗的高爾夫球友，專人為你安排每一場。</p>
            <a className="explore" href="#players">
              探索球友 <ArrowRight size={19} />
            </a>
          </div>
        </section>
        <div className="wrap">
          <div className="search">
            {[
              [<MapPin />, "打球地區", loc],
              [<CalendarDays />, "預計日期", date],
              [<Flag />, "球局類型", count],
            ].map(([icon, l, v]: any, i) => (
              <label key={l}>
                {icon}
                <div>
                  {l}
                  {v}
                </div>
                {i !== 1 && <ChevronDown size={17} />}
              </label>
            ))}
            <button className="solid" onClick={() => book()}>
              請專人配對 <ArrowRight size={19} />
            </button>
          </div>
          <section id="players">
            <div className="eyebrow">MEET YOUR PARTNER</div>
            <div className="row">
              <h2>精選陪打球友</h2>
              <label className="filter">
                <SlidersHorizontal size={17} />
                <select
                  aria-label="篩選地區"
                  value={region}
                  onChange={(e) => R(e.target.value)}
                >
                  <option value="">所有地區</option>
                  {opts(areas)}
                </select>
              </label>
            </div>
            <div className="tabs">
              {styles.map((x) => (
                <button
                  key={x}
                  className={style === x ? "active" : ""}
                  onClick={() => F(x)}
                >
                  {x}
                </button>
              ))}
            </div>
            <div className="tools">
              <input
                aria-label="搜尋球友"
                placeholder="搜尋球友、語言或球場"
                value={q}
                onChange={(e) => Q(e.target.value)}
              />
              {s.account && s.account.tier !== "Member" && (
                <select
                  aria-label="最低球齡"
                  value={years}
                  onChange={(e) => Y(+e.target.value)}
                >
                  <option value={0}>不限球齡</option>
                  <option value={5}>5 年以上</option>
                  <option value={10}>10 年以上</option>
                </select>
              )}
              <button
                onClick={() => {
                  localStorage.dark = String(
                    document.body.classList.toggle("night"),
                  );
                }}
              >
                深淺色
              </button>
            </div>
            <div className="grid">
              {players.map((p: any) => (
                <article key={p.name}>
                  <button
                    className="card"
                    onClick={() => {
                      if (s.name && p.name !== s.name)
                        fetch("/api/v3/visit", {
                          method: "POST",
                          headers: {
                            "X-Club": "1",
                            "Content-Type": "application/json",
                          },
                          body: JSON.stringify({ target: p.name }),
                        }).catch(() => {});
                      W(p);
                      open("球友介紹");
                    }}
                  >
                    {portrait(p)}
                    <strong>
                      {p.name} <ArrowUpRight size={21} />
                    </strong>
                    {p.area} · 球齡 {p.years} 年 ·{" "}
                    {p.bio.split("｜")[0].slice(0, 8)}
                  </button>
                  <button
                    className="heart"
                    aria-label={"收藏 " + p.name}
                    onClick={() => {
                      const f = fav.includes(p.name)
                        ? fav.filter((x) => x !== p.name)
                        : [...fav, p.name];
                      V(f);
                      if (s.name)
                        run("favorite", {
                          player: p.name,
                          on: f.includes(p.name),
                        });
                      localStorage.setItem("fav:" + s.name, JSON.stringify(f));
                    }}
                  >
                    <Heart
                      size={19}
                      fill={fav.includes(p.name) ? "#f57738" : "none"}
                    />
                  </button>
                </article>
              ))}
            </div>
            {!players.length && (
              <p>目前沒有符合的球友，請調整篩選或請專人配對。</p>
            )}
          </section>
          <footer>
            <div className="tools">
              <a href="/club">我的會所</a>
              <a href="/studio#schedule">陪打工作台</a>
              <a href="/admin">仲介後台</a>
              <a href="/legal">服務條款與隱私</a>
              <a href="/club-en">English</a>
              <a href="/club-ja">日本語</a>
            </div>
            同組 PAIRING CLUB　
            ·　沙盒體驗版，人物與金流均為模擬。僅限成年球友於公開球場打球。
            {!panel && err}
          </footer>
        </div>
      </main>
      <dialog ref={dialog} onCancel={() => P("")}>
        <div className="row">
          <h2>{panel}</h2>
          <button aria-label="關閉" onClick={() => open("")}>
            <X />
          </button>
        </div>
        {panel === "會員中心" && s.account && (
          <Member {...{ s, run, form, code }} />
        )}
        {panel === "營運中心" && admin && <Dashboard {...{ s, run }} />}
        {panel === "球場動態" &&
          s.posts?.map((x: any) => (
            <section key={x.id}>
              {portrait({ ...x, name: x.author })}
              <b>{x.author}</b> · {new Date(x.created).toLocaleDateString()}
              <p>{x.body}</p>
              {(admin || x.author === s.name) && (
                <button
                  onClick={() => run("deletepost", { id: x.id }, "球場動態")}
                >
                  移除動態
                </button>
              )}
            </section>
          ))}
        {panel === "選單" && <div className="stack">{links}</div>}
        {panel === "媒合方式" && (
          <p>
            ① 選擇球場與時間，送出需求。
            <br />② 專人確認意願，提供球友與費用。
            <br />③ 接受報價後有 15 分鐘完成模擬付款。
            <br />④ 在球場會館大廳集合，打完球雙方確認完賽。
            <br />
            限成年人，需自行訂場。禁止騷擾及私下加價。
          </p>
        )}
        {panel === "費用說明" && (
          <p>
            以陪打費 NT$3,000 為例，平台費 20% 為 NT$600，共
            NT$3,600。主揪另付雙方的球場費，陪打者場費上限會在付款前列明，交通由陪打者自理。未付款可直接取消，付款後請由訂單提出申訴或雨天退款申請，交由專人處理。
          </p>
        )}
        {panel === "球友介紹" && who && (
          <>
            <div
              onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
              onTouchEnd={(e) => {
                const delta = touch.current - e.changedTouches[0].clientX;
                if (Math.abs(delta) > 45 && players.length)
                  W(
                    players[
                      (players.findIndex((p: any) => p.name === who.name) +
                        (delta > 0 ? 1 : -1) +
                        players.length) %
                        players.length
                    ],
                  );
              }}
            >
              {portrait(who)}
            </div>
            <h2>{who.name}</h2>
            {who.course} · {who.language}
            <br />
            {who.area} · 球齡 {who.years} 年 · 示意資料<p>{who.bio}</p>
            {s.name && (
              <details>
                <summary>檢舉檔案</summary>
                <form
                  onSubmit={form("report", "我的預約", { target: who.name })}
                >
                  <input name="reason" required placeholder="檢舉原因" />
                  <button>提交檢舉</button>
                </form>
              </details>
            )}
            <p>
              不開放日期：
              {s.off
                .filter((x: any) => x.player === who.name)
                .map((x: any) => x.day)
                .join("、") || "請洽專人確認"}
            </p>
            <button className="solid" onClick={() => book(who)}>
              邀請 {who.name}
            </button>
            {s.name && who.name !== s.name && (
              <button
                onClick={() => run("block", { target: who.name }, "球友介紹")}
              >
                {s.blocked.includes(who.name) ? "解除封鎖" : "封鎖配對"}
              </button>
            )}
            {s.reviews
              ?.filter((r: any) => r.player === who.name)
              .map((r: any) => (
                <p key={r.booking}>
                  {"★".repeat(r.stars)} · {r.body}
                </p>
              ))}
          </>
        )}
        {["登入", "註冊"].includes(panel) && (
          <form
            onSubmit={form(
              panel === "登入" ? "login" : "register",
              next.current || "我的預約",
            )}
          >
            <input name="name" placeholder="帳號" required />
            <input
              name="password"
              type="password"
              minLength={8}
              placeholder="密碼至少 8 字"
              required
            />
            {code && (
              <>
                沙盒登入碼 {code}
                <input name="code" required placeholder="驗證碼" />
              </>
            )}
            {panel === "註冊" && (
              <label>
                <input type="checkbox" required />{" "}
                我已成年，同意僅於公開球場打球
              </label>
            )}
            {panel === "註冊" && (
              <input name="referral" placeholder="邀請碼（選填）" />
            )}
            <button className="solid">{panel}</button>
            {panel === "登入" && (
              <div className="tools">
                {["LINE", "Google"].map((provider) => (
                  <button
                    key={provider}
                    type="button"
                    onClick={() =>
                      run("social", { provider }, next.current || "我的預約")
                    }
                  >
                    {provider} 模擬登入
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => open(panel === "登入" ? "註冊" : "登入")}
            >
              {panel === "登入" ? "建立新帳號" : "已有帳號"}
            </button>
            <small>
              <a href="/club#reset">忘記密碼</a>沙盒帳號
              guest（客戶）、desk（仲介）、Mia（球友）
              <br />
              共用示範密碼 ClubDemo88，請勿輸入真實個資。
            </small>
          </form>
        )}
        {panel === "預約需求" && (
          <form onSubmit={form("book", "我的預約")}>
            <b>{who ? "希望邀請 " + who.name : "由專人推薦"}</b>
            {loc}
            {date}
            {count}
            <input required name="course" placeholder="已預訂的球場" />
            <input required name="tee" type="time" defaultValue="08:00" />
            <input
              required
              name="preference"
              defaultValue={
                (who ? who.name + " · " : "") +
                (s.account?.tier === "Black" ? "私人球局 · " : "") +
                "新手友善 · 同行 2 人"
              }
              aria-label="偏好與人數"
            />
            <button className="solid">送出需求</button>
          </form>
        )}
        {panel === "成為陪打球友" &&
          (s.players.some((p: any) => p.name === s.name) ? (
            <p>已送出申請，可在我的預約查看狀態。</p>
          ) : (
            <form onSubmit={form("apply", "我的預約")}>
              {loc}
              <input
                name="years"
                type="number"
                min="1"
                max="60"
                required
                placeholder="球齡（年）"
              />
              <textarea
                name="bio"
                required
                placeholder="打球經驗與偏好，審核通過後公開"
              />
              <label>
                <input type="checkbox" name="consent" required />{" "}
                我已成年，確認高爾夫經歷屬實，同意公開以上資料
              </label>
              <button className="solid">送出申請</button>
            </form>
          ))}
        {panel === "我的預約" && (
          <>
            <div className="row">
              {s.name} ·{" "}
              {admin ? "仲介管理" : s.role === "player" ? "陪打球友" : "會員"}
              <button onClick={() => run("logout", {}, "")}>登出</button>
            </div>
            <div className="tools">
              <a href="/club">我的會所</a>
              <a href="/club#rounds">球局對話與改期</a>
              {["admin", "broker", "support"].includes(s.role) && (
                <a href="/admin">仲介後台</a>
              )}
              {s.role === "player" && <a href="/studio#schedule">排班工作台</a>}
              <button onClick={() => open("會員中心")}>會員中心</button>
              {admin && (
                <button onClick={() => open("營運中心")}>營運中心</button>
              )}
            </div>
            {s.options
              .filter(
                (x: any) => x.candidate === s.name && x.reply === "pending",
              )
              .map((x: any) => (
                <section key={x.booking}>
                  {x.day} · {x.tee} · {x.course} · {x.holes} 洞 · 實收 {x.fee}
                  <button
                    onClick={() =>
                      run("reply", { id: x.booking, reply: "yes" })
                    }
                  >
                    同意推薦
                  </button>
                  <button
                    onClick={() => run("reply", { id: x.booking, reply: "no" })}
                  >
                    拒絕推薦
                  </button>
                </section>
              ))}
            {s.players
              .filter((p: any) => !p.approved)
              .map((p: any) => (
                <section key={p.name}>
                  待審核 · {p.name} · {p.area} · {p.years}年 · {p.bio}
                  {admin && (
                    <button onClick={() => run("approve", { player: p.name })}>
                      核准申請
                    </button>
                  )}
                </section>
              ))}
            {s.role === "player" && (
              <form onSubmit={form("off", "我的預約")}>
                休假日{" "}
                {s.off
                  .filter((x: any) => x.player === s.name)
                  .map((x: any) => x.day)
                  .join("、")}
                {date}
                <button>設定／解除休假</button>
              </form>
            )}
            {(admin || s.role === "player") && (
              <p>
                已結算{admin ? "服務費" : "收益"}{" "}
                {price(
                  s.orders
                    .filter(
                      (o: any) =>
                        o.status === "settled" &&
                        (admin || o.player === s.name),
                    )
                    .reduce(
                      (v: number, o: any) =>
                        v + (admin ? o.paid - o.fee : o.fee),
                      0,
                    ),
                )}
              </p>
            )}
            {admin && (
              <p>
                待配對{" "}
                {
                  s.orders.filter((o: any) =>
                    ["new", "declined", "expired"].includes(o.status),
                  ).length
                }
                　已預約{" "}
                {s.orders.filter((o: any) => o.status === "paid").length}　爭議{" "}
                {s.orders.filter((o: any) => o.status === "issue").length}
              </p>
            )}
            {!s.orders.length && <p>還沒有預約。選好時間後就能安排球局。</p>}
            {s.orders.map((o: any) => {
              const { id, status: t, fee } = o,
                own = s.name === o.owner,
                pl = s.name === o.player;
              const btn = (act: string, label: string) => (
                <button onClick={() => run(act, { id })}>{label}</button>
              );
              return (
                <section key={id}>
                  <b>
                    #{id}　{status[t]}
                  </b>
                  <p>
                    {o.day}　{o.tee} · {o.holes} 洞<br />
                    {o.area} · {o.course} · {o.preference}
                    <br />
                    {o.player && "陪打球友 " + o.player}
                  </p>
                  <Alternatives {...{ s, o, form, run }} />
                  <Round {...{ s, o, form }} />
                  {fee > 0 && (
                    <p>
                      陪打 {price(fee)} ＋ 服務費{" "}
                      {price(Math.round((fee * o.rate) / 100))}
                      <br />
                      合計 {price(fee + Math.round((fee * o.rate) / 100))} ·
                      另付陪打場費上限 {price(o.extra)}，本人場費另計
                    </p>
                  )}
                  {admin && ["new", "declined", "expired"].includes(t) && (
                    <form onSubmit={form("invite", "我的預約", { id })}>
                      <Suggestions {...{ s, o }} />
                      <select name="player" required>
                        {opts(
                          s.players
                            .filter(
                              (p: any) =>
                                p.area === o.area &&
                                p.approved &&
                                p.visible &&
                                p.name !== o.owner &&
                                !s.off.some(
                                  (x: any) =>
                                    x.player === p.name && x.day === o.day,
                                ),
                            )
                            .map((p: any) => p.name),
                        )}
                      </select>
                      平台費率 (%)
                      <input
                        type="number"
                        name="rate"
                        defaultValue="20"
                        min="0"
                        max="50"
                      />
                      陪打實收
                      <input name="fee" type="number" defaultValue="3000" />
                      陪打場費上限
                      <input name="extra" type="number" defaultValue="4000" />
                      <button>發送邀請</button>
                    </form>
                  )}
                  {pl && t === "invited" && (
                    <>
                      {btn("quoted", "接受邀請")}
                      {btn("declined", "婉拒")}
                    </>
                  )}
                  {own && t === "quoted" && btn("hold", "接受報價")}
                  {own && t === "hold" && (
                    <>
                      保留至 {new Date(o.deadline).toLocaleTimeString()}
                      {btn("pay", "模擬付款")}
                    </>
                  )}
                  {(own || admin) &&
                    [
                      "new",
                      "declined",
                      "expired",
                      "quoted",
                      "invited",
                      "hold",
                    ].includes(t) &&
                    btn("cancelled", "取消預約")}
                  {t === "paid" && (
                    <p>
                      開球前 20 分鐘於球場會館大廳集合。
                      {(own && !o.customer_done) || (pl && !o.player_done)
                        ? btn("finish", "確認完賽")
                        : "等待雙方確認"}
                    </p>
                  )}
                  {o.reason && <p>{o.reason}</p>}
                  {(((own || pl) && ["paid", "done"].includes(t)) ||
                    (admin && ["paid", "done", "issue"].includes(t))) && (
                    <form
                      onSubmit={form(admin ? "refund" : "issue", "我的預約", {
                        id,
                      })}
                    >
                      <input
                        name="reason"
                        required
                        placeholder="申訴或退款原因"
                      />
                      <button>{admin ? "全額退款" : "申訴／申請退款"}</button>
                    </form>
                  )}
                  {pl && (
                    <button onClick={() => run("protect", { id })}>
                      封鎖主揪後續邀請
                    </button>
                  )}
                  {own &&
                    t === "settled" &&
                    !s.reviews.some((r: any) => r.booking === id) && (
                      <form onSubmit={form("review", "我的預約", { id })}>
                        完賽評價
                        <select name="stars">
                          {opts(["5", "4", "3", "2", "1"])}
                        </select>
                        <input name="body" placeholder="公開短評" required />
                        <button>發表評價</button>
                      </form>
                    )}
                  {own && ["settled", "refunded"].includes(t) && (
                    <button
                      onClick={() => {
                        A(o.area);
                        H(String(o.holes));
                        D("");
                        book(s.players.find((p: any) => p.name === o.player));
                      }}
                    >
                      再次邀約
                    </button>
                  )}
                  {admin && t === "done" && (
                    <>完賽 24 小時後 {btn("settle", "結算")}</>
                  )}
                </section>
              );
            })}
            {admin && (
              <details>
                <summary>操作紀錄</summary>
                {s.events.map((e: any) => (
                  <p key={e.id}>
                    {e.actor} · {e.action} {e.ref} ·{" "}
                    {new Date(e.created).toLocaleString()}
                  </p>
                ))}
              </details>
            )}
          </>
        )}
        {err && <aside role="alert">{err}</aside>}
        {busy && <small>處理中…</small>}
      </dialog>
    </>
  );
}
