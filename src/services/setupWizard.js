const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
} = require('discord.js');

const SESSION_TTL_MS = 15 * 60 * 1000;
const sessions = new Map();

const TOTAL_STEPS = 7;

function sessionKey(guildId, userId) {
  return `${guildId}:${userId}`;
}

function getSession(guildId, userId) {
  const key = sessionKey(guildId, userId);
  const entry = sessions.get(key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > SESSION_TTL_MS) {
    sessions.delete(key);
    return null;
  }
  return entry;
}

function createSession(guildId, userId, existingConfig) {
  const state = {
    step: 1,
    suggestions_channel_id: existingConfig?.suggestions_channel_id ?? null,
    bugs_channel_id: existingConfig?.bugs_channel_id ?? null,
    submission_log_channel_id: existingConfig?.submission_log_channel_id ?? null,
    triage_channel_id: existingConfig?.triage_channel_id ?? null,
    triage_log_channel_id: existingConfig?.triage_log_channel_id ?? null,
    triage_role_id: existingConfig?.triage_role_id ?? null,
    auto_thread: existingConfig ? Boolean(existingConfig.auto_thread) : true,
    dm_notifications: existingConfig ? Boolean(existingConfig.dm_notifications) : true,
    updatedAt: Date.now(),
  };
  sessions.set(sessionKey(guildId, userId), state);
  return state;
}

function formatSummary(state) {
  return [
    `• **Suggestions Channel:** ${state.suggestions_channel_id ? `<#${state.suggestions_channel_id}>` : 'Not set'}`,
    `• **Bug Reports Channel:** ${state.bugs_channel_id ? `<#${state.bugs_channel_id}>` : 'Not set'}`,
    `• **Submission Log Channel:** ${state.submission_log_channel_id ? `<#${state.submission_log_channel_id}>` : 'Not set'}`,
    `• **Staff Triage Channel:** ${state.triage_channel_id ? `<#${state.triage_channel_id}>` : 'Not set'}`,
    `• **Triage Log Channel:** ${state.triage_log_channel_id ? `<#${state.triage_log_channel_id}>` : 'Not set'}`,
    `• **Triage Staff Role:** ${state.triage_role_id ? `<@&${state.triage_role_id}>` : 'Administrators only'}`,
    `• **Auto-Thread:** ${state.auto_thread ? 'Enabled' : 'Disabled'}`,
    `• **DM Notifications:** ${state.dm_notifications ? 'Enabled' : 'Disabled'}`,
  ].join('\n');
}

function buildNavRow(step, { skipLabel = 'Skip', showSkip = true, showSave = false } = {}) {
  const row = new ActionRowBuilder();

  if (step > 1) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('setup:back')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
    );
  }

  if (showSkip) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('setup:skip')
        .setLabel(skipLabel)
        .setStyle(ButtonStyle.Secondary)
    );
  }

  if (showSave) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('setup:save')
        .setLabel('Save Setup')
        .setStyle(ButtonStyle.Success)
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId('setup:cancel')
      .setLabel('Cancel')
      .setStyle(ButtonStyle.Danger)
  );

  return row;
}

