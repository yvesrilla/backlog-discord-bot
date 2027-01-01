const {
  ActionRowBuilder,
  EmbedBuilder,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { botOwnerId, botOwnerUsername } = require('../config');

async function resolveBotOwner(client) {
  if (botOwnerId) {
    return client.users.fetch(botOwnerId);
  }

  try {
    const app = await client.application?.fetch();
    const owner = app?.owner;
    if (owner) {
      if (typeof owner.send === 'function') {
        return owner;
      }
      if (owner.members) {
        const match = owner.members.find(
          (m) => m.user?.username?.toLowerCase() === botOwnerUsername.toLowerCase()
        );
        if (match?.user) return match.user;
        const teamOwner = owner.members.get(owner.ownerId);
        if (teamOwner?.user) return teamOwner.user;
      }
    }
  } catch {
    // Fall through to cache lookup
  }

  return (
    client.users.cache.find(
      (u) => u.username?.toLowerCase() === botOwnerUsername.toLowerCase()
    ) || null
  );
}

function buildBotBugModal() {
  return new ModalBuilder()
    .setCustomId('modal:botbug')
    .setTitle('Report a Backlog Bot Bug')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('summary')
          .setLabel('Short Summary')
          .setPlaceholder('e.g., /setup wizard gets stuck on step 2')
          .setStyle(TextInputStyle.Short)
          .setMinLength(4)
          .setMaxLength(120)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('details')
          .setLabel('What happened & steps to reproduce')
          .setPlaceholder('Describe what you did, what happened, and any error message you saw.')
          .setStyle(TextInputStyle.Paragraph)
          .setMinLength(10)
          .setMaxLength(2000)
          .setRequired(true)
      )
    );
}

function buildBotBugEmbed({ summary, details, user, guild, channelId }) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle(`Bot Bug Report: ${summary}`.slice(0, 256))
    .setDescription(details.slice(0, 4000))
    .addFields(
      {
        name: 'Reported By',
        value: `<@${user.id}> (${user.tag || user.username})`,
        inline: true,
      },
      {
        name: 'Server',
        value: guild ? `${guild.name} (${guild.id})` : 'Direct Message',
        inline: true,
      },
      {
        name: 'Channel',
        value: channelId ? `<#${channelId}>` : 'Unknown',
        inline: true,
      }
    )
    .setTimestamp();
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('botbug')
    .setDescription('Report a bug with the Backlog bot itself (DMs the bot owner)'),

  async execute(interaction) {
    return interaction.showModal(buildBotBugModal());
  },

  resolveBotOwner,
  buildBotBugEmbed,
};
