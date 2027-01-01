const test = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits } = require('discord.js');
const { TriageDatabase } = require('../src/db');
const { loadCommands } = require('../src/commands');
const { startWizard, handleSetupInteraction } = require('../src/services/setupWizard');
const { handleInteraction } = require('../src/handlers/interactions');

function makeMockInteraction(overrides = {}) {
  const replies = [];
  return {
    guildId: 'guild-1',
    user: { id: 'user-1' },
    memberPermissions: {
      has: (perm) => perm === PermissionFlagsBits.Administrator,
    },
    replies,
    isAnySelectMenu: () => false,
    isButton: () => false,
    reply: async (payload) => {
      replies.push({ type: 'reply', payload });
      return payload;
    },
    deferUpdate: async () => {},
    editReply: async (payload) => {
      replies.push({ type: 'editReply', payload });
      return payload;
    },
    update: async (payload) => {
      replies.push({ type: 'update', payload });
      return payload;
    },
    ...overrides,
  };
}

test('loadCommands registers help, setup, and settings', () => {
  const commands = loadCommands();
  assert.ok(commands.has('help'));
  assert.ok(commands.has('setup'));
  assert.ok(commands.has('settings'));
  assert.ok(commands.has('botbug'));
  assert.ok(commands.has('invite'));

  const setupJson = commands.get('setup').data.toJSON();
  assert.equal(setupJson.options?.length || 0, 0);
});

test('help command shows only member commands to regular members and includes staff commands for triage role', async () => {
  const db = await TriageDatabase.create(':memory:');
  db.upsertGuildConfig('guild-1', {
    suggestions_channel_id: 'chan-suggest',
    triage_role_id: 'role-staff',
  });
  const helpCmd = loadCommands().get('help');

  const memberIx = makeMockInteraction({
    memberPermissions: { has: () => false },
    member: {
      permissions: { has: () => false },
      roles: { cache: new Set() },
    },
  });
  await helpCmd.execute(memberIx, { db });
  const memberFieldNames = memberIx.replies[0].payload.embeds[0].data.fields.map((f) => f.name);
  assert.deepEqual(memberFieldNames, ['Member Commands', 'Voting & Notifications']);

  const staffIx = makeMockInteraction({
    memberPermissions: { has: () => false },
    member: {
      permissions: { has: () => false },
      roles: { cache: new Set(['role-staff']) },
    },
  });
  await helpCmd.execute(staffIx, { db });
  const staffFieldNames = staffIx.replies[0].payload.embeds[0].data.fields.map((f) => f.name);
  assert.deepEqual(staffFieldNames, [
    'Member Commands',
    'Staff & Admin Commands',
    'Voting & Notifications',
    'Server Status',
  ]);

  db.close();
});

test('setup wizard walks through steps and saves guild config', async () => {
  const db = await TriageDatabase.create(':memory:');

  const startIx = makeMockInteraction();
  await startWizard(startIx, db);
  assert.equal(startIx.replies[0].payload.embeds[0].data.title, 'Backlog Setup - Step 1: Suggestions Channel');

  // Step 1: select suggestions channel -> advances to Step 2
  const step1Ix = makeMockInteraction({
    isAnySelectMenu: () => true,
    customId: 'setup:select:suggestions_channel_id',
    values: ['chan-suggest'],
  });
  await handleSetupInteraction(step1Ix, { db });
  assert.equal(step1Ix.replies[0].payload.embeds[0].data.title, 'Backlog Setup - Step 2: Bug Reports Channel');

  // Step 2: skip -> advances to Step 3
  const step2Ix = makeMockInteraction({
    isButton: () => true,
    customId: 'setup:skip',
  });
  await handleSetupInteraction(step2Ix, { db });
  assert.equal(
    step2Ix.replies[0].payload.embeds[0].data.title,
    'Backlog Setup - Step 3: Submission Log Channel (Optional)'
  );

  // Step 3: select submission log channel -> advances to Step 4
  const step3Ix = makeMockInteraction({
    isAnySelectMenu: () => true,
    customId: 'setup:select:submission_log_channel_id',
    values: ['chan-sub-log'],
  });
  await handleSetupInteraction(step3Ix, { db });
  assert.equal(
    step3Ix.replies[0].payload.embeds[0].data.title,
    'Backlog Setup - Step 4: Staff Triage Channel (Optional)'
  );

  // Step 4: select staff triage channel -> advances to Step 5
  const step4Ix = makeMockInteraction({
    isAnySelectMenu: () => true,
    customId: 'setup:select:triage_channel_id',
    values: ['chan-triage'],
  });
  await handleSetupInteraction(step4Ix, { db });
  assert.equal(
    step4Ix.replies[0].payload.embeds[0].data.title,
    'Backlog Setup - Step 5: Triage Log Channel (Optional)'
  );

  // Step 5: skip -> advances to Step 6
  const step5Ix = makeMockInteraction({
    isButton: () => true,
    customId: 'setup:skip',
  });
  await handleSetupInteraction(step5Ix, { db });
  assert.equal(
    step5Ix.replies[0].payload.embeds[0].data.title,
    'Backlog Setup - Step 6: Triage Staff Role (Optional)'
  );

  // Step 6: select role -> advances to Step 7
  const step6Ix = makeMockInteraction({
    isAnySelectMenu: () => true,
    customId: 'setup:select:triage_role_id',
    values: ['role-staff'],
  });
  await handleSetupInteraction(step6Ix, { db });
  assert.equal(
    step6Ix.replies[0].payload.embeds[0].data.title,
    'Backlog Setup - Step 7: Options & Confirmation'
  );

  // Step 7: toggle auto_thread off, then save
  const toggleIx = makeMockInteraction({
    isButton: () => true,
    customId: 'setup:toggle:auto_thread',
  });
  await handleSetupInteraction(toggleIx, { db });

  const saveIx = makeMockInteraction({
    isButton: () => true,
    customId: 'setup:save',
  });
  await handleSetupInteraction(saveIx, { db });
  assert.equal(saveIx.replies[0].payload.embeds[0].data.title, 'Backlog Setup Complete');

  const saved = db.getGuildConfig('guild-1');
  assert.equal(saved.suggestions_channel_id, 'chan-suggest');
  assert.equal(saved.submission_log_channel_id, 'chan-sub-log');
  assert.equal(saved.triage_channel_id, 'chan-triage');
  assert.equal(saved.triage_role_id, 'role-staff');
  assert.equal(saved.auto_thread, 0);
  assert.equal(saved.dm_notifications, 1);

  db.close();
});

