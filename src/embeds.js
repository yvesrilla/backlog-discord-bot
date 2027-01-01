const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { SEVERITIES, STATUSES } = require('./config');

function itemJumpUrl(item) {
  if (!item.guild_id || !item.channel_id || !item.message_id) return null;
  return `https://discord.com/channels/${item.guild_id}/${item.channel_id}/${item.message_id}`;
}

function buildItemEmbed(item, authorDisplay = null) {
  const statusInfo = STATUSES[item.status] || STATUSES.open;
  const isBug = item.type === 'bug';
  const typeTag = isBug ? 'Bug Report' : 'Suggestion';

  const embed = new EmbedBuilder()
    .setColor(statusInfo.color)
    .setTitle(`#${item.issue_number} - ${item.title}`.slice(0, 256))
    .setDescription(item.description.slice(0, 4000))
    .addFields(
      {
        name: 'Type',
        value: typeTag,
        inline: true,
      },
      {
        name: 'Status',
        value: statusInfo.label,
        inline: true,
      },
      {
        name: isBug ? 'Confirmations' : 'Score',
        value: isBug
          ? `+${item.upvotes}`
          : `+${item.upvotes} / -${item.downvotes} (Net: ${item.score >= 0 ? `+${item.score}` : item.score})`,
        inline: true,
      }
    )
    .setTimestamp(new Date(item.created_at * 1000));

  if (isBug && item.severity) {
    const sev = SEVERITIES[item.severity.toLowerCase()];
    embed.addFields({
      name: 'Severity',
      value: sev ? sev.label : item.severity,
      inline: true,
    });
  }

  if (item.extra) {
    embed.addFields({
      name: isBug ? 'Steps to Reproduce / Context' : 'Category',
      value: item.extra.slice(0, 1024),
      inline: !isBug,
    });
  }

  if (item.duplicate_of_issue) {
    embed.addFields({
      name: 'Duplicate Of',
      value: `Merged into **#${item.duplicate_of_issue}**`,
      inline: true,
    });
  }

  if (item.status_note) {
    embed.addFields({
      name: 'Staff Note',
      value: item.status_note.slice(0, 1024),
      inline: false,
    });
  }

  const submitterText = authorDisplay ? `${authorDisplay}` : `<@${item.author_id}>`;
  embed.setFooter({
    text: `Submitted by ${submitterText} • ${item.subscribers} subscriber${item.subscribers === 1 ? '' : 's'}`,
  });

  return embed;
}

function buildItemComponents(item) {
  const isBug = item.type === 'bug';
  const isClosed = ['fixed', 'wont_fix', 'duplicate'].includes(item.status);

  const row = new ActionRowBuilder();

  if (isBug) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`vote:up:${item.id}`)
        .setLabel(`Me Too (${item.upvotes})`)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(item.status === 'duplicate')
    );
  } else {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`vote:up:${item.id}`)
        .setLabel(`Upvote (${item.upvotes})`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(item.status === 'duplicate'),
      new ButtonBuilder()
        .setCustomId(`vote:down:${item.id}`)
        .setLabel(`Downvote (${item.downvotes})`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(item.status === 'duplicate')
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId(`sub:toggle:${item.id}`)
      .setLabel(`Notify Me (${item.subscribers})`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed)
  );

  return [row];
}

function buildDuplicatePrompt(matches, pendingToken, type) {
  const noun = type === 'bug' ? 'bug reports' : 'suggestions';
  const lines = matches.map(({ item, score }) => {
    const statusInfo = STATUSES[item.status] || STATUSES.open;
    const pct = Math.round(score * 100);
    const link = itemJumpUrl(item);
    const titleText = link ? `[#${item.issue_number} ${item.title}](${link})` : `#${item.issue_number} ${item.title}`;
    return `• ${titleText} - ${statusInfo.label} • +${item.upvotes} (${pct}% match)`;
  });

  const embed = new EmbedBuilder()
    .setColor(0xf39c12)
    .setTitle(`Possible Duplicate ${type === 'bug' ? 'Bug Report' : 'Suggestion'} Detected`)
    .setDescription(
      `Found similar existing ${noun} in this server:\n\n${lines.join('\n')}\n\n` +
      'You can upvote/subscribe to an existing item instead, or post yours anyway if it is distinct.'
    );

  const row = new ActionRowBuilder();
  for (const { item } of matches.slice(0, 3)) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`dup:upvote:${item.id}:${pendingToken}`)
        .setLabel(`+1 #${item.issue_number}`)
        .setStyle(ButtonStyle.Success)
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId(`dup:post:${pendingToken}`)
      .setLabel('Post Anyway')
      .setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

