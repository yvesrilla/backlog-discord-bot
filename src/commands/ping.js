const { EmbedBuilder, MessageFlags, SlashCommandBuilder } = require('discord.js');

function formatUptime(ms) {
  const totalSeconds = Math.max(0, Math.floor((ms || 0) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Check Backlog bot latency, Discord API ping, and uptime'),

  async execute(interaction, { client }) {
    const start = Date.now();
    await interaction.reply({
      content: 'Pinging...',
      flags: MessageFlags.Ephemeral,
    });

    const roundTrip = Math.max(0, Date.now() - start);
    const wsPing = typeof client.ws?.ping === 'number' && client.ws.ping >= 0
      ? `${Math.round(client.ws.ping)}ms`
      : 'N/A';

    const embed = new EmbedBuilder()
      .setColor(0xf97316)
      .setTitle('Pong!')
      .addFields(
        { name: 'Response Time', value: `${roundTrip}ms`, inline: true },
        { name: 'WebSocket Ping', value: wsPing, inline: true },
        { name: 'Uptime', value: formatUptime(client.uptime), inline: true }
      );

    return interaction.editReply({ content: null, embeds: [embed] });
  },
};
