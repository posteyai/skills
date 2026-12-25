// copilot/postey is the package GitHub's awesome-copilot marketplace pins. Its
// intake needs an Agent Plugins manifest and mcp.json at the plugin root, and
// caps the description and keywords.

import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = path.join(ROOT, 'copilot', 'postey');
const SOURCE = path.join(ROOT, 'claude-directory', 'postey', 'skills', 'postey');

const walk = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const p = path.join(dir, e.name);
		return e.isDirectory() ? walk(p) : [p];
	});
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const json = (...p) => JSON.parse(read(...p));

test('ships only markdown and JSON', () => {
	for (const file of walk(PACKAGE)) {
		assert.ok(['.md', '.json'].includes(path.extname(file)), path.relative(PACKAGE, file));
	}
});

test('connects the hosted server the hub uses', () => {
	const hub = json(ROOT, 'skills', 'postey', '.mcp.json').mcpServers.postey.url;
	const config = json(PACKAGE, 'mcp.json');
	assert.strictEqual(config.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
	assert.deepStrictEqual(config.mcpServers, { postey: { type: 'streamable-http', url: hub } });
});

test('our own marketplace has no pluginRoot, which Copilot adds to every ./ source', () => {
	assert.strictEqual(json(ROOT, '.claude-plugin', 'marketplace.json').metadata?.pluginRoot, undefined);
});

test('the manifest fits the marketplace limits', () => {
	const manifest = json(PACKAGE, 'plugin.json');
	assert.strictEqual(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
	assert.strictEqual(manifest.name, 'postey');
	assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
	assert.ok(manifest.description.length <= 500, 'description is over 500 characters');
	assert.ok(manifest.keywords.length >= 1 && manifest.keywords.length <= 10, 'keywords must be 1 to 10');
	for (const keyword of manifest.keywords) assert.match(keyword, /^[a-z0-9-]{1,30}$/);
});

test('the skill is the markdown-only skill with its own version and client name', () => {
	const { version } = json(PACKAGE, 'plugin.json');
	const expected = read(SOURCE, 'SKILL.md')
		.replace(/^version: .*$/m, `version: ${version}`)
		.replaceAll('Claude', 'Copilot');
	assert.strictEqual(read(PACKAGE, 'skills', 'postey', 'SKILL.md'), expected);
});

test('the references are byte-identical copies', () => {
	const names = (dir) => walk(dir).map((p) => path.relative(dir, p)).sort();
	const from = path.join(SOURCE, 'references');
	const to = path.join(PACKAGE, 'skills', 'postey', 'references');
	assert.deepStrictEqual(names(to), names(from));
	for (const name of names(from)) assert.strictEqual(read(to, name), read(from, name), name);
});
