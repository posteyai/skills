# Postey for Claude

Postey lets Claude draft, schedule and publish social media posts on X, LinkedIn, Instagram, TikTok, YouTube, Threads, Bluesky, Facebook and Pinterest from your Postey account (https://postey.ai).

Write one idea and Claude reshapes it for each network against that network's real limits. Everything stays a draft until you say publish. Scheduling counts as publishing, so Claude asks for an explicit yes before it schedules anything. Every task ends with a share link you can send to a reviewer.

## What's in the plugin

- **Postey MCP server**: the hosted, remote server at `https://mcp.postey.ai/mcp`. You sign in to your Postey account with OAuth in your browser the first time you use it. Nothing is installed locally.
- **`postey` skill** (`SKILL.md` and `references/`): accounts, platform limits, the post lifecycle, and the writing guidance (hooks, captions, post structures) Claude uses to shape each draft.
- **Optional CLI** (`scripts/postey.js`, plain readable Node.js): only used in Claude Code when you ask for something the hosted server can't reach, such as uploading a video or image from your local disk.

Optional packs that build on this plugin: `postey-video`, `postey-ideas`, `postey-ops`, `postey-analytics`, `postey-voice`, `postey-teams` and `postey-engagement`.

## What the server's tools can do

The hosted server has about 60 tools (the exact list depends on the client). Most read your accounts or write drafts and unpublished Store changes. These ones act in public, send messages, delete things or touch money and access:

- **Publish:** publish a post now (`publish_draft`), schedule or reschedule it (`schedule_post`, `update_schedule`), and make your Store page live (`publish_store`).
- **Send:** reply in public to a comment on your post (`reply_comment`); turn on a comment automation that sends a DM and a public reply to people who comment on an Instagram or X post (`comment_automation`); email buyers their receipt and download link again (`resend_download_links`).
- **Delete or overwrite:** delete a draft to the trash (kept for 3 days on Free, 7 on Creator, 14 on Brand and 30 on Agency) or permanently (`delete_draft`); delete a Store item for good (`delete_store_item`); delete a tag (`delete_tag`); delete Store page sections (`update_store_sections`); discard unpublished Store changes (`discard_store_draft`); unschedule a post (`unschedule_post`); overwrite a post's text (`update_post`, `convert_post_content`).
- **Money:** no tool pays, charges, refunds or withdraws money, and none takes card or bank details. Store tools set prices and put paid items on sale; buyers pay on your Store page. Payout setup and withdrawals open in your browser (`open_store_payments`). Earnings and payouts are read-only; orders can only be archived or restored from view (`archive_store_orders`).
- **Access:** connect or reconnect a social account through a link you open in your browser; Claude never sees the credential (`connect_account`). No tool adds or removes team members or changes roles. In Claude Code, `link_cli` pairs the optional CLI with the access this connection already has.

`publish_draft`, `schedule_post`, `delete_draft` and `reply_comment` are flagged so Claude asks you before every call.

## Requirements

- A Postey account (https://app.postey.ai) with at least one social account connected.
- Claude with connectors enabled, or Claude Code.

## Example prompts

- "Draft a post about our launch and show me a version for each of my platforms."
- "What's scheduled this week?"
- "Upload ~/Videos/demo.mp4 as an Instagram Reel draft with a caption."

## What it runs, sends and fetches

- The MCP server and the CLI talk only to Postey's own services: `mcp.postey.ai`, `srvr.postey.ai` (API and sign-in) and `app.postey.ai`.
- The CLI signs in with OAuth: it opens your browser and listens on a localhost callback port. If you set `POSTEY_API_KEY` or `POSTEY_AUTH_TOKEN` in your environment, the CLI sends that Postey credential to `srvr.postey.ai` only.
- For video workflows the CLI can run `ffmpeg`/`ffprobe` locally, if they're installed, to check media and make a cover image.
- No data goes to any other service. The plugin doesn't read your chat history, or any file you haven't asked it to use.

## Privacy and support

- Privacy policy: https://postey.ai/policies/privacy
- Terms: https://postey.ai/policies/terms
- Support: support@postey.ai · https://postey.ai/policies/support

## License

MIT
