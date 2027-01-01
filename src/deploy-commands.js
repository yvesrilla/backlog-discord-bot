const { REST, Routes } = require('discord.js');
const { clientId, guildId, token } = require('./config');
const { commandModules } = require('./commands');

async function deploy() {
  if (!token || !clientId) {
    console.error('Missing DISCORD_TOKEN or DISCORD_CLIENT_ID in environment.');
    process.exit(1);
  }

  const commands = commandModules.map((cmd) => cmd.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(token);

  if (guildId) {
    console.log(`Registering ${commands.length} guild commands to ${guildId}...`);
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
    console.log('Successfully registered guild commands.');
  } else {
    console.log(`Registering ${commands.length} global commands...`);
    await rest.put(Routes.applicationCommands(clientId), { body: commands });
    console.log('Successfully registered global commands (may take up to 1 hour to propagate).');
  }
}

deploy().catch((err) => {
  console.error('Failed to deploy commands:', err);
  process.exit(1);
});
