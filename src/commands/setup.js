const { PermissionFlagsBits, SlashCommandBuilder } = require('discord.js');
const { startWizard } = require('../services/setupWizard');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Guided step-by-step setup for suggestion and bug-triage channels')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction, { db }) {
    return startWizard(interaction, db);
  },
};
