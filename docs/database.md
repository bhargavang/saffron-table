# Database

Two storage backends implement the same interface (`src/lib/bookings/store/types.ts`). PostgreSQL is used when `DATABASE_URL` is set; otherwise bookings go to `.data/bookings.json`.

## PostgreSQL schema

Created by `src/lib/bookings/store/postgres.ts` on first use.

```sql
create table bookings (
  id          uuid primary key,
  ref         text not null unique,          -- e.g. ST-7K3QM, what the guest quotes
  name        text not null,
  phone       text not null,                 -- E.164, e.g. +919876543210
  email       text not null,
  date        date not null,
  time        time not null,
  guests      smallint not null check (guests between 1 and 50),
  occasion    text,
  notes       text,
  status      text not null default 'pending'
              check (status in ('pending', 'confirmed', 'declined')),
  is_demo     boolean not null default false, -- seeded sample data
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index bookings_date_time_idx on bookings (date, time);

create table rate_limit_hits (
  key  text not null,                        -- e.g. login:<hashed IP>, host:<hashed IP>, host:all
  at   timestamptz not null default now()
);
create index rate_limit_hits_key_at_idx on rate_limit_hits (key, at);
```

## Migrations

There's no migration tool yet. The schema is applied with `create table if not exists` the first time each server instance touches the database, inside an advisory lock so instances don't race. A future change to an existing column would need a real migration step (for example a small SQL file run before deploy).

## Capacity check

Creating a booking takes `pg_advisory_xact_lock` on the date and time, sums the seats already taken (pending and confirmed), and inserts only if the slot still has room, all in one transaction. The file store does the same inside a single in-process write queue.

## Demo data

`src/lib/bookings/demo-data.ts` seeds 22 sample bookings around today. They are replaced automatically once none of them is three or more days ahead, so the admin always has something in it. Real bookings are never touched.

## Housekeeping

Rate-limit rows older than a day are deleted now and then (on about 5% of hits). The AI host's daily ceiling counts `host:all` rows from the last 24 hours, so it relies on this window. Chats are never stored. Bookings are kept indefinitely; a real restaurant should decide how long to keep guests' details and delete older rows.

## Backups

- **Neon or Supabase:** both offer automatic backups and point-in-time restore on their paid plans. Turn it on before real use, and test a restore once.
- **Any Postgres:** a nightly `pg_dump` to separate storage also works.
- **JSON file store:** no backups. It's for local use, and on Vercel it lives in temporary storage that gets wiped.
