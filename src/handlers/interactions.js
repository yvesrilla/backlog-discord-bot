const crypto = require('node:crypto');
const { MessageFlags } = require('discord.js');
const { SEVERITIES, duplicateThreshold } = require('../config');
const {
  buildDuplicatePrompt,
  buildItemComponents,
  buildItemEmbed,
  buildTriageCardPayload,
  itemJumpUrl,
} = require('../embeds');
const { findSimilarItems } = require('../similarity');
const {
  isStaff,
  notifyStatusUpdate,
  publishNewItem,
  refreshItemMessage,
  resolveAuthorDisplay,
} = require('../services/publisher');
const { handleSetupInteraction } = require('../services/setupWizard');
const { buildBotBugEmbed, resolveBotOwner } = require('../commands/botbug');
const { botOwnerUsername } = require('../config');

async function handleBotBugModal(interaction, { client }) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const summary = interaction.fields.getTextInputValue('summary').trim();
  const details = interaction.fields.getTextInputValue('details').trim();

  const owner = await resolveBotOwner(client);
  if (!owner) {
    return interaction.editReply(
      `Could not locate the bot owner (@${botOwnerUsername}) to deliver your report.`
    );
  }

  try {
    const embed = buildBotBugEmbed({
      summary,
      details,
      user: interaction.user,
      guild: interaction.guild,
      channelId: interaction.channelId,
    });
    await owner.send({ embeds: [embed] });
    return interaction.editReply(
      `Thanks! Your bot bug report has been sent to the developer.`
    );
  } catch {
    return interaction.editReply(
      `Could not DM the developer (their DMs may be closed).`
    );
  }
}

