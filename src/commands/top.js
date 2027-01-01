const { EmbedBuilder, SlashCommandBuilder } = require('discord.js');
const { STATUSES } = require('../config');
const { itemJumpUrl } = require('../embeds');

const STATUS_CHOICES = Object.entries(STATUSES).map(([value, meta]) => ({
  name: `${meta.emoji} ${meta.label}`,
  value,
}));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('top')
    .setDescription('Show the top-voted suggestions and most-confirmed bugs')
    .addStringOption((opt) =>
      opt
        .setName('type')
        .setDescription('Filter by suggestions or bugs')
        .addChoices(
          { name: 'Suggestions', value: 'suggestion' },
          { name: 'Bug Reports', value: 'bug' }
        )
    )
    .addStringOption((opt) =>
      opt
        .setName('status')
        .setDescription('Filter by status (defaults to active items)')
        .addChoices(...STATUS_CHOICES)
    ),

  async execute(interaction, { db }) {
    const type = interaction.options.getString('type') || null;
    const status = interaction.options.getString('status') || null;

    const topItems = db.getTopItems(interaction.guildId, { type, status, limit: 10 });
    if (topItems.length === 0) {
      return interaction.reply('No matching suggestions or bug reports found.');
    }

    const lines = topItems.map((item, idx) => {
      const statusInfo = STATUSES[item.status] || STATUSES.open;
      const icon = item.type === 'bug' ? '🐛' : '💡';
      const link = itemJumpUrl(item);
      const titleText = link
        ? `[#${item.issue_number} ${item.title}](${link})`
        : `#${item.issue_number} ${item.title}`;
      const scoreLabel = item.type === 'bug' ? `➕ ${item.upvotes}` : `Net ${item.score >= 0 ? `+${item.score}` : item.score} (▲ ${item.upvotes})`;
      return `**${idx + 1}.** ${icon} ${titleText}\n   ${statusInfo.emoji} ${statusInfo.label} • ${scoreLabel}`;
    });

    const heading =
      type === 'bug'
        ? 'Top Bug Reports'
        : type === 'suggestion'
        ? 'Top Suggestions'
        : 'Top Suggestions & Bug Reports';

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(heading)
      .setDescription(lines.join('\n\n'));

    return interaction.reply({ embeds: [embed] });
  },
};
