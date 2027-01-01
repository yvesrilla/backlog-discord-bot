const { afterEach, beforeEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { TriageDatabase } = require('../src/db');

describe('TriageDatabase', () => {
  let db;

  beforeEach(async () => {
    db = await TriageDatabase.create(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  it('upserts and reads guild configuration', () => {
    const cfg = db.upsertGuildConfig('guild-1', {
      suggestions_channel_id: 'chan-s',
      bugs_channel_id: 'chan-b',
      auto_thread: true,
    });

    assert.equal(cfg.suggestions_channel_id, 'chan-s');
    assert.equal(cfg.bugs_channel_id, 'chan-b');
    assert.equal(cfg.auto_thread, 1);

    const updated = db.upsertGuildConfig('guild-1', {
      triage_role_id: 'role-mod',
      auto_thread: false,
    });
    assert.equal(updated.suggestions_channel_id, 'chan-s');
    assert.equal(updated.triage_role_id, 'role-mod');
    assert.equal(updated.auto_thread, 0);
  });

  it('increments issue numbers independently per guild', () => {
    const a1 = db.createItem({
      guildId: 'g1',
      type: 'suggestion',
      title: 'Item A1',
      description: 'First suggestion',
      authorId: 'u1',
    });
    const a2 = db.createItem({
      guildId: 'g1',
      type: 'bug',
      title: 'Item A2',
      description: 'First bug',
      authorId: 'u2',
    });
    const b1 = db.createItem({
      guildId: 'g2',
      type: 'bug',
      title: 'Item B1',
      description: 'Other guild bug',
      authorId: 'u3',
    });

    assert.equal(a1.issue_number, 1);
    assert.equal(a2.issue_number, 2);
    assert.equal(b1.issue_number, 1);
    assert.equal(a1.upvotes, 1);
    assert.equal(a1.subscribers, 1);
  });

  it('toggles votes and switches between upvote and downvote', () => {
    const item = db.createItem({
      guildId: 'g1',
      type: 'suggestion',
      title: 'Add guild banks',
      description: 'Shared storage for guilds.',
      authorId: 'u1',
    });

    let res = db.toggleVote(item.id, 'u2', 1);
    assert.equal(res.action, 'added');
    assert.equal(res.item.upvotes, 2);
    assert.equal(res.item.score, 2);

    res = db.toggleVote(item.id, 'u2', -1);
    assert.equal(res.action, 'switched');
    assert.equal(res.item.upvotes, 1);
    assert.equal(res.item.downvotes, 1);
    assert.equal(res.item.score, 0);

    res = db.toggleVote(item.id, 'u2', -1);
    assert.equal(res.action, 'removed');
    assert.equal(res.item.downvotes, 0);
    assert.equal(res.item.score, 1);
  });

  it('merges votes and subscribers when marking duplicates', () => {
    const orig = db.createItem({
      guildId: 'g1',
      type: 'bug',
      title: 'Crash on startup',
      description: 'Crashes right after splash screen',
      authorId: 'u1',
    });
    const dup = db.createItem({
      guildId: 'g1',
      type: 'bug',
      title: 'Game closes on launch',
      description: 'Closes immediately after logo',
      authorId: 'u2',
    });
    db.ensureUpvote(dup.id, 'u3');

    const merged = db.markDuplicateAndMerge('g1', dup.issue_number, orig.issue_number);
    assert.equal(merged.duplicate.status, 'duplicate');
    assert.equal(merged.duplicate.duplicate_of_issue, orig.issue_number);
    // u1 (orig) + u2 (dup author) + u3 (dup voter) = 3
    assert.equal(merged.canonical.upvotes, 3);
    assert.equal(merged.canonical.subscribers, 3);
  });

  it('saves and consumes pending duplicate-check submissions', () => {
    db.savePendingSubmission({
      token: 'abc123',
      guildId: 'g1',
      authorId: 'u1',
      type: 'suggestion',
      title: 'Test',
      description: 'Test description',
    });

    assert.equal(db.consumePendingSubmission('abc123', 'wrong-user'), null);
    const consumed = db.consumePendingSubmission('abc123', 'u1');
    assert.equal(consumed.title, 'Test');
    assert.equal(db.consumePendingSubmission('abc123', 'u1'), null);
  });
});