async function handleModalSubmit(interaction, context) {
  if (interaction.customId === 'modal:botbug') {
    return handleBotBugModal(interaction, context);
  }
  if (!interaction.customId.startsWith('modal:submit:')) return;

  const { client, db } = context;

  const type = interaction.customId.endsWith(':bug') ? 'bug' : 'suggestion';
  const config = db.getGuildConfig(interaction.guildId);
  if (!config) {
    return interaction.reply({
      content: 'Server is not configured yet. Ask an admin to run `/setup`.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const title = interaction.fields.getTextInputValue('title').trim();
  const description = interaction.fields.getTextInputValue('description').trim();
  const extra = interaction.fields.getTextInputValue('extra')?.trim() || null;

  let severity = null;
  if (type === 'bug') {
    const rawSeverity = interaction.fields.getTextInputValue('severity')?.trim().toLowerCase();
    severity = rawSeverity && SEVERITIES[rawSeverity] ? rawSeverity : 'medium';
  }

  // Check active items of the same type for potential duplicates
  const activeCandidates = db.listItems(interaction.guildId, {
    type,
    statuses: ['open', 'review', 'planned', 'in_progress'],
    limit: 200,
  });

  const matches = findSimilarItems(
    { title, description },
    activeCandidates,
    { threshold: duplicateThreshold, limit: 3 }
  );

  if (matches.length > 0) {
    const token = crypto.randomBytes(6).toString('hex');
    db.savePendingSubmission({
      token,
      guildId: interaction.guildId,
      authorId: interaction.user.id,
      type,
      title,
      description,
      extra,
      severity,
    });

    const prompt = buildDuplicatePrompt(matches, token, type);
    return interaction.reply({
      ...prompt,
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const item = await publishNewItem({
      client,
      db,
      guild: interaction.guild,
      config,
      submission: {
        authorId: interaction.user.id,
        type,
        title,
        description,
        extra,
        severity,
      },
    });
    const jumpUrl = itemJumpUrl(item);
    return interaction.editReply(
      `Submitted **#${item.issue_number} - ${item.title}**!${jumpUrl ? `\nView it here: ${jumpUrl}` : ''}`
    );
  } catch (err) {
    return interaction.editReply(`Failed to post item: ${err.message}`);
  }
}

async function handleDuplicateButton(interaction, { client, db }) {
  const parts = interaction.customId.split(':');
  // dup:upvote:<itemId>:<token> OR dup:post:<token>
  const action = parts[1];

  if (action === 'upvote') {
    const itemId = Number(parts[2]);
    const token = parts[3];

    db.consumePendingSubmission(token, interaction.user.id);
    const existing = db.getItemById(itemId);
    if (!existing) {
      return interaction.update({
        content: 'That item no longer exists.',
        embeds: [],
        components: [],
      });
    }

    const updated = db.ensureUpvote(itemId, interaction.user.id);
    const authorDisplay = await resolveAuthorDisplay(client, interaction.guild, updated.author_id);

    // Refresh original message
    try {
      const channel = await interaction.guild.channels.fetch(updated.channel_id);
      if (channel && channel.isTextBased()) {
        const msg = await channel.messages.fetch(updated.message_id);
        await msg.edit({
          embeds: [buildItemEmbed(updated, authorDisplay)],
          components: buildItemComponents(updated),
        });
      }
    } catch {
      // Ignore if original message is missing
    }

    const jumpUrl = itemJumpUrl(updated);
    return interaction.update({
      content:
        `Added your vote and subscribed you to updates on **#${updated.issue_number} - ${updated.title}** (now +${updated.upvotes}).` +
        (jumpUrl ? `\n${jumpUrl}` : ''),
      embeds: [],
      components: [],
    });
  }

  if (action === 'post') {
    const token = parts[2];
    const pending = db.consumePendingSubmission(token, interaction.user.id);
    if (!pending) {
      return interaction.update({
        content: 'This draft expired or was already submitted. Please run `/suggest` or `/bug` again.',
        embeds: [],
        components: [],
      });
    }

    const config = db.getGuildConfig(interaction.guildId);
    await interaction.deferUpdate();

    try {
      const item = await publishNewItem({
        client,
        db,
        guild: interaction.guild,
        config,
        submission: {
          authorId: pending.author_id,
          type: pending.type,
          title: pending.title,
          description: pending.description,
          extra: pending.extra,
          severity: pending.severity,
        },
      });
      const jumpUrl = itemJumpUrl(item);
      return interaction.editReply({
        content: `Submitted **#${item.issue_number} - ${item.title}**!${jumpUrl ? `\nView it here: ${jumpUrl}` : ''}`,
        embeds: [],
        components: [],
      });
    } catch (err) {
      return interaction.editReply({
        content: `Failed to post item: ${err.message}`,
        embeds: [],
        components: [],
      });
    }
  }
}

async function handleItemButton(interaction, { client, db }) {
  const [prefix, action, rawId] = interaction.customId.split(':');
  const itemId = Number(rawId);
  if (!Number.isInteger(itemId)) return;

  const item = db.getItemById(itemId);
  if (!item) {
    return interaction.reply({
      content: 'This item could not be found in the database.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (prefix === 'vote') {
    if (item.status === 'duplicate') {
      return interaction.reply({
        content: `This item was merged into **#${item.duplicate_of_issue}**. Please vote on the original item instead.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferUpdate();
    const voteVal = action === 'down' ? -1 : 1;
    const { item: updated } = db.toggleVote(itemId, interaction.user.id, voteVal);
    const authorDisplay = await resolveAuthorDisplay(client, interaction.guild, updated.author_id);

    return interaction.editReply({
      embeds: [buildItemEmbed(updated, authorDisplay)],
      components: buildItemComponents(updated),
    });
  }

  if (prefix === 'sub' && action === 'toggle') {
    await interaction.deferUpdate();
    const { subscribed, item: updated } = db.toggleSubscription(itemId, interaction.user.id);
    const authorDisplay = await resolveAuthorDisplay(client, interaction.guild, updated.author_id);

    await interaction.editReply({
      embeds: [buildItemEmbed(updated, authorDisplay)],
      components: buildItemComponents(updated),
    });

    return interaction.followUp({
      content: subscribed
        ? `Subscribed! You will be notified when **#${updated.issue_number}** changes status.`
        : `Unsubscribed from **#${updated.issue_number}**.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

async function handleTriageSelect(interaction, { client, db }) {
  const parts = interaction.customId.split(':');
  // triage:status:<itemId>
  if (parts[1] !== 'status') return;

  const itemId = Number(parts[2]);
  if (!Number.isInteger(itemId)) return;

  const config = db.getGuildConfig(interaction.guildId);
  if (!isStaff(interaction.member, config)) {
    return interaction.reply({
      content: 'You need the **Administrator** permission or the configured Triage Role to triage items.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const existing = db.getItemById(itemId);
  if (!existing || existing.guild_id !== interaction.guildId) {
    return interaction.reply({
      content: 'This item could not be found in the database.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const newStatus = interaction.values?.[0];
  if (!newStatus) return;

  await interaction.deferUpdate();

  const updated = db.updateStatus(interaction.guildId, existing.issue_number, {
    status: newStatus,
    note: existing.status_note || null,
  });
  const authorDisplay = await resolveAuthorDisplay(client, interaction.guild, updated.author_id);

  await refreshItemMessage(client, interaction.guild, updated);
  await notifyStatusUpdate({
    client,
    db,
    guild: interaction.guild,
    config,
    item: updated,
    oldStatus: existing.status,
    actorId: interaction.user.id,
  });

  return interaction.editReply(
    buildTriageCardPayload(updated, authorDisplay, { triagedById: interaction.user.id })
  );
}

const DM_ALLOWED_COMMANDS = new Set(['help', 'invite', 'botbug', 'ping']);

async function handleInteraction(interaction, context) {
  if (interaction.isAutocomplete()) {
    if (!interaction.inGuild()) {
      return interaction.respond([]);
    }
    const command = context.commands.get(interaction.commandName);
    if (command?.autocomplete) {
      await command.autocomplete(interaction, context);
    }
    return;
  }

  if (interaction.isChatInputCommand()) {
    if (!interaction.inGuild() && !DM_ALLOWED_COMMANDS.has(interaction.commandName)) {
      return interaction.reply({
        content: 'Please run this command inside a Discord server.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const command = context.commands.get(interaction.commandName);
    if (!command) return;
    await command.execute(interaction, context);
    return;
  }

  if (interaction.isModalSubmit()) {
    await handleModalSubmit(interaction, context);
    return;
  }

  if (interaction.isAnySelectMenu()) {
    if (interaction.customId.startsWith('setup:')) {
      await handleSetupInteraction(interaction, context);
      return;
    }
    if (interaction.customId.startsWith('triage:')) {
      await handleTriageSelect(interaction, context);
    }
    return;
  }

  if (interaction.isButton()) {
    if (interaction.customId.startsWith('setup:')) {
      await handleSetupInteraction(interaction, context);
      return;
    }
    if (interaction.customId.startsWith('dup:')) {
      await handleDuplicateButton(interaction, context);
      return;
    }
    if (interaction.customId.startsWith('vote:') || interaction.customId.startsWith('sub:')) {
      await handleItemButton(interaction, context);
    }
  }
}

module.exports = { handleInteraction };
