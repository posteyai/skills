// claude-directory/postey is the plugin submitted to the Claude directory
// (claude.ai/directory/manage). Postey is not a Verified organization there, and
// Anthropic has no way to apply, so the directory refuses a plugin that ships a
// script, an allowed-tools grant beyond Read/Grep/Glob/LS, or frontmatter keys
// outside its list. The hub (skills/postey) ships the CLI and stays everywhere
// else; this folder is the markdown-only build of it, and these tests keep it so.

import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'claude-directory', 'postey');
const HUB = path.join(ROOT, 'skills', 'postey');

const ALLOWED_EXT = new Set(['.md', '.json', '.yaml', '.yml', '.png', '.txt']);
// Keys that passed the directory's frontmatter check on quantplay/skills.
const ALLOWED_FRONTMATTER = new Set(['name', 'version', 'description', 'when_to_use']);

const walk = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const p = path.join(dir, e.name);
		return e.isDirectory() ? walk(p) : [p];
	});
const json = (rel) => JSON.parse(fs.readFileSync(path.join(PLUGIN, rel), 'utf8'));
const rel = (p) => path.relative(PLUGIN, p);

test('ships only file types the directory accepts', () => {
	for (const file of walk(PLUGIN)) {
		assert.ok(ALLOWED_EXT.has(path.extname(file)), `${rel(file)}: not an accepted file type`);
		const head = fs.readFileSync(file).subarray(0, 2).toString();
		assert.notStrictEqual(head, '#!', `${rel(file)}: starts with #!`);
	}
});

test('skill frontmatter uses only accepted keys and grants no tools', () => {
	for (const file of walk(PLUGIN).filter((p) => path.basename(p) === 'SKILL.md')) {
		const front = /^---\n([\s\S]*?)\n---\n/.exec(fs.readFileSync(file, 'utf8'));
		assert.ok(front, `${rel(file)}: no frontmatter`);
		for (const [, key] of front[1].matchAll(/^([A-Za-z_-]+):/gm)) {
			assert.ok(ALLOWED_FRONTMATTER.has(key), `${rel(file)}: frontmatter key '${key}'`);
		}
	}
});

test('connects the same hosted server as the hub, with only accepted fields', () => {
	assert.deepStrictEqual(json('.mcp.json'), JSON.parse(fs.readFileSync(path.join(HUB, '.mcp.json'), 'utf8')));
	for (const server of Object.values(json('.mcp.json').mcpServers)) {
		assert.deepStrictEqual(Object.keys(server).sort(), ['type', 'url']);
	}
});

test('the manifest names the skill folder and an icon that exists', () => {
	const manifest = json('.claude-plugin/plugin.json');
	assert.strictEqual(manifest.name, 'postey');
	assert.ok(fs.existsSync(path.join(PLUGIN, manifest.skills, 'postey', 'SKILL.md')));
	assert.ok(fs.statSync(path.join(PLUGIN, manifest.icon)).size > 0);
});

test('the craft references are byte-identical copies of the hub', () => {
	const dir = path.join(PLUGIN, 'skills', 'postey', 'references');
	for (const name of fs.readdirSync(dir)) {
		assert.ok(
			fs.readFileSync(path.join(dir, name)).equals(fs.readFileSync(path.join(HUB, 'references', name))),
			`references/${name} drifted from skills/postey/references/${name}: copy it again`
		);
	}
});

test('every relative link in the skill resolves inside the plugin', () => {
	for (const file of walk(PLUGIN).filter((p) => p.endsWith('.md'))) {
		for (const [, target] of fs.readFileSync(file, 'utf8').matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
			if (/^[a-z]+:/.test(target)) continue;
			const resolved = path.resolve(path.dirname(file), target);
			assert.ok(resolved.startsWith(PLUGIN) && fs.existsSync(resolved), `${rel(file)}: link ${target}`);
		}
	}
});

// The directory's words check reads these as web addresses or install steps and
// refuses the version for human review. Validate in the submission form does not
// run it; versions 1.0.0-1.0.2 and 1.0.4-1.1.0 were each refused for one of them.
test('plugin text avoids words the directory reads as addresses', () => {
	const refused = [
		[/download/i, 'the word "download", even inside a tool name'],
		[/[a-z][a-z0-9+.-]*:\/\//i, 'a scheme:// address'],
		[/\bwww\./i, 'a www. address'],
		[/\b[\w-]+\.md\b/i, 'a .md file name'],
		[/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'an email address'],
		[/\.mcp\.json/i, 'a settings file name'],
	];
	for (const file of walk(PLUGIN).filter((p) => p.endsWith('.md'))) {
		const text = fs.readFileSync(file, 'utf8');
		for (const [re, what] of refused) assert.ok(!re.test(text), `${rel(file)}: ${what}`);
	}
});

// An update may not move or change any image the live version ships: the directory
// refused v1.1.1 for moving the icon. This is the icon live since v1.0.3.
const LIVE_ICON_SHA256 = 'cd64044b27a8768a11dc44bbe4cd4eb71d97793c29862b6205f4f55788b47aca';

test('the icon stays exactly as the live version ships it', async () => {
	const { createHash } = await import('node:crypto');
	const icon = json('.claude-plugin/plugin.json').icon;
	assert.equal(icon, './assets/icon.png');
	const sha = createHash('sha256').update(fs.readFileSync(path.join(PLUGIN, icon))).digest('hex');
	assert.equal(sha, LIVE_ICON_SHA256);
	const images = walk(PLUGIN).filter((p) => /\.(png|jpe?g|gif|svg|webp|ico|woff2?|ttf|otf)$/i.test(p));
	assert.deepEqual(images.map(rel), ['assets/icon.png']);
});
