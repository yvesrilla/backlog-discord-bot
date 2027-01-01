const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { findSimilarItems, scoreItemSimilarity } = require('../src/similarity');

describe('fuzzy duplicate similarity', () => {
  const existing = [
    {
      issue_number: 1,
      title: 'Inventory crashes when equipping dual daggers',
      description: 'Whenever I equip two daggers at the same time in my inventory, the client freezes and crashes.',
    },
    {
      issue_number: 2,
      title: 'Add dark mode toggle for dashboard',
      description: 'The bright white background hurts my eyes at night, please add a dark theme option.',
    },
    {
      issue_number: 3,
      title: 'Audio cuts out in voice chat after 10 minutes',
      description: 'Voice channel audio stutters and drops completely after about ten minutes.',
    },
  ];

  it('scores paraphrased duplicate bugs above threshold', () => {
    const matches = findSimilarItems(
      {
        title: 'Game crashes equipping two daggers in inventory',
        description: 'Equipping dual daggers freezes the inventory screen.',
      },
      existing,
      { threshold: 0.34, limit: 3 }
    );

    assert.ok(matches.length >= 1);
    assert.equal(matches[0].item.issue_number, 1);
    assert.ok(matches[0].score >= 0.45);
  });

  it('matches contained titles with boost', () => {
    const score = scoreItemSimilarity(
      { title: 'dark mode toggle', description: 'Please add dark mode' },
      existing[1]
    );
    assert.ok(score >= 0.4);
  });

  it('does not falsely match unrelated submissions', () => {
    const matches = findSimilarItems(
      {
        title: 'Support Spanish localization for quest journal',
        description: 'Would love Spanish translations for all main story quests.',
      },
      existing,
      { threshold: 0.34, limit: 3 }
    );

    assert.equal(matches.length, 0);
  });
});
