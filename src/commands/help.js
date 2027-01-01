const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require('discord.js');
const { isStaff } = require('../services/publisher');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Show available commands and how to use Backlog'),

  async execute(interaction, { db }) {
    const cfg = db.getGuildConfig(interaction.guildId);
    const staff = isStaff(interaction.member, cfg);
    const isConfigured = Boolean(cfg && (cfg.suggestions_channel_id || cfg.bugs_channel_id));

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('Backlog - Command Guide')
      .setDescription(
        'Submit suggestions and bug reports, detect duplicates automatically, vote on priorities, and get notified on status updates.'
      )
      .addFields({
        name: 'Member Commands',
        value: [
          '`/suggest` - Submit a feature request or suggestion (checks for duplicates first)',
          '`/bug` - Submit a bug report with severity and reproduction steps',
          '`/search` - Search existing suggestions and bug reports',
          '`/top` - View top-voted suggestions and most-confirmed bugs',
          '`/botbug` - Report a bug with the Backlog bot itself',
          '`/invite` - Get an invite link for Backlog',
          '`/ping` - Check bot latency and uptime',
          '`/help` - Show this help message',
        ].join('\n'),
      });

    if (staff) {
      embed.addFields({
        name: 'Staff & Admin Commands',
        value: [
          '`/setup` - Guided step-by-step server setup',
          '`/settings` - View current server configuration',
          '`/triage` - Update an issue status and notify subscribers',
          '`/duplicate` - Merge a duplicate issue into the original',
        ].join('\n'),
      });
    }

    embed.addFields({
      name: 'Voting & Notifications',
      value:
        'Use the buttons on any post (`Upvote`, `Downvote`, `Me Too`, `Notify Me`) to vote and subscribe to DM updates when staff update the status.',
    });

    if (staff) {
      const statusValue = isConfigured
        ? [
            `• Suggestions: ${cfg.suggestions_channel_id ? `<#${cfg.suggestions_channel_id}>` : 'Not set'}`,
            `• Bug Reports: ${cfg.bugs_channel_id ? `<#${cfg.bugs_channel_id}>` : 'Not set'}`,
            `• Staff Role: ${cfg.triage_role_id ? `<@&${cfg.triage_role_id}>` : 'Administrators only'}`,
          ].join('\n')
        : 'Not configured yet. Run `/setup` to configure channels and roles.';

      embed.addFields({
        name: 'Server Status',
        value: statusValue,
      });
    }

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