function buildStepPayload(state, warning = null) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setFooter({ text: `Step ${state.step} of ${TOTAL_STEPS} • Session expires after 15 minutes` });

  const components = [];

  if (state.step === 1) {
    embed
      .setTitle('Backlog Setup - Step 1: Suggestions Channel')
      .setDescription(
        'Select a Text, Forum, or Announcement channel where `/suggest` posts will be published.\n\n' +
          `Current selection: ${state.suggestions_channel_id ? `<#${state.suggestions_channel_id}>` : 'None'}`
      );

    const select = new ChannelSelectMenuBuilder()
      .setCustomId('setup:select:suggestions_channel_id')
      .setPlaceholder('Choose a suggestions channel...')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildAnnouncement);

    components.push(new ActionRowBuilder().addComponents(select));
    components.push(buildNavRow(1, { skipLabel: state.suggestions_channel_id ? 'Keep & Next' : 'Skip' }));
  } else if (state.step === 2) {
    embed
      .setTitle('Backlog Setup - Step 2: Bug Reports Channel')
      .setDescription(
        'Select a Text, Forum, or Announcement channel where `/bug` reports will be published.\n\n' +
          `Current selection: ${state.bugs_channel_id ? `<#${state.bugs_channel_id}>` : 'None'}`
      );

    const select = new ChannelSelectMenuBuilder()
      .setCustomId('setup:select:bugs_channel_id')
      .setPlaceholder('Choose a bug reports channel...')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildAnnouncement);

    components.push(new ActionRowBuilder().addComponents(select));
    components.push(buildNavRow(2, { skipLabel: state.bugs_channel_id ? 'Keep & Next' : 'Skip' }));
  } else if (state.step === 3) {
    embed
      .setTitle('Backlog Setup - Step 3: Submission Log Channel (Optional)')
      .setDescription(
        'Select a channel where detailed logs are posted whenever a new suggestion or bug report is created, or skip this step.\n\n' +
          `Current selection: ${state.submission_log_channel_id ? `<#${state.submission_log_channel_id}>` : 'None'}`
      );

    const select = new ChannelSelectMenuBuilder()
      .setCustomId('setup:select:submission_log_channel_id')
      .setPlaceholder('Choose a submission log channel (optional)...')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

    components.push(new ActionRowBuilder().addComponents(select));
    components.push(buildNavRow(3, { skipLabel: state.submission_log_channel_id ? 'Keep & Next' : 'Skip' }));
  } else if (state.step === 4) {
    embed
      .setTitle('Backlog Setup - Step 4: Staff Triage Channel (Optional)')
      .setDescription(
        'Select a staff channel where newly created items are sent with interactive triage controls for your triage role, or skip this step.\n\n' +
          `Current selection: ${state.triage_channel_id ? `<#${state.triage_channel_id}>` : 'None'}`
      );

    const select = new ChannelSelectMenuBuilder()
      .setCustomId('setup:select:triage_channel_id')
      .setPlaceholder('Choose a staff triage channel (optional)...')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

    components.push(new ActionRowBuilder().addComponents(select));
    components.push(buildNavRow(4, { skipLabel: state.triage_channel_id ? 'Keep & Next' : 'Skip' }));
  } else if (state.step === 5) {
    embed
      .setTitle('Backlog Setup - Step 5: Triage Log Channel (Optional)')
      .setDescription(
        'Select a channel to log staff `/triage` and `/duplicate` status changes, or skip this step.\n\n' +
          `Current selection: ${state.triage_log_channel_id ? `<#${state.triage_log_channel_id}>` : 'None'}`
      );

    const select = new ChannelSelectMenuBuilder()
      .setCustomId('setup:select:triage_log_channel_id')
      .setPlaceholder('Choose a triage log channel (optional)...')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);

    components.push(new ActionRowBuilder().addComponents(select));
    components.push(buildNavRow(5, { skipLabel: state.triage_log_channel_id ? 'Keep & Next' : 'Skip' }));
  } else if (state.step === 6) {
    embed
      .setTitle('Backlog Setup - Step 6: Triage Staff Role (Optional)')
      .setDescription(
        'Select a role allowed to triage items (in the triage channel and via `/triage` / `/duplicate`). If skipped, only members with **Administrator** can triage.\n\n' +
          `Current selection: ${state.triage_role_id ? `<@&${state.triage_role_id}>` : 'Administrators only'}`
      );

    const select = new RoleSelectMenuBuilder()
      .setCustomId('setup:select:triage_role_id')
      .setPlaceholder('Choose a staff triage role (optional)...');

    components.push(new ActionRowBuilder().addComponents(select));
    components.push(buildNavRow(6, { skipLabel: state.triage_role_id ? 'Keep & Next' : 'Skip' }));
  } else {
    embed
      .setTitle('Backlog Setup - Step 7: Options & Confirmation')
      .setDescription(
        'Toggle automation preferences below, then click **Save Setup** to apply.\n\n' +
          formatSummary(state)
      );

    const toggleRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('setup:toggle:auto_thread')
        .setLabel(`Auto-Thread: ${state.auto_thread ? 'On' : 'Off'}`)
        .setStyle(state.auto_thread ? ButtonStyle.Primary : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('setup:toggle:dm_notifications')
        .setLabel(`DM Notifications: ${state.dm_notifications ? 'On' : 'Off'}`)
        .setStyle(state.dm_notifications ? ButtonStyle.Primary : ButtonStyle.Secondary)
    );

    components.push(toggleRow);
    components.push(buildNavRow(7, { showSkip: false, showSave: true }));
  }

  if (warning) {
    embed.addFields({ name: 'Action Required', value: warning });
  }

  return { embeds: [embed], components };
}

