const { Collection } = require('discord.js');

const commandModules = [
  require('./setup'),
  require('./settings'),
  require('./suggest'),
  require('./bug'),
  require('./triage'),
  require('./duplicate'),
  require('./search'),
  require('./top'),
  require('./help'),
  require('./botbug'),
  require('./invite'),
  require('./ping'),
];

function loadCommands() {
  const collection = new Collection();
  for (const mod of commandModules) {
    collection.set(mod.data.name, mod);
  }
  return collection;
}

module.exports = { loadCommands, commandModules };