test('triage select menu updates item status via db.updateStatus', async () => {
  const db = await TriageDatabase.create(':memory:');
  db.upsertGuildConfig('guild-1', {
    suggestions_channel_id: 'chan-suggest',
    triage_channel_id: 'chan-triage',
    triage_role_id: 'role-staff',
  });
  const item = db.createItem({
    guildId: 'guild-1',
    type: 'suggestion',
    title: 'Add dark mode',
    description: 'Dark mode for the UI',
    authorId: 'user-2',
  });

  const edits = [];
  const interaction = {
    guildId: 'guild-1',
    user: { id: 'staff-1' },
    guild: {
      id: 'guild-1',
      name: 'Test Guild',
      members: { fetch: async () => ({ user: { tag: 'user#0002' }, displayName: 'user' }) },
      channels: { fetch: async () => null },
    },
    member: {
      permissions: { has: () => false },
      roles: { cache: new Set(['role-staff']) },
    },
    customId: `triage:status:${item.id}`,
    values: ['planned'],
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isModalSubmit: () => false,
    isAnySelectMenu: () => true,
    isButton: () => false,
    deferUpdate: async () => {},
    editReply: async (payload) => {
      edits.push(payload);
      return payload;
    },
  };

  await handleInteraction(interaction, { client: { users: { fetch: async () => null } }, db });

  const updated = db.getItemById(item.id);
  assert.equal(updated.status, 'planned');
  assert.equal(edits.length, 1);
  assert.match(edits[0].embeds[0].data.title, /Triage #1/);

  db.close();
});

test('botbug modal DMs the bot owner', async () => {
  const sentMessages = [];
  const ownerUser = {
    id: 'owner-1',
    username: 'mikeeey206',
    send: async (payload) => {
      sentMessages.push(payload);
    },
  };

  const replies = [];
  const interaction = {
    customId: 'modal:botbug',
    user: { id: 'reporter-1', tag: 'reporter#0001', username: 'reporter' },
    guild: { id: 'guild-1', name: 'Test Guild' },
    channelId: 'chan-1',
    fields: {
      getTextInputValue: (id) => (id === 'summary' ? 'Button froze' : 'Clicking Next did nothing.'),
    },
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isModalSubmit: () => true,
    deferReply: async () => {},
    editReply: async (msg) => {
      replies.push(msg);
      return msg;
    },
  };

  const client = {
    application: {
      fetch: async () => ({ owner: ownerUser }),
    },
    users: { cache: new Map() },
  };

  await handleInteraction(interaction, { client, db: null });

  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].embeds[0].data.title, 'Bot Bug Report: Button froze');
  assert.match(replies[0], /developer/);
});

test('invite command replies publicly with link button', async () => {
  const inviteCmd = loadCommands().get('invite');
  const replies = [];
  const interaction = {
    reply: async (payload) => {
      replies.push(payload);
      return payload;
    },
  };
  const client = {
    generateInvite: () => 'https://discord.com/oauth2/authorize?client_id=123&permissions=326417599488&scope=bot+applications.commands',
  };

  await inviteCmd.execute(interaction, { client });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].flags, undefined);
  assert.equal(replies[0].components[0].toJSON().components[0].url.startsWith('https://discord.com/oauth2/authorize'), true);
});

test('ping command replies ephemerally with latency and uptime embed', async () => {
  const pingCmd = loadCommands().get('ping');
  const edits = [];
  const interaction = {
    reply: async () => {},
    editReply: async (payload) => {
      edits.push(payload);
      return payload;
    },
  };
  const client = {
    ws: { ping: 42 },
    uptime: 3665000,
  };

  await pingCmd.execute(interaction, { client });
  assert.equal(edits.length, 1);
  const embed = edits[0].embeds[0].toJSON();
  assert.equal(embed.title, 'Pong!');
  assert.equal(embed.fields.find((f) => f.name === 'WebSocket Ping').value, '42ms');
  assert.equal(embed.fields.find((f) => f.name === 'Uptime').value, '1h 1m 5s');
});