function buildSubmissionModal(type) {
  if (type === 'bug') {
    return new ModalBuilder()
      .setCustomId('modal:submit:bug')
      .setTitle('Submit a Bug Report')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('title')
            .setLabel('Short Bug Summary')
            .setPlaceholder('e.g., Inventory crashes when equipping dual daggers')
            .setStyle(TextInputStyle.Short)
            .setMinLength(4)
            .setMaxLength(120)
            .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('description')
            .setLabel('What happened vs. what you expected?')
            .setPlaceholder('Describe the bug clearly so staff can understand and reproduce it.')
            .setStyle(TextInputStyle.Paragraph)
            .setMinLength(10)
            .setMaxLength(2000)
            .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('extra')
            .setLabel('Steps to Reproduce (optional)')
            .setPlaceholder('1. Open inventory\n2. Equip two daggers\n3. Game freezes')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(1000)
            .setRequired(false)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('severity')
            .setLabel('Severity: low, medium, high, or critical')
            .setPlaceholder('medium')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(16)
            .setRequired(false)
        )
      );
  }

  return new ModalBuilder()
    .setCustomId('modal:submit:suggestion')
    .setTitle('Submit a Suggestion')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('title')
          .setLabel('Suggestion Title')
          .setPlaceholder('e.g., Add dark mode toggle to server dashboard')
          .setStyle(TextInputStyle.Short)
          .setMinLength(4)
          .setMaxLength(120)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('description')
          .setLabel('Details & Why It Helps')
          .setPlaceholder('Explain what should change and why the community would benefit.')
          .setStyle(TextInputStyle.Paragraph)
          .setMinLength(10)
          .setMaxLength(2000)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('extra')
          .setLabel('Category (optional)')
          .setPlaceholder('e.g., Gameplay, UI/UX, Discord, Balance')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(60)
          .setRequired(false)
      )
    );
}

function buildSubmissionLogEmbed(item, authorDisplay = null) {
  const isBug = item.type === 'bug';
  const statusInfo = STATUSES[item.status] || STATUSES.open;
  const jumpUrl = itemJumpUrl(item);

  const embed = new EmbedBuilder()
    .setColor(statusInfo.color)
    .setTitle(
      `New ${isBug ? 'Bug Report' : 'Suggestion'} Created: #${item.issue_number} - ${item.title}`.slice(0, 256)
    )
    .setDescription(item.description.slice(0, 4000))
    .addFields(
      { name: 'Issue', value: `#${item.issue_number}`, inline: true },
      { name: 'Type', value: isBug ? 'Bug Report' : 'Suggestion', inline: true },
      {
        name: 'Submitted By',
        value: authorDisplay ? `<@${item.author_id}> (${authorDisplay})` : `<@${item.author_id}>`,
        inline: true,
      }
    )
    .setTimestamp(new Date(item.created_at * 1000));

  if (isBug && item.severity) {
    const sev = SEVERITIES[item.severity.toLowerCase()];
    embed.addFields({
      name: 'Severity',
      value: sev ? sev.label : item.severity,
      inline: true,
    });
  }

  if (item.extra) {
    embed.addFields({
      name: isBug ? 'Steps to Reproduce / Context' : 'Category',
      value: item.extra.slice(0, 1024),
      inline: false,
    });
  }

  if (jumpUrl) {
    embed.addFields({
      name: 'Post Link',
      value: `[Jump to #${item.issue_number}](${jumpUrl})`,
      inline: false,
    });
  }

  return embed;
}

function buildTriageCardPayload(item, authorDisplay = null, { triagedById = null } = {}) {
  const isBug = item.type === 'bug';
  const statusInfo = STATUSES[item.status] || STATUSES.open;
  const jumpUrl = itemJumpUrl(item);

  const embed = new EmbedBuilder()
    .setColor(statusInfo.color)
    .setTitle(`Triage #${item.issue_number} - ${item.title}`.slice(0, 256))
    .setDescription(item.description.slice(0, 4000))
    .addFields(
      { name: 'Type', value: isBug ? 'Bug Report' : 'Suggestion', inline: true },
      { name: 'Status', value: statusInfo.label, inline: true },
      {
        name: 'Submitted By',
        value: authorDisplay ? `<@${item.author_id}> (${authorDisplay})` : `<@${item.author_id}>`,
        inline: true,
      }
    )
    .setTimestamp(new Date(item.created_at * 1000));

  if (isBug && item.severity) {
    const sev = SEVERITIES[item.severity.toLowerCase()];
    embed.addFields({
      name: 'Severity',
      value: sev ? sev.label : item.severity,
      inline: true,
    });
  }

  if (item.extra) {
    embed.addFields({
      name: isBug ? 'Steps to Reproduce / Context' : 'Category',
      value: item.extra.slice(0, 1024),
      inline: false,
    });
  }

  if (jumpUrl) {
    embed.addFields({
      name: 'Original Post',
      value: `[Jump to #${item.issue_number}](${jumpUrl})`,
      inline: true,
    });
  }

  if (triagedById) {
    embed.setFooter({ text: `Last triaged by user ID ${triagedById}` });
  }

  const options = Object.entries(STATUSES)
    .filter(([key]) => key !== 'duplicate')
    .map(([value, meta]) => ({
      label: meta.label,
      value,
      default: item.status === value,
    }));

  const select = new StringSelectMenuBuilder()
    .setCustomId(`triage:status:${item.id}`)
    .setPlaceholder('Set triage status...')
    .addOptions(options);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
  };
}

module.exports = {
  itemJumpUrl,
  buildItemEmbed,
  buildItemComponents,
  buildDuplicatePrompt,
  buildSubmissionModal,
  buildSubmissionLogEmbed,
  buildTriageCardPayload,
};
