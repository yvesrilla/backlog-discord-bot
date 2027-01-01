const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { buildSubmissionModal } = require('../embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('bug')
    .setDescription('Submit a bug report with severity and reproduction steps'),

  async execute(interaction, { db }) {
    const config = db.getGuildConfig(interaction.guildId);
    if (!config || (!config.bugs_channel_id && !config.suggestions_channel_id)) {
      return interaction.reply({
        content: 'Bug reporting is not configured on this server yet. An admin needs to run `/setup config`.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const modal = buildSubmissionModal('bug');
    return interaction.showModal(modal);
  },
};
