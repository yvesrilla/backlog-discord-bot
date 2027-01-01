const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require('discord.js');
const { STATUSES } = require('../config');
const { itemJumpUrl } = require('../embeds');
const { findSimilarItems } = require('../similarity');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('search')
    .setDescription('Search existing suggestions and bug reports')
    .addStringOption((opt) =>
      opt
        .setName('query')
        .setDescription('Keywords or description to search for')
        .setRequired(true)
        .setMinLength(2)
        .setMaxLength(150)
    )
    .addStringOption((opt) =>
      opt
        .setName('type')
        .setDescription('Filter by item type')
        .addChoices(
          { name: 'Suggestions', value: 'suggestion' },
          { name: 'Bug Reports', value: 'bug' }
        )
    ),

  async execute(interaction, { db }) {
    const query = interaction.options.getString('query', true);
    const type = interaction.options.getString('type') || null;

    const candidates = db.listItems(interaction.guildId, { type, limit: 250 });
    if (candidates.length === 0) {
      return interaction.reply({
        content: 'No suggestions or bug reports have been submitted yet.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const matches = findSimilarItems(
      { title: query, description: query },
      candidates,
      { threshold: 0.15, limit: 8 }
    );

    if (matches.length === 0) {
      return interaction.reply({
        content: `No matching items found for **"${query}"**.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const lines = matches.map(({ item, score }) => {
      const statusInfo = STATUSES[item.status] || STATUSES.open;
      const icon = item.type === 'bug' ? '🐛' : '💡';
      const link = itemJumpUrl(item);
      const titleText = link
        ? `[#${item.issue_number} ${item.title}](${link})`
        : `#${item.issue_number} ${item.title}`;
      return `${icon} ${titleText} — ${statusInfo.emoji} ${statusInfo.label} • ▲ ${item.upvotes} (${Math.round(score * 100)}% match)`;
    });

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`Search Results for "${query}"`.slice(0, 256))
      .setDescription(lines.join('\n'));

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
