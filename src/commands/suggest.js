const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { buildSubmissionModal } = require('../embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('Submit a new suggestion or feature request (checks for duplicates first)'),

  async execute(interaction, { db }) {
    const config = db.getGuildConfig(interaction.guildId);
    if (!config || (!config.suggestions_channel_id && !config.bugs_channel_id)) {
      return interaction.reply({
        content: 'Suggestions are not configured on this server yet. An admin needs to run `/setup config`.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const modal = buildSubmissionModal('suggestion');
    return interaction.showModal(modal);
  },
};
