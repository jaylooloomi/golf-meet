CREATE TABLE IF NOT EXISTS migrations(version integer primary key, applied timestamptz default now());
ALTER TABLE members ADD COLUMN IF NOT EXISTS tier text default 'Member', ADD COLUMN IF NOT EXISTS verified boolean default false, ADD COLUMN IF NOT EXISTS mfa boolean default false;
ALTER TABLE players ADD COLUMN IF NOT EXISTS visible boolean default true, ADD COLUMN IF NOT EXISTS photo text, ADD COLUMN IF NOT EXISTS language text default '中文', ADD COLUMN IF NOT EXISTS course text default '北部球場';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS rate int default 20, ADD COLUMN IF NOT EXISTS broker text, ADD COLUMN IF NOT EXISTS created timestamptz default now();
CREATE TABLE IF NOT EXISTS favs(actor text,player text,primary key(actor,player));
CREATE TABLE IF NOT EXISTS posts(id serial primary key,author text,body text,photo text,created timestamptz default now());
CREATE TABLE IF NOT EXISTS chats(id serial primary key,booking int,author text,body text,created timestamptz default now());
CREATE TABLE IF NOT EXISTS inbox(id serial primary key,recipient text,body text,created timestamptz default now(),sent boolean default false);
CREATE TABLE IF NOT EXISTS reports(id serial primary key,actor text,target text,reason text,closed boolean default false);
CREATE INDEX IF NOT EXISTS inbox_user ON inbox(recipient,id);
CREATE INDEX IF NOT EXISTS chats_booking ON chats(booking);
CREATE OR REPLACE FUNCTION notify_club() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
 INSERT INTO inbox(recipient,body) SELECT DISTINCT n,'#'||NEW.id||' · '||NEW.course||' · '||NEW.status FROM unnest(array[NEW.owner,NEW.player,'desk']) n WHERE n is not null;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER club_order AFTER INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION notify_club();
INSERT INTO migrations(version) VALUES(2) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS media(key text primary key, data bytea);
CREATE TABLE IF NOT EXISTS options(booking int references orders, candidate text, fee int, extra int, rate int, reply text default 'pending', primary key(booking,candidate));
CREATE TABLE IF NOT EXISTS consent(member text primary key, adult boolean, experience boolean, licensed boolean);
