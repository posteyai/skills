# Skills Registry

Index of all skills in this repository.

> External distribution — where Postey is registered so agents can find it — is tracked in
> [`DISTRIBUTION.md`](../DISTRIBUTION.md), not here.

| Skill | Description | Status | Version |
|-------|-------------|--------|---------|
| [postey](postey/) | The hub: routing, accounts, platform truth and the shared craft layer | stable | 3.4.1 |
| [postey-ideas](postey-ideas/) | Content-ideation flows: trends to posts, idea to posts. Requires `postey` | stable | 1.0.1 |
| [postey-video](postey-video/) | Transcribe a video and cross-post it. Requires `postey` | stable | 1.1.1 |
| [postey-voice](postey-voice/) | Learn the user's voice from published posts and draft verdicts. Requires `postey` | stable | 1.2.1 |
| [postey-engagement](postey-engagement/) | Comment triage, replies and a read-only view of running automations. Requires `postey` | stable | 2.0.1 |
| [postey-analytics](postey-analytics/) | Performance reading and content recommendations. Requires `postey` | stable | 1.0.2 |
| [postey-ops](postey-ops/) | Publish-status checks, failure triage and queue health. Requires `postey` | stable | 1.1.0 |
| [postey-teams](postey-teams/) | Review workflow, internal comments and share links. Requires `postey` | stable | 1.0.2 |

## Adding a New Skill

1. Copy `../templates/skill/` to `<skill-name>/`
2. Rename `<skill-name>/SKILL.template.md` to `SKILL.md`, then fill in its frontmatter and body
3. Add a plugin entry to `../../.claude-plugin/marketplace.json` with `"strict": false` and `"dependencies": ["postey"]`. The entry is the plugin manifest; the skill folder gets no `.claude-plugin/` (ClawHub refuses one)
4. Run `claude plugin validate --strict .` from the repo root
5. Add a row to this table
6. Write tests in `../../tests/<skill-name>-cli.test.js`
