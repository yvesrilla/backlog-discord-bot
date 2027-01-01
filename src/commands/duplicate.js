const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const {
  isStaff,
  notifyStatusUpdate,
  refreshItemMessage,
} = require('../services/publisher');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('duplicate')
    .setDescription('Mark an item as a duplicate and merge its votes into the original (Staff)')
    .addIntegerOption((opt) =>
      opt
        .setName('duplicate_issue')
        .setDescription('The duplicate issue number to close')
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addIntegerOption((opt) =>
      opt
        .setName('original_issue')
        .setDescription('The canonical issue number to merge votes into')
        .setRequired(true)
        .setAutocomplete(true)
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
        content: 'You need `Manage Messages`, `Manage Server`, or the configured Triage Role to merge duplicates.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const dupNumber = interaction.options.getInteger('duplicate_issue', true);
    const origNumber = interaction.options.getInteger('original_issue', true);

    if (dupNumber === origNumber) {
      return interaction.reply({
        content: 'An item cannot be a duplicate of itself.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const beforeDup = db.getItemByIssue(interaction.guildId, dupNumber);
    if (!beforeDup) {
      return interaction.reply({
        content: `Could not find item **#${dupNumber}**.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const merged = db.markDuplicateAndMerge(interaction.guildId, dupNumber, origNumber);
    if (!merged) {
      return interaction.reply({
        content: `Could not find original item **#${origNumber}**.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await refreshItemMessage(client, interaction.guild, merged.duplicate);
    await refreshItemMessage(client, interaction.guild, merged.canonical);

    await notifyStatusUpdate({
      client,
      db,
      guild: interaction.guild,
      config,
      item: merged.duplicate,
      oldStatus: beforeDup.status,
      actorId: interaction.user.id,
    });

    return interaction.reply({
      content: `Marked **#${dupNumber}** as duplicate of **#${origNumber}** and merged votes & subscribers (now ▲ ${merged.canonical.upvotes}).`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
