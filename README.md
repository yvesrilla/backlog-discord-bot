# Backlog — Discord Suggestion, Feedback & Bug-Triage Bot

A lightweight, paywall-free Discord bot for managing **suggestions**, **feature requests**, and **bug reports** with built-in **fuzzy duplicate detection**, **interactive voting**, **thread/forum support**, and **subscriber notifications**.

## Features

- **Separate Suggestion & Bug Flows (`/suggest`, `/bug`)**: Opens clean Discord modals with title, details, category, reproduction steps, and severity.
- **Built-in Duplicate Detection**: Before posting, scores submissions against existing open items using hybrid token/bigram similarity (zero external API keys). Offers **+1 Existing** or **Post Anyway** buttons.
- **Works with Text & Forum Channels**: Automatically creates discussion threads in text channels or posts directly into Discord Forum channels.
- **Live Voting & Subscriber Alerts**: Members can upvote/downvote, click **Me Too** on bugs, and toggle **Notify Me** to receive DMs and thread updates when staff change an item's status.
- **Staff Triage & Duplicate Merging (`/triage`, `/duplicate`)**: Autocomplete issue lookup, status badges (`Open`, `Under Review`, `Planned`, `In Progress`, `Fixed`, `Won't Fix`), and duplicate merging that carries over votes and subscribers onto the original item.
- **Search & Leaderboards (`/search`, `/top`)**: Fuzzy search across past reports and ranked top-voted open items.
- **No Privileged Intents Required**: Uses only `GatewayIntentBits.Guilds` with slash commands, modals, and buttons.

## Setup

1. **Create a Discord Application**:
   - Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create a New Application.
   - Under **Bot**, click **Reset Token** and copy your bot token.
   - Under **General Information**, copy your **Application ID** (`DISCORD_CLIENT_ID`).
   - Invite the bot to your server via **OAuth2 → URL Generator** with scopes `bot` and `applications.commands`, and permissions:
     - `View Channels`
     - `Send Messages`
     - `Send Messages in Threads`
     - `Create Public Threads`
     - `Embed Links`
     - `Read Message History`

2. **Configure Environment**:
   ```bash
   cp .env.example .env
   ```
   Fill in `DISCORD_TOKEN` and `DISCORD_CLIENT_ID` (plus `DISCORD_GUILD_ID` if you want instant command registration in a test server).

3. **Register Slash Commands & Start the Bot**:
   ```bash
   npm run deploy
   npm start
   ```

4. **Configure Your Server**:
   In Discord, run `/setup config` to pick your `suggestions_channel`, `bugs_channel`, optional `log_channel`, and `triage_role`.

## Testing

```bash
npm test
```
