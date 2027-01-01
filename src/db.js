const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

class TriageDatabase {
  constructor(dbPath = './data/triage.sqlite') {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS guild_configs (
        guild_id TEXT PRIMARY KEY,
        suggestions_channel_id TEXT,
        bugs_channel_id TEXT,
        triage_log_channel_id TEXT,
        triage_role_id TEXT,
        auto_thread INTEGER NOT NULL DEFAULT 1,
        dm_notifications INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        issue_number INTEGER NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('suggestion', 'bug')),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        extra TEXT,
        severity TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        status_note TEXT,
        duplicate_of_issue INTEGER,
        author_id TEXT NOT NULL,
        channel_id TEXT,
        message_id TEXT,
        thread_id TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
        UNIQUE (guild_id, issue_number)
      );

      CREATE INDEX IF NOT EXISTS idx_items_guild_type_status
        ON items (guild_id, type, status);

      CREATE TABLE IF NOT EXISTS votes (
        item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        value INTEGER NOT NULL CHECK (value IN (-1, 1)),
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        PRIMARY KEY (item_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS subscriptions (
        item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        PRIMARY KEY (item_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS pending_submissions (
        token TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('suggestion', 'bug')),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        extra TEXT,
        severity TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
    `);
  }

  close() {
    this.db.close();
  }

  getGuildConfig(guildId) {
    return this.db
      .prepare('SELECT * FROM guild_configs WHERE guild_id = ?')
      .get(guildId) || null;
  }

  upsertGuildConfig(guildId, patch) {
    const existing = this.getGuildConfig(guildId);
    const merged = {
      guild_id: guildId,
      suggestions_channel_id:
        patch.suggestions_channel_id !== undefined
          ? patch.suggestions_channel_id
          : existing?.suggestions_channel_id ?? null,
      bugs_channel_id:
        patch.bugs_channel_id !== undefined
          ? patch.bugs_channel_id
          : existing?.bugs_channel_id ?? null,
      triage_log_channel_id:
        patch.triage_log_channel_id !== undefined
          ? patch.triage_log_channel_id
          : existing?.triage_log_channel_id ?? null,
      triage_role_id:
        patch.triage_role_id !== undefined
          ? patch.triage_role_id
          : existing?.triage_role_id ?? null,
      auto_thread:
        patch.auto_thread !== undefined
          ? Number(Boolean(patch.auto_thread))
          : existing?.auto_thread ?? 1,
      dm_notifications:
        patch.dm_notifications !== undefined
          ? Number(Boolean(patch.dm_notifications))
          : existing?.dm_notifications ?? 1,
    };

    this.db
      .prepare(
        `INSERT INTO guild_configs (
          guild_id, suggestions_channel_id, bugs_channel_id,
          triage_log_channel_id, triage_role_id, auto_thread, dm_notifications, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, unixepoch())
        ON CONFLICT(guild_id) DO UPDATE SET
          suggestions_channel_id = excluded.suggestions_channel_id,
          bugs_channel_id = excluded.bugs_channel_id,
          triage_log_channel_id = excluded.triage_log_channel_id,
          triage_role_id = excluded.triage_role_id,
          auto_thread = excluded.auto_thread,
          dm_notifications = excluded.dm_notifications,
          updated_at = unixepoch()`
      )
      .run(
        merged.guild_id,
        merged.suggestions_channel_id,
        merged.bugs_channel_id,
        merged.triage_log_channel_id,
        merged.triage_role_id,
        merged.auto_thread,
        merged.dm_notifications
      );

    return this.getGuildConfig(guildId);
  }

  nextIssueNumber(guildId) {
    const row = this.db
      .prepare('SELECT COALESCE(MAX(issue_number), 0) AS max_num FROM items WHERE guild_id = ?')
      .get(guildId);
    return (row?.max_num || 0) + 1;
  }

  createItem({
    guildId,
    type,
    title,
    description,
    extra = null,
    severity = null,
    authorId,
    channelId = null,
    messageId = null,
    threadId = null,
  }) {
    const issueNumber = this.nextIssueNumber(guildId);
    const info = this.db
      .prepare(
        `INSERT INTO items (
          guild_id, issue_number, type, title, description, extra, severity,
          author_id, channel_id, message_id, thread_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        guildId,
        issueNumber,
        type,
        title,
        description,
        extra,
        severity,
        authorId,
        channelId,
        messageId,
        threadId
      );

    const itemId = Number(info.lastInsertRowid);
    // Author automatically upvotes and subscribes to updates on their own report.
    this.db
      .prepare('INSERT OR IGNORE INTO votes (item_id, user_id, value) VALUES (?, ?, 1)')
      .run(itemId, authorId);
    this.db
      .prepare('INSERT OR IGNORE INTO subscriptions (item_id, user_id) VALUES (?, ?)')
      .run(itemId, authorId);

    return this.getItemById(itemId);
  }

  attachMessageRefs(itemId, { channelId, messageId, threadId = null }) {
    this.db
      .prepare(
        `UPDATE items
         SET channel_id = ?, message_id = ?, thread_id = COALESCE(?, thread_id), updated_at = unixepoch()
         WHERE id = ?`
      )
      .run(channelId, messageId, threadId, itemId);
    return this.getItemById(itemId);
  }

  getItemById(itemId) {
    const row = this.db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
    return row ? this.hydrateItem(row) : null;
  }

  getItemByIssue(guildId, issueNumber) {
    const row = this.db
      .prepare('SELECT * FROM items WHERE guild_id = ? AND issue_number = ?')
      .get(guildId, issueNumber);
    return row ? this.hydrateItem(row) : null;
  }

  hydrateItem(row) {
    const counts = this.db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0) AS upvotes,
          COALESCE(SUM(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0) AS downvotes
         FROM votes WHERE item_id = ?`
      )
      .get(row.id);
    const subRow = this.db
      .prepare('SELECT COUNT(*) AS sub_count FROM subscriptions WHERE item_id = ?')
      .get(row.id);

    return {
      ...row,
      upvotes: counts?.upvotes || 0,
      downvotes: counts?.downvotes || 0,
      score: (counts?.upvotes || 0) - (counts?.downvotes || 0),
      subscribers: subRow?.sub_count || 0,
    };
  }

  listItems(guildId, { type = null, statuses = null, limit = 100 } = {}) {
    const clauses = ['guild_id = ?'];
    const params = [guildId];

    if (type) {
      clauses.push('type = ?');
      params.push(type);
    }

    if (Array.isArray(statuses) && statuses.length > 0) {
      clauses.push(`status IN (${statuses.map(() => '?').join(', ')})`);
      params.push(...statuses);
    }

    params.push(limit);
    const rows = this.db
      .prepare(
        `SELECT * FROM items
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(...params);

    return rows.map((row) => this.hydrateItem(row));
  }

  getTopItems(guildId, { type = null, status = null, limit = 10 } = {}) {
    const clauses = ['i.guild_id = ?'];
    const params = [guildId];

    if (type) {
      clauses.push('i.type = ?');
      params.push(type);
    }

    if (status) {
      clauses.push('i.status = ?');
      params.push(status);
    } else {
      clauses.push("i.status NOT IN ('duplicate', 'wont_fix')");
    }

    params.push(limit);
    const rows = this.db
      .prepare(
        `SELECT i.*,
          COALESCE(SUM(v.value), 0) AS net_score
         FROM items i
         LEFT JOIN votes v ON v.item_id = i.id
         WHERE ${clauses.join(' AND ')}
         GROUP BY i.id
         ORDER BY net_score DESC, i.created_at DESC
         LIMIT ?`
      )
      .all(...params);

    return rows.map((row) => this.hydrateItem(row));
  }

  toggleVote(itemId, userId, value) {
    const existing = this.db
      .prepare('SELECT value FROM votes WHERE item_id = ? AND user_id = ?')
      .get(itemId, userId);

    let action;
    if (existing && existing.value === value) {
      this.db
        .prepare('DELETE FROM votes WHERE item_id = ? AND user_id = ?')
        .run(itemId, userId);
      action = 'removed';
    } else if (existing) {
      this.db
        .prepare('UPDATE votes SET value = ?, created_at = unixepoch() WHERE item_id = ? AND user_id = ?')
        .run(value, itemId, userId);
      action = 'switched';
    } else {
      this.db
        .prepare('INSERT INTO votes (item_id, user_id, value) VALUES (?, ?, ?)')
        .run(itemId, userId, value);
      action = 'added';
    }

    return { action, item: this.getItemById(itemId) };
  }

  ensureUpvote(itemId, userId) {
    const existing = this.db
      .prepare('SELECT value FROM votes WHERE item_id = ? AND user_id = ?')
      .get(itemId, userId);

    if (!existing) {
      this.db
        .prepare('INSERT INTO votes (item_id, user_id, value) VALUES (?, ?, 1)')
        .run(itemId, userId);
    } else if (existing.value !== 1) {
      this.db
        .prepare('UPDATE votes SET value = 1 WHERE item_id = ? AND user_id = ?')
        .run(itemId, userId);
    }

    this.db
      .prepare('INSERT OR IGNORE INTO subscriptions (item_id, user_id) VALUES (?, ?)')
      .run(itemId, userId);

    return this.getItemById(itemId);
  }

  toggleSubscription(itemId, userId) {
    const existing = this.db
      .prepare('SELECT 1 FROM subscriptions WHERE item_id = ? AND user_id = ?')
      .get(itemId, userId);

    let subscribed;
    if (existing) {
      this.db
        .prepare('DELETE FROM subscriptions WHERE item_id = ? AND user_id = ?')
        .run(itemId, userId);
      subscribed = false;
    } else {
      this.db
        .prepare('INSERT INTO subscriptions (item_id, user_id) VALUES (?, ?)')
        .run(itemId, userId);
      subscribed = true;
    }

    return { subscribed, item: this.getItemById(itemId) };
  }

  getSubscribers(itemId) {
    return this.db
      .prepare('SELECT user_id FROM subscriptions WHERE item_id = ?')
      .all(itemId)
      .map((r) => r.user_id);
  }

  updateStatus(guildId, issueNumber, { status, note = null, duplicateOfIssue = null }) {
    this.db
      .prepare(
        `UPDATE items
         SET status = ?,
             status_note = COALESCE(?, status_note),
             duplicate_of_issue = COALESCE(?, duplicate_of_issue),
             updated_at = unixepoch()
         WHERE guild_id = ? AND issue_number = ?`
      )
      .run(status, note, duplicateOfIssue, guildId, issueNumber);

    return this.getItemByIssue(guildId, issueNumber);
  }

  markDuplicateAndMerge(guildId, duplicateIssueNumber, canonicalIssueNumber) {
    const dup = this.getItemByIssue(guildId, duplicateIssueNumber);
    const canonical = this.getItemByIssue(guildId, canonicalIssueNumber);
    if (!dup || !canonical) return null;

    // Merge positive votes and subscriptions onto the canonical issue
    this.db
      .prepare(
        `INSERT OR IGNORE INTO votes (item_id, user_id, value)
         SELECT ?, user_id, 1 FROM votes WHERE item_id = ? AND value = 1`
      )
      .run(canonical.id, dup.id);

    this.db
      .prepare(
        `INSERT OR IGNORE INTO subscriptions (item_id, user_id)
         SELECT ?, user_id FROM subscriptions WHERE item_id = ?`
      )
      .run(canonical.id, dup.id);

    this.db
      .prepare(
        `UPDATE items
         SET status = 'duplicate',
             duplicate_of_issue = ?,
             status_note = ?,
             updated_at = unixepoch()
         WHERE id = ?`
      )
      .run(canonicalIssueNumber, `Merged into #${canonicalIssueNumber}`, dup.id);

    return {
      duplicate: this.getItemById(dup.id),
      canonical: this.getItemById(canonical.id),
    };
  }

  savePendingSubmission(submission) {
    // Purge stale entries older than 30 minutes
    this.db
      .prepare('DELETE FROM pending_submissions WHERE created_at < unixepoch() - 1800')
      .run();

    this.db
      .prepare(
        `INSERT INTO pending_submissions (
          token, guild_id, author_id, type, title, description, extra, severity
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        submission.token,
        submission.guildId,
        submission.authorId,
        submission.type,
        submission.title,
        submission.description,
        submission.extra || null,
        submission.severity || null
      );
  }

  consumePendingSubmission(token, authorId) {
    const row = this.db
      .prepare('SELECT * FROM pending_submissions WHERE token = ? AND author_id = ?')
      .get(token, authorId);
    if (!row) return null;
    this.db.prepare('DELETE FROM pending_submissions WHERE token = ?').run(token);
    return row;
  }
}

module.exports = { TriageDatabase };
