alter table members add column if not exists disabled boolean default false, add column if not exists totp text, add column if not exists email text, add column if not exists phone text, add column if not exists bio text default '', add column if not exists code text, add column if not exists referred text, add column if not exists erased boolean default false, add column if not exists joined timestamptz default now();
create unique index if not exists invitation on members(code);
alter table players add column if not exists price int default 3000, add column if not exists transport int default 0, add column if not exists travel text default '';
alter table orders add column if not exists assigned text, add column if not exists arrival text[] default '{}',add column if not exists departure text[] default '{}',add column if not exists proposal date,add column if not exists newtee text,add column if not exists proposer text;
alter table chats add column if not exists seen boolean default false;
create extension if not exists btree_gist;
create or replace function club_time(d date,t text,h integer) returns tsrange immutable language sql as $$
 select tsrange(d+cast(t as time),d+cast(t as time)+case when h=9 then interval '3 hours' else interval '6 hours' end,'[)')
$$;
do $$ begin
 if not exists(select from pg_constraint where conname='club_schedule') then
 alter table orders add constraint club_schedule exclude using gist (player with =, club_time(day,tee,holes) with &&) where(status in ('hold','paid','done','settled','issue'));
 end if;
end $$;
drop index if exists one_day;
create table if not exists shifts(player text,day date,starttime time,endtime time,primary key(player,day,starttime),check(endtime>starttime));
create table if not exists crm(member text primary key,tags text,note text,agent text,updated timestamptz default now());
create table if not exists cases(id serial primary key,actor text,kind text,body text,answer text,created timestamptz default now());
create table if not exists quotes(id serial primary key,booking int,player text,fee int,rate int,extra int,agent text,created timestamptz default now());
create table if not exists assets(id serial primary key,owner text,kind text,scope text,mime text,data bytea,caption text,status text default 'pending',created timestamptz default now(),expires timestamptz,booking int,seen boolean default false);
create table if not exists grants(asset int references assets on delete cascade,viewer text,primary key(asset,viewer));
create table if not exists visits(visitor text,player text,stamp timestamptz default now(),primary key(visitor,player));
create table if not exists reactions(actor text,post int references posts on delete cascade,primary key(actor,post));
create table if not exists replies(id serial primary key,actor text,post int references posts on delete cascade,body text,created timestamptz default now());
create table if not exists settings(key text primary key, value text);
create table if not exists games(id serial primary key,host text,course text,day date,kind text,capacity int,guests text[],participants text[],created timestamptz default now());
create table if not exists deliveries(id serial primary key,recipient text,channel text,body text,created timestamptz default now());
create table if not exists subscriptions(member text,endpoint text primary key,info jsonb);
create or replace function on_fav() returns trigger language plpgsql as $$ begin
 insert into inbox(recipient,body) values(new.player,'有球友收藏了你的檔案'); return new;end $$;
create or replace trigger fav_ping after insert on favs for each row execute function on_fav();
insert into migrations(version) values(3) on conflict do nothing;
alter table assets add column if not exists screening text default '需人工複核';
alter table quotes add column if not exists outcome text default 'pending';
insert into migrations(version) values(4) on conflict do nothing;
