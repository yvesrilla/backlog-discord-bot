const { ActivityType, Client, Events, GatewayIntentBits, MessageFlags } = require('discord.js');
const config = require('./config');
const { TriageDatabase } = require('./db');
const { loadCommands } = require('./commands');
const { handleInteraction } = require('./handlers/interactions');

async function main() {
  if (!config.token) {
    console.error('Missing DISCORD_TOKEN. Copy .env.example to .env and add your bot token.');
    process.exit(1);
  }

  const db = await TriageDatabase.create(config.dbPath);
  const commands = loadCommands();

  // Only Guilds intent is needed - slash commands, modals, buttons, and forum posts
  // work without any privileged intents!
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  client.once(Events.ClientReady, (readyClient) => {
    readyClient.user.setPresence({
      status: 'online',
      activities: [{ name: '/suggest & /bug', type: ActivityType.Listening }],
    });
    console.log(`Backlog logged in as ${readyClient.user.tag} (${readyClient.guilds.cache.size} guilds)`);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await handleInteraction(interaction, { client, db, commands });
    } catch (err) {
      console.error('Interaction error:', err);
      const replyPayload = {
        content: 'Something went wrong while processing that action.',
        flags: MessageFlags.Ephemeral,
      };
      if (interaction.isRepliable()) {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp(replyPayload).catch(() => { });
        } else {
          await interaction.reply(replyPayload).catch(() => { });
        }
      }
    }
  });

  const shutdown = () => {
    console.log('Shutting down Backlog...');
    db.close();
    client.destroy();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  client.login(config.token);
}

main();
