import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const workflow = read('skills/postey/references/mcp-workflows.md');

function section(doc, heading) {
	const start = doc.indexOf(`## ${heading}\n`);
	assert.notEqual(start, -1, `Missing ${heading} section`);
	const end = doc.indexOf('\n## ', start + 1);
	return doc.slice(start, end === -1 ? undefined : end).replace(/\s+/g, ' ');
}

test('Draft TTL follows draft updates and limits offers to user-approved drafts', () => {
	const ttl = section(workflow, 'Draft TTL');
	assert.match(workflow, /## Updating a Draft[\s\S]*?## Draft TTL[\s\S]*?## Repurposing/);
	assert.match(ttl, /never set one the user did not ask for/i);
	assert.match(ttl, /before creating the batch, once per session/i);
	assert.match(ttl, /many open drafts/i);
	assert.match(ttl, /drafts the user names or a batch the user asked for/i);
});

test('Draft TTL documents set, replace and keep without a content write', () => {
	const ttl = section(workflow, 'Draft TTL');
	for (const term of ['create_post', 'update_post', 'expires_in', '"72h"', '"7d"', 'keep: true']) {
		assert.ok(ttl.includes(term), `Missing ${term}`);
	}
	assert.match(ttl, /1 hour to 30 days/i);
	assert.match(ttl, /no platform or content/i);
	assert.match(ttl, /omitting both leaves the TTL unchanged/i);
});

test('Draft TTL relays the returned date and every consequence', () => {
	const ttl = section(workflow, 'Draft TTL');
	assert.match(ttl, /auto_trash_at.*UTC/);
	assert.match(ttl, /tell the user.*date/i);
	assert.match(ttl, /edit.*in the app.*keeps the draft/i);
	assert.match(ttl, /schedul.*publish.*restor.*clear/i);
	for (const [plan, days] of [['Free', 3], ['Creator', 7], ['Team', 14], ['Agency', 30]]) {
		assert.match(ttl, new RegExp(`${plan}[^0-9]*${days} days`));
	}
	assert.match(ttl, /Trash counts toward storage/i);
	assert.match(ttl, /only when Trash is emptied or purged/i);
});

test('hub points agents to Draft TTL and stays within its line budget', () => {
	const hub = read('skills/postey/SKILL.md');
	assert.match(hub, /\]\(references\/mcp-workflows\.md#draft-ttl\)/);
	assert.ok(hub.trimEnd().split('\n').length <= 500);
});

test('Claude directory mirrors the Draft TTL section', () => {
	assert.equal(
		section(read('claude-directory/postey/skills/postey/SKILL.md'), 'Draft TTL'),
		section(workflow, 'Draft TTL')
	);
});

test('ops explains automatic removal, retention and storage without assuming a restore', () => {
	const recovery = section(read('skills/postey-ops/SKILL.md'), 'Recovering a deleted post');
	assert.match(recovery, /system:ttl/);
	assert.match(recovery, /Auto-removed/);
	assert.match(recovery, /restor.*clear.*TTL/i);
	assert.match(recovery, /Free[^0-9]*3 days.*Creator[^0-9]*7 days.*Team[^0-9]*14 days.*Agency[^0-9]*30 days/);
	assert.match(recovery, /only when Trash is emptied or purged/i);
});
