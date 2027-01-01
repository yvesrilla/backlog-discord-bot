require('dotenv').config();

const STATUSES = {
  open: { label: 'Open', emoji: '🟢', color: 0x57f287 },
  review: { label: 'Under Review', emoji: '🔍', color: 0x3498db },
  planned: { label: 'Planned', emoji: '🗓️', color: 0x9b59b6 },
  in_progress: { label: 'In Progress', emoji: '🛠️', color: 0xf1c40f },
  fixed: { label: 'Implemented / Fixed', emoji: '✅', color: 0x2ecc71 },
  wont_fix: { label: "Won't Fix", emoji: '🚫', color: 0x95a5a6 },
  duplicate: { label: 'Duplicate', emoji: '🔁', color: 0xe67e22 },
};

const SEVERITIES = {
  low: { label: 'Low', emoji: '🔹' },
  medium: { label: 'Medium', emoji: '🔸' },
  high: { label: 'High', emoji: '🔺' },
  critical: { label: 'Critical', emoji: '🚨' },
};

module.exports = {
  token: process.env.DISCORD_TOKEN || '',
  clientId: process.env.DISCORD_CLIENT_ID || '',
  guildId: process.env.DISCORD_GUILD_ID || '',
  dbPath: process.env.DB_PATH || './data/triage.sqlite',
  duplicateThreshold: Number(process.env.DUPLICATE_THRESHOLD || 0.34),
  STATUSES,
  SEVERITIES,
};
