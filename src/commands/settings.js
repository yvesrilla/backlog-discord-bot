const {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('settings')
    .setDescription('Show current Backlog configuration for this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction, { db }) {
    const cfg = db.getGuildConfig(interaction.guildId);
    if (!cfg) {
      return interaction.reply({
        content: 'This server is not configured yet. Run `/setup` to set channels.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('Backlog Configuration')
      .addFields(
        {
          name: 'Suggestions Channel',
          value: cfg.suggestions_channel_id ? `<#${cfg.suggestions_channel_id}>` : 'Not set',
          inline: true,
        },
        {
          name: 'Bug Reports Channel',
          value: cfg.bugs_channel_id ? `<#${cfg.bugs_channel_id}>` : 'Not set',
          inline: true,
        },
        {
          name: 'Submission Log Channel',
          value: cfg.submission_log_channel_id ? `<#${cfg.submission_log_channel_id}>` : 'Not set',
          inline: true,
        },
        {
          name: 'Staff Triage Channel',
          value: cfg.triage_channel_id ? `<#${cfg.triage_channel_id}>` : 'Not set',
          inline: true,
        },
        {
          name: 'Triage Log Channel',
          value: cfg.triage_log_channel_id ? `<#${cfg.triage_log_channel_id}>` : 'Not set',
          inline: true,
        },
        {
          name: 'Triage Staff Role',
          value: cfg.triage_role_id ? `<@&${cfg.triage_role_id}>` : 'Administrators only',
          inline: true,
        },
        {
          name: 'Auto-Thread',
          value: cfg.auto_thread ? 'Enabled' : 'Disabled',
          inline: true,
        },
        {
          name: 'DM Notifications',
          value: cfg.dm_notifications ? 'Enabled' : 'Disabled',
          inline: true,
        }
      );

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
