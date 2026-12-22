// hermes/postey is the package the Hermes plugin catalog pins. The catalog's
// admission scan refuses the CLI (own credential store, shell examples), so this
// folder is markdown and JSON only.

import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = path.join(ROOT, 'hermes', 'postey');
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

test('connects the hosted server the hub uses, marked untrusted', () => {
	const hub = json(ROOT, 'skills', 'postey', '.mcp.json').mcpServers.postey.url;
	assert.deepStrictEqual(json(PACKAGE, 'mcp.json').mcpServers, {
		postey: { type: 'streamable-http', url: hub }
	});
	const { servers } = json(PACKAGE, 'plugin.json').extensions['com.nousresearch.hermes'];
	assert.strictEqual(servers.postey.trust, 'untrusted');
});

test('the skill is the markdown-only skill with its own version and client name', () => {
	const { version } = json(PACKAGE, 'plugin.json');
	const expected = read(SOURCE, 'SKILL.md')
		.replace(/^version: .*$/m, `version: ${version}`)
		.replaceAll('Claude', 'Hermes');
	assert.strictEqual(read(PACKAGE, 'skills', 'postey', 'SKILL.md'), expected);
});

test('the references are byte-identical copies', () => {
	const names = (dir) => walk(dir).map((p) => path.relative(dir, p)).sort();
	const from = path.join(SOURCE, 'references');
	const to = path.join(PACKAGE, 'skills', 'postey', 'references');
	assert.deepStrictEqual(names(to), names(from));
	for (const name of names(from)) assert.strictEqual(read(to, name), read(from, name), name);
});
