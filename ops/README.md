# 本機營運手冊

## 啟動與環境

在專案根目錄執行以下指令。若要模擬多個環境，分別設定 PORT 和 COMPOSE_PROJECT_NAME。每一套專案會有獨立的 PostgreSQL 和 snapshots 卷。監控介面預設佔用 3300，僅為其中一組開啟。

```sh
docker compose build
docker compose --profile monitor up -d --wait
docker compose ps
docker compose logs --tail 30 worker
```

- Caddy 在本機 8080 接受請求，處理 3MB 上限、安全標頭和 WebSocket，導向 Next.js 或 FastAPI。開發網站使用 HTTP。API、Redis 和 PostgreSQL 都留在容器網路。
- 在 http://127.0.0.1:3300 用 admin 與 DASH_PASSWORD 登入 Grafana。未設定密碼時，本機示範值為 LocalDemoOnly。開啟 Explore，選 Club，查詢 `club_up` 與 `sum by (status) (club_orders)`。金額與排行請看網站的營運中心。
- API 啟動會讀取 api/club.sql，執行可重跑的結構升級並留下版本記錄。現版為 SQL 遷移，尚無 Alembic 降版。升級前先備份。
- 背景程序每秒檢查保留到期與通知，從 PostgreSQL 讀取待傳送資料，經 Redis Pub/Sub 通知在線使用者重讀狀態。通道未連線時，瀏覽器每 15 秒輪詢補足。實際訊息與通知記錄保留在 PostgreSQL。通知已投遞僅代表交給站內流程。
- 預設私有圖片存於 PostgreSQL，讀取時重新檢查公開設定。上傳會限制格式、大小、像素數並移除中繼資料。已有 S3 API 用戶端分支，需另設名稱為 storage 的相容端點、憑證、網路與獨立物件備份，未在本環境啟用。勿直接切換現有媒體資料來源。

## 備份及還原演練

backups 在啟動及以後每 24 小時執行一次 pg_dump。依星期數輪替七個檔案。同一主機卷無法抵抗整台主機損毀。正式環境還需要加密、異地備份與保留政策。以下演練不覆蓋原庫。

```sh
docker compose exec -T backups ls -lh /snapshots
sh tests/restore.sh
sh tests/clock.sh
```

restore.sh 會在沒有其他寫入時從當前資料庫取樣，還原到新資料庫並核對六張表的筆數，成功才移除本次建立的演練庫。clock.sh 以隔離資料庫模擬跨日的保留時限。若需核對實際備份檔，可將下列檔名換成有效星期數，於新庫查驗。

```sh
docker compose exec -T db createdb -U postgres audit_restore
docker compose exec -T backups pg_restore -e --no-owner -d audit_restore /snapshots/club-1.dump
docker compose exec -T db psql -U postgres -d audit_restore -c 'select count(*) from orders'
```

## 正式服務之前

這是可本機互動的示範。模擬帳號有共用密碼，驗證碼會顯示在瀏覽器，第三方登入是固定沙盒身分。請勿收集真實證件或投入真實客戶資料。公開部署前須移除所有沙盒登入與種子帳密、驗證寄件人與第三方憑證、實施真正的管理員 MFA、TLS、Secure Cookie、密鑰輪替與端到端稽核。須另行確認肖像撤回與刪除作業、資料保存、成年與經驗查驗、球場商業規範及稅務。金流未納入本次版本。
