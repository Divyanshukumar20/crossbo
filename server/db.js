import pg from 'pg';

const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://crossbo:crossbo@localhost:5432/crossbo' });

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rooms (
      code VARCHAR(6) PRIMARY KEY,
      board JSONB NOT NULL DEFAULT '[null,null,null,null,null,null,null,null,null]',
      status TEXT NOT NULL DEFAULT 'waiting',
      turn CHAR(1) NOT NULL DEFAULT 'X',
      winner CHAR(1),
      winning_line JSONB,
      host_token UUID NOT NULL,
      host_name VARCHAR(24) NOT NULL,
      guest_token UUID,
      guest_name VARCHAR(24),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS messages (
      id BIGSERIAL PRIMARY KEY,
      room_code VARCHAR(6) NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      player_token UUID NOT NULL,
      sender_name VARCHAR(24) NOT NULL,
      body VARCHAR(500) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS messages_room_idx ON messages(room_code, id);
  `);
}
