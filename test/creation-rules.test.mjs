import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repositoryCreationRules as rules} from '../dist/index.js';

test('creation rules accept raw owner, name and description fields without a grant', () => {
    assert.equal(rules.owner('a'.repeat(39)), true);
    for (const login of ['a'.repeat(40), '-org', ' user', undefined]) assert.equal(rules.owner(login), false);
    assert.equal(rules.name('a'.repeat(100)), true);
    assert.equal(rules.name('A-b_c.D'), true);
    for (const name of ['a'.repeat(101), '', '.', '..', '.git', 'project.GIT', ' x', null]) {
        assert.equal(rules.name(name), false);
    }
    assert.equal(rules.description('a'.repeat(350)), true);
    for (const description of ['a'.repeat(351), 'two\nlines', 42]) assert.equal(rules.description(description), false);
});

test('topics preserve order and enforce raw limits before de-duplication', () => {
    const input = Object.freeze(['one', 'a'.repeat(50), 'one', '2-b']);
    assert.deepEqual(rules.topics(input), ['one', 'a'.repeat(50), '2-b']);
    assert.deepEqual(rules.topics([]), []);
    assert.deepEqual(rules.topics(Array(20).fill('a')), ['a']);
    for (const topics of [Array(21).fill('a'), ['a'.repeat(51)], ['-one'], ['A'], ['a_b'], [''], [1], Array(2), null]) {
        assert.equal(rules.topics(topics), null);
    }
});
