require('dotenv').config();

const STATUSES = {
  open: { label: 'Open', color: 0x57f287 },
  review: { label: 'Under Review', color: 0x3498db },
  planned: { label: 'Planned', color: 0x9b59b6 },
  in_progress: { label: 'In Progress', color: 0xf1c40f },
  fixed: { label: 'Implemented / Fixed', color: 0x2ecc71 },
  wont_fix: { label: "Won't Fix", color: 0x95a5a6 },
  duplicate: { label: 'Duplicate', color: 0xe67e22 },
};

const SEVERITIES = {
  low: { label: 'Low' },
  medium: { label: 'Medium' },
  high: { label: 'High' },
  critical: { label: 'Critical' },
};

module.exports = {
  token: process.env.DISCORD_TOKEN || '',
  clientId: process.env.DISCORD_CLIENT_ID || '',
  guildId: process.env.DISCORD_GUILD_ID || '',
  botOwnerId: process.env.BOT_OWNER_ID || '',
  botOwnerUsername: 'mikeeey206',
  dbPath: process.env.DB_PATH || './data/triage.sqlite',
  duplicateThreshold: Number(process.env.DUPLICATE_THRESHOLD || 0.34),
  STATUSES,
  SEVERITIES,
};