function startWizard(interaction, db) {
  const existing = db.getGuildConfig(interaction.guildId);
  const state = createSession(interaction.guildId, interaction.user.id, existing);
  return interaction.reply({
    ...buildStepPayload(state),
    flags: MessageFlags.Ephemeral,
  });
}

async function handleSetupInteraction(interaction, { db }) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({
      content: 'You need the **Administrator** permission to configure Backlog.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferUpdate();

  const state = getSession(interaction.guildId, interaction.user.id);
  if (!state) {
    return interaction.editReply({
      content: 'This setup session has expired. Run `/setup` to start a new one.',
      embeds: [],
      components: [],
    });
  }

  state.updatedAt = Date.now();

  if (interaction.isAnySelectMenu()) {
    const field = interaction.customId.split(':')[2];
    const selected = interaction.values?.[0] ?? null;
    if (field && selected) {
      state[field] = selected;
    }
    state.step = Math.min(TOTAL_STEPS, state.step + 1);
    return interaction.editReply(buildStepPayload(state));
  }

  if (interaction.isButton()) {
    const [, action, target] = interaction.customId.split(':');

    if (action === 'cancel') {
      sessions.delete(sessionKey(interaction.guildId, interaction.user.id));
      return interaction.editReply({
        content: 'Setup cancelled. No changes were saved.',
        embeds: [],
        components: [],
      });
    }

    if (action === 'back') {
      state.step = Math.max(1, state.step - 1);
      return interaction.editReply(buildStepPayload(state));
    }

    if (action === 'skip') {
      state.step = Math.min(TOTAL_STEPS, state.step + 1);
      return interaction.editReply(buildStepPayload(state));
    }

    if (action === 'toggle' && (target === 'auto_thread' || target === 'dm_notifications')) {
      state[target] = !state[target];
      return interaction.editReply(buildStepPayload(state));
    }

    if (action === 'save') {
      if (!state.suggestions_channel_id && !state.bugs_channel_id) {
        return interaction.editReply(
          buildStepPayload(
            state,
            'Please set at least a **Suggestions Channel** (Step 1) or a **Bug Reports Channel** (Step 2) before saving.'
          )
        );
      }

      const saved = db.upsertGuildConfig(interaction.guildId, {
        suggestions_channel_id: state.suggestions_channel_id,
        bugs_channel_id: state.bugs_channel_id,
        submission_log_channel_id: state.submission_log_channel_id,
        triage_channel_id: state.triage_channel_id,
        triage_log_channel_id: state.triage_log_channel_id,
        triage_role_id: state.triage_role_id,
        auto_thread: state.auto_thread,
        dm_notifications: state.dm_notifications,
      });

      sessions.delete(sessionKey(interaction.guildId, interaction.user.id));

      const doneEmbed = new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle('Backlog Setup Complete')
        .setDescription(
          `${formatSummary(saved)}\n\n` +
            'Your server is ready! Members can now use `/suggest`, `/bug`, `/search`, and `/top`, or run `/help` at any time.'
        );

      return interaction.editReply({
        content: null,
        embeds: [doneEmbed],
        components: [],
      });
    }
  }
}

module.exports = { startWizard, handleSetupInteraction };
