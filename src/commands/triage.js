const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { STATUSES } = require('../config');
const {
  isStaff,
  notifyStatusUpdate,
  refreshItemMessage,
} = require('../services/publisher');

const STATUS_CHOICES = Object.entries(STATUSES)
  .filter(([key]) => key !== 'duplicate')
  .map(([value, meta]) => ({ name: `${meta.emoji} ${meta.label}`, value }));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('triage')
    .setDescription('Update the status of a suggestion or bug report (Staff)')
    .addIntegerOption((opt) =>
      opt
        .setName('issue')
        .setDescription('Issue number (e.g., 12)')
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('status')
        .setDescription('New triage status')
        .setRequired(true)
        .addChoices(...STATUS_CHOICES)
    )
    .addStringOption((opt) =>
      opt
        .setName('note')
        .setDescription('Optional staff note explaining the update')
        .setMaxLength(500)
    ),

  async autocomplete(interaction, { db }) {
    const focused = interaction.options.getFocused().toLowerCase().trim();
    const items = db.listItems(interaction.guildId, { limit: 50 });

    const matches = items
      .filter((item) => {
        if (!focused) return true;
        return (
          String(item.issue_number).includes(focused) ||
          item.title.toLowerCase().includes(focused)
        );
      })
      .slice(0, 25)
      .map((item) => ({
        name: `#${item.issue_number} [${item.type}] ${item.title}`.slice(0, 100),
        value: item.issue_number,
      }));

    return interaction.respond(matches);
  },

  async execute(interaction, { client, db }) {
    const config = db.getGuildConfig(interaction.guildId);
    if (!isStaff(interaction.member, config)) {
      return interaction.reply({
        content: 'You need `Manage Messages`, `Manage Server`, or the configured Triage Role to use `/triage`.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const issueNumber = interaction.options.getInteger('issue', true);
    const newStatus = interaction.options.getString('status', true);
    const note = interaction.options.getString('note') || null;

    const existing = db.getItemByIssue(interaction.guildId, issueNumber);
    if (!existing) {
      return interaction.reply({
        content: `Could not find item **#${issueNumber}** in this server.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const oldStatus = existing.status;
    const updated = db.updateStatus(interaction.guildId, issueNumber, {
      status: newStatus,
      note,
    });

    await refreshItemMessage(client, interaction.guild, updated);
    await notifyStatusUpdate({
      client,
      db,
      guild: interaction.guild,
      config,
      item: updated,
      oldStatus,
      actorId: interaction.user.id,
    });

    const statusInfo = STATUSES[newStatus];
    return interaction.reply({
      content: `Updated **#${issueNumber}** to **${statusInfo.emoji} ${statusInfo.label}** and notified subscribers.`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
