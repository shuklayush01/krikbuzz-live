import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const q = async (sql, args) => (await pool.query(sql, args)).rows;
export const init = () => q(`
create table if not exists users(id serial primary key, email text unique not null, name text not null, hash text not null, role text not null default 'fan');
create table if not exists balls(match_id text, seq int, data jsonb not null, primary key(match_id, seq));
create table if not exists predictions(user_id int references users, match_id text, innings int, "over" int, bucket text not null, points int, unique(user_id, match_id, innings, "over"));
create table if not exists chat(id serial primary key, match_id text, user_id int references users, text text not null, created_at timestamptz default now());`);
