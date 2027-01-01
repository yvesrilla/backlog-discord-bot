const {
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Configure suggestion and bug-triage channels for this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('config')
        .setDescription('Set target channels, staff role, and automation behavior')
        .addChannelOption((opt) =>
          opt
            .setName('suggestions_channel')
            .setDescription('Text or Forum channel for suggestions')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildAnnouncement)
        )
        .addChannelOption((opt) =>
          opt
            .setName('bugs_channel')
            .setDescription('Text or Forum channel for bug reports')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildAnnouncement)
        )
        .addChannelOption((opt) =>
          opt
            .setName('log_channel')
            .setDescription('Channel for staff triage status change logs')
            .addChannelTypes(ChannelType.GuildText)
        )
        .addRoleOption((opt) =>
          opt
            .setName('triage_role')
            .setDescription('Role allowed to triage issues and merge duplicates')
        )
        .addBooleanOption((opt) =>
          opt
            .setName('auto_thread')
            .setDescription('Automatically open a discussion thread on new posts in text channels')
        )
        .addBooleanOption((opt) =>
          opt
            .setName('dm_notifications')
            .setDescription('DM subscribed voters when an item status changes')
        )
    )
    .addSubcommand((sub) =>
      sub.setName('view').setDescription('Show current triage configuration for this server')
    ),

  async execute(interaction, { db }) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'view') {
      const cfg = db.getGuildConfig(interaction.guildId);
      if (!cfg) {
        return interaction.reply({
          content: 'This server is not configured yet. Run `/setup config` to set channels.',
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
            name: 'Triage Log Channel',
            value: cfg.triage_log_channel_id ? `<#${cfg.triage_log_channel_id}>` : 'Not set',
            inline: true,
          },
          {
            name: 'Triage Staff Role',
            value: cfg.triage_role_id ? `<@&${cfg.triage_role_id}>` : 'Admins / Manage Messages',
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
    }

    const suggestionsChannel = interaction.options.getChannel('suggestions_channel');
    const bugsChannel = interaction.options.getChannel('bugs_channel');
    const logChannel = interaction.options.getChannel('log_channel');
    const triageRole = interaction.options.getRole('triage_role');
    const autoThread = interaction.options.getBoolean('auto_thread');
    const dmNotifications = interaction.options.getBoolean('dm_notifications');

    const patch = {};
    if (suggestionsChannel) patch.suggestions_channel_id = suggestionsChannel.id;
    if (bugsChannel) patch.bugs_channel_id = bugsChannel.id;
    if (logChannel) patch.triage_log_channel_id = logChannel.id;
    if (triageRole) patch.triage_role_id = triageRole.id;
    if (autoThread !== null) patch.auto_thread = autoThread;
    if (dmNotifications !== null) patch.dm_notifications = dmNotifications;

    const existing = db.getGuildConfig(interaction.guildId);
    if (Object.keys(patch).length === 0 && !existing) {
      return interaction.reply({
        content: 'Please provide at least `suggestions_channel` or `bugs_channel` to configure the bot.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const updated = db.upsertGuildConfig(interaction.guildId, patch);
    return interaction.reply({
      content:
        `Configuration saved!\n` +
        `• Suggestions: ${updated.suggestions_channel_id ? `<#${updated.suggestions_channel_id}>` : 'Not set'}\n` +
        `• Bugs: ${updated.bugs_channel_id ? `<#${updated.bugs_channel_id}>` : 'Not set'}\n` +
        `• Log: ${updated.triage_log_channel_id ? `<#${updated.triage_log_channel_id}>` : 'Not set'}\n` +
        `• Triage Role: ${updated.triage_role_id ? `<@&${updated.triage_role_id}>` : 'Admins / Manage Messages'}\n` +
        `• Auto-Thread: **${updated.auto_thread ? 'On' : 'Off'}** | DM Alerts: **${updated.dm_notifications ? 'On' : 'Off'}**`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
