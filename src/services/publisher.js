const { ChannelType, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { STATUSES } = require('../config');
const {
  buildItemComponents,
  buildItemEmbed,
  buildSubmissionLogEmbed,
  buildTriageCardPayload,
  itemJumpUrl,
} = require('../embeds');

function isStaff(member, config) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) {
    return true;
  }
  if (config?.triage_role_id && member.roles?.cache?.has(config.triage_role_id)) {
    return true;
  }
  return false;
}

async function resolveAuthorDisplay(client, guild, authorId) {
  try {
    const member = await guild.members.fetch(authorId);
    return member.user.tag || member.displayName;
  } catch {
    try {
      const user = await client.users.fetch(authorId);
      return user.tag || user.username;
    } catch {
      return `User ${authorId}`;
    }
  }
}

async function publishNewItem({ client, db, guild, config, submission }) {
  const targetChannelId =
    submission.type === 'bug'
      ? config.bugs_channel_id || config.suggestions_channel_id
      : config.suggestions_channel_id || config.bugs_channel_id;

  if (!targetChannelId) {
    throw new Error('No target channel configured. Ask an admin to run `/setup`.');
  }

  const channel = await guild.channels.fetch(targetChannelId);
  if (!channel) {
    throw new Error('Configured target channel could not be found.');
  }

  const item = db.createItem({
    guildId: guild.id,
    type: submission.type,
    title: submission.title,
    description: submission.description,
    extra: submission.extra || null,
    severity: submission.severity || null,
    authorId: submission.authorId,
  });

  const authorDisplay = await resolveAuthorDisplay(client, guild, item.author_id);
  const embed = buildItemEmbed(item, authorDisplay);
  const components = buildItemComponents(item);

  let messageId = null;
  let threadId = null;
  let channelId = channel.id;

  if (channel.type === ChannelType.GuildForum) {
    const thread = await channel.threads.create({
      name: `[#${item.issue_number}] ${item.title}`.slice(0, 100),
      message: {
        embeds: [embed],
        components,
      },
    });
    const starter = await thread.fetchStarterMessage();
    threadId = thread.id;
    channelId = thread.id;
    messageId = starter.id;
  } else {
    const sent = await channel.send({
      embeds: [embed],
      components,
    });
    messageId = sent.id;

    if (config.auto_thread) {
      try {
        const thread = await sent.startThread({
          name: `[#${item.issue_number}] ${item.title}`.slice(0, 100),
          autoArchiveDuration: 10080,
        });
        threadId = thread.id;
      } catch {
        // Thread creation may be disallowed by channel permissions; continue gracefully.
      }
    }
  }

  const savedItem = db.attachMessageRefs(item.id, { channelId, messageId, threadId });

  if (config.submission_log_channel_id) {
    try {
      const logChannel = await guild.channels.fetch(config.submission_log_channel_id);
      if (logChannel && logChannel.isTextBased()) {
        await logChannel.send({ embeds: [buildSubmissionLogEmbed(savedItem, authorDisplay)] });
      }
    } catch {
      // Ignore missing/inaccessible submission log channel
    }
  }

  if (config.triage_channel_id) {
    try {
      const triageChannel = await guild.channels.fetch(config.triage_channel_id);
      if (triageChannel && triageChannel.isTextBased()) {
        const card = buildTriageCardPayload(savedItem, authorDisplay);
        await triageChannel.send({
          content: config.triage_role_id ? `<@&${config.triage_role_id}> New item ready for triage:` : undefined,
          ...card,
        });
      }
    } catch {
      // Ignore missing/inaccessible triage channel
    }
  }

  return savedItem;
}

async function refreshItemMessage(client, guild, item) {
  if (!item.channel_id || !item.message_id) return false;
  try {
    const channel = await guild.channels.fetch(item.channel_id);
    if (!channel || !channel.isTextBased()) return false;
    const message = await channel.messages.fetch(item.message_id);
    const authorDisplay = await resolveAuthorDisplay(client, guild, item.author_id);
    await message.edit({
      embeds: [buildItemEmbed(item, authorDisplay)],
      components: buildItemComponents(item),
    });
    return true;
  } catch {
    return false;
  }
}

async function notifyStatusUpdate({ client, db, guild, config, item, oldStatus, actorId }) {
  const statusInfo = STATUSES[item.status] || STATUSES.open;
  const oldInfo = STATUSES[oldStatus] || { label: oldStatus };
  const jumpUrl = itemJumpUrl(item);

  // 1. Post update in the item's discussion thread if available
  if (item.thread_id) {
    try {
      const thread = await guild.channels.fetch(item.thread_id);
      if (thread && thread.isTextBased()) {
        const noteLine = item.status_note ? `\n> **Note:** ${item.status_note}` : '';
        await thread.send(
          `Status updated by <@${actorId}>: **${oldInfo.label}** -> **${statusInfo.label}**${noteLine}`
        );
      }
    } catch {
      // Thread may have been deleted or archived beyond bot access.
    }
  }

  // 2. Post to triage log channel if configured
  if (config?.triage_log_channel_id) {
    try {
      const logChannel = await guild.channels.fetch(config.triage_log_channel_id);
      if (logChannel && logChannel.isTextBased()) {
        const logEmbed = new EmbedBuilder()
          .setColor(statusInfo.color)
          .setTitle(`Triage Update: #${item.issue_number} - ${item.title}`.slice(0, 256))
          .setDescription(
            `**${oldInfo.label}** -> **${statusInfo.label}** by <@${actorId}>` +
              (item.status_note ? `\n**Note:** ${item.status_note}` : '') +
              (jumpUrl ? `\n[Jump to item](${jumpUrl})` : '')
          )
          .setTimestamp();
        await logChannel.send({ embeds: [logEmbed] });
      }
    } catch {
      // Ignore missing/inaccessible log channel
    }
  }

  // 3. Notify subscribed users via DM if enabled
  if (config?.dm_notifications) {
    const subscriberIds = db.getSubscribers(item.id);
    for (const userId of subscriberIds) {
      if (userId === actorId) continue;
      try {
        const user = await client.users.fetch(userId);
        const linkText = jumpUrl ? `\nView in **${guild.name}**: ${jumpUrl}` : '';
        const noteText = item.status_note ? `\nStaff note: *${item.status_note}*` : '';
        await user.send(
          `Update on **#${item.issue_number} - ${item.title}** in **${guild.name}**: status changed to **${statusInfo.label}**.${noteText}${linkText}`
        );
      } catch {
        // User has DMs disabled or blocked the bot; skip silently.
      }
    }
  }
}

module.exports = {
  isStaff,
  resolveAuthorDisplay,
  publishNewItem,
  refreshItemMessage,
  notifyStatusUpdate,
};
