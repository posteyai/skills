// antigravity/postey is the package submitted to Google's Antigravity Marketplace.
// It must be a native plugin: Antigravity reads servers from mcp_config.json only.

import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = path.join(ROOT, 'antigravity', 'postey');
const SOURCE = path.join(ROOT, 'claude-directory', 'postey');

const walk = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const p = path.join(dir, e.name);
		return e.isDirectory() ? walk(p) : [p];
	});
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const json = (...p) => JSON.parse(read(...p));

test('ships only markdown, JSON and the logo', () => {
	const other = walk(PACKAGE).filter((f) => !/\.(md|json)$/.test(f));
	assert.deepStrictEqual(other.map((f) => path.relative(PACKAGE, f)), ['assets/icon.png']);
});

test('the manifest has every field the Marketplace asks for', () => {
	const m = json(PACKAGE, 'plugin.json');
	assert.strictEqual(m.$schema, 'https://antigravity.google/schemas/v1/plugin.json');
	for (const key of ['name', 'displayName', 'description', 'version', 'logo', 'author']) assert.ok(m[key], key);
	assert.ok(m.suggestedPrompts.length >= 1 && m.suggestedPrompts.length <= 3);
	assert.ok(fs.existsSync(path.join(PACKAGE, m.logo)));
});

test('connects the hosted server the hub uses', () => {
	const hub = json(ROOT, 'skills', 'postey', '.mcp.json').mcpServers.postey.url;
	assert.deepStrictEqual(json(PACKAGE, 'mcp_config.json').mcpServers, { postey: { serverUrl: hub } });
});

test('the skill is the markdown-only skill with its own version and client name', () => {
	const { version } = json(PACKAGE, 'plugin.json');
	const expected = read(SOURCE, 'skills', 'postey', 'SKILL.md')
		.replace(/^version: .*$/m, `version: ${version}`)
		.replaceAll('Claude', 'Antigravity');
	assert.strictEqual(read(PACKAGE, 'skills', 'postey', 'SKILL.md'), expected);
});

test('the references are byte-identical copies', () => {
	const from = path.join(SOURCE, 'skills', 'postey', 'references');
	const to = path.join(PACKAGE, 'skills', 'postey', 'references');
	const names = (dir) => walk(dir).map((p) => path.relative(dir, p)).sort();
	assert.deepStrictEqual(names(to), names(from));
	for (const name of names(from)) assert.strictEqual(read(to, name), read(from, name), name);
});
