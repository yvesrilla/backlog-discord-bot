const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  OAuth2Scopes,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require('discord.js');

const REQUIRED_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.MentionEveryone,
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('invite')
    .setDescription('Get an invite link to add Backlog to another server with all required permissions'),

  async execute(interaction, { client }) {
    const inviteUrl = client.generateInvite({
      scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands],
      permissions: REQUIRED_PERMISSIONS,
    });

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('Invite Backlog')
      .setDescription(
        'Use the button below to add Backlog to a server with all permissions needed for suggestions, bug reports, threads, embeds, and triage.'
      )
      .addFields({
        name: 'Included Permissions',
        value: [
          '- View Channels',
          '- Send Messages & Send Messages in Threads',
          '- Create Public Threads',
          '- Embed Links',
          '- Read Message History',
          '- Mention Roles (for staff triage pings)',
        ].join('\n'),
      });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Invite Backlog')
        .setStyle(ButtonStyle.Link)
        .setURL(inviteUrl)
    );

    return interaction.reply({ embeds: [embed], components: [row] });
  },
};
