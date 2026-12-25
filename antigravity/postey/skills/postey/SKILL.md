---
name: postey
version: 1.0.0
description: >
  Run social media with Postey across X, LinkedIn, Instagram, TikTok, YouTube, Threads,
  Bluesky, Facebook and Pinterest, through Postey's hosted MCP server: one caption per
  network, validated and published or scheduled only after the user approves; comment-to-DM
  automations on Instagram and X; comment replies; your own Store page to sell digital products
  and bookings and get paid out; post and Store analytics; teams with roles and permissions for agencies and brands; virality
  review.
when_to_use: >
  Use when the user asks to draft a tweet or thread, post to LinkedIn, write captions for
  several networks, schedule or publish a post, check what is scheduled or published, attach
  an image or video, turn a video into posts, send a DM to everyone who comments on a post,
  reply to comments, set up a Store page and sell a digital product or bookings, check payouts,
  see how posts or the Store performed, or manage social media drafts in Postey.
---

# Postey

Create, schedule and publish social media posts through Postey. Everything
here runs on the Postey MCP server that ships with this plugin. There
is no local script: every read and every write is an MCP tool or resource.

## Before Anything Else

- **The server must be connected.** If no Postey tools are in your session, say so and stop.
  Antigravity asks the user to sign in to Postey the first time a tool is used.
- **The server describes itself.** The `skill-manifest` resource lists every tool, resource, prompt
  and platform it serves. When a tool entry has `superseded_by`, use what it names instead. When a
  resource and a tool serve the same thing, read the resource.
- **Never hardcode a limit.** Character limits, media caps and allowed values live in
  the `platform-limits` resource and the `platforms/{platform}/rules` resource. Read them.

## Hard Rules

1. **Everything stays a draft until the user says publish.** Never call `publish_draft` or
   `schedule_post` without the user's explicit yes in the current turn, after they have seen the
   exact copy for every platform. "Post this now" approves the intent, not text they have not
   seen.
2. **Scheduling counts as publishing.** A scheduled post publishes itself, so it needs the same
   approval.
3. **Every platform gets its own caption.** Never paste one caption across networks. Write each
   one for that platform's format and limits.
4. **Platforms come from the account.** Read the connected platforms from the `accounts` resource.
   Never assume which networks an account has.
5. **Never invent an `account_id`.** Read the accounts and confirm with the user.

## Account Selection

1. Read the `accounts` resource. Call `get_accounts` only if your client cannot read MCP resources.
2. One account: use it. Several: show them and ask which one.
3. Each account carries one key per connected platform (`twitter` for X, otherwise the
   platform's own name). A missing key means that platform is not connected.
4. Pass that `account_id` to every write.

## Create and Publish

1. **Resolve the account** as above.
2. **Get writing guidance**: the `compose-post` prompt, or
   `caption-playbook` and
   `hook-formulas`.
3. **Create the draft** with `create_post`. It returns a `post_id`. Several platforms go in
   **one** call through `additional_platforms`, each with its own hand-written content. One
   `post_id` per topic; never a separate draft per platform for the same content.
4. **Tag it** (see Tagging). Needs ADMIN on the account; skip it with WRITE or PUBLISH only.
5. **Validate** with `validate_post_content`, once per platform, passing `account_id` so the
   account's real limit applies.
6. **Review** with `review_post` when the user wants a virality check. It returns a `job_id` and
   takes 60 to 120 seconds; poll `get_review_status` while `status` is `running`.
7. **Show the user every platform's final copy**, then `publish_draft` or `schedule_post` (ISO
   8601 UTC) only after they say yes.

| User says | Do |
|---|---|
| "Draft a tweet about X" | `create_post` |
| "Post this to X and LinkedIn" | `create_post` with a separate caption for each |
| "What's scheduled?" | `get_posts` with `status=SCHEDULED` |
| "Show my recent posts" | `get_posts` with `status=PUBLISHED` |
| "Schedule this for tomorrow 9am" | Draft, show it, then `schedule_post` after a yes |

Threads: put `---` on its own line to split a post into a thread.

## Updating a Draft

1. `get_posts(account_id, social=<PLATFORM>, status=DRAFT)` to find it.
2. Read the `posts/{post_id}/content/{platform}` resource.
3. `update_post(post_id, ...)` with only the fields you change. Omitted media and settings are
   kept. Pass `media_urls=[]` to remove media.

YouTube and Pinterest need their title field for content updates; the server names it if missing.

## Draft TTL

Offer a TTL; never set one the user did not ask for. When asked for many variants, offer it
before creating the batch, once per session. If there are already many open drafts, suggest
it for the ones they do not need. Apply it only to drafts the user names or a batch the user
asked for, including app-made drafts. There is no standing default.

- MCP `create_post`: optional `expires_in`, such as `"72h"` or `"7d"`, from 1 hour to 30 days.
- MCP `update_post`: `expires_in` sets or replaces the TTL; `keep: true` clears it. These calls
  need only `post_id` and the TTL choice, with no platform or content. Only live DRAFT posts
  can carry a TTL; omitting both leaves the TTL unchanged. MCP content edits do not clear it.
- Results return `auto_trash_at` in UTC. Always tell the user the date from that result and
  that editing in the app keeps the draft. Scheduling, publishing and restoring clear the TTL.

Expiry moves the draft to Trash, where it can be restored for the account's plan window:
Free 3 days, Creator 7 days, Team (Brand) 14 days, Agency 30 days. Tell the user their window.
Trash counts toward storage; always say storage comes back only when Trash is emptied or purged.

For example: "These drafts move to Trash on <date, time UTC>. Editing in the app keeps a draft.
Your Creator plan keeps it in Trash for 7 days. Storage comes back only when Trash is emptied
or purged."

## Repurposing

`convert_post_content` rewrites content for other platforms on the **same** `post_id`. Use it only
when the user asks to convert or adapt a post. For new multi-platform posts, write each caption
yourself. After converting, validate each target and refine it with `update_post`.

## Attaching Media

| You have | Use |
|---|---|
| A public URL | `upload_media(source_type='url')` |
| A small inline file | `upload_media(source_type='base64')` |
| A file on the user's computer | `file_manager()` then `list_files()`: a drag-and-drop upload straight to Postey |

Upload first, take `cdn_url` from the response, then pass it in `contents[].media_urls`. Never
build a media URL by hand, and never ask the user to paste a file's contents.

**A video URL with no caption:** call `transcribe_video`, write each platform's caption from the
transcript (never paste the raw transcript), then `create_post`.

## Tagging

Add 2 to 3 tags after creating a post. Read the `accounts/{account_id}/tags` resource first and reuse
an existing name with its exact casing (`Marketing` and `marketing` are two tags). `add_tag` needs
ADMIN; `remove_tag` undoes a mis-tag.

## Comment-to-DM Automations

`comment_automation` sends a DM, and a public reply, to everyone who comments on one Instagram or
X post, optionally only when the comment has a keyword. Pick the post with `get_posts`; a live
post's `automation` field shows any running one, and `get_automations` lists them all.

- Turning one on for a **live** post DMs real people at once: show the DM text and get the
  user's explicit yes in this turn.
- A draft or scheduled post waits and turns on when it goes live.
- Paid plans only; a Free account gets a `plan_limit` error. Say so, don't retry.

## Comments

`get_platform_comments` reads comments on a published post; `reply_comment` answers one. Draft
the reply and get the user's yes before sending: it posts publicly under their name.
`get_internal_comments` holds the team's review notes on a draft.

## Store

A Store is the account's own page: it sells digital products, bookings and other items, takes
payment, and pays the seller out.

- **Set up in order:** `create_store`, `set_store_country`, `create_store_item`,
  `open_store_payments`, `publish_store`. `create_store` previews the page address first; save it
  only after the user approves that exact address.
- **Design:** `store_designer` opens a live preview; `update_store_design`,
  `update_store_profile` and `update_store_sections` change the draft.
- **Getting paid:** `open_store_payments` connects payouts; `get_store_earnings` and
  `get_store_payouts` show what was earned and paid out.
- **Selling:** `get_store_orders` and `get_store_bookings` list sales. A buyer who lost their
  files can be sent them again.
- `publish_store` makes the page public: it waits for the user's yes, like a post.

## Analytics

- **Posts:** read the `posts/{post_id}/analytics` resource for a published post's performance.
- **Store:** `get_store_analytics` gives views, clicks, conversion, revenue and top items over a
  window (7, 30 or 90 days, or custom). Some plans don't include it; a `plan_limit` error says so.

## Teams

Agencies and brands run Postey as teams: each member has a role, and the role decides what they
may do. `get_teams` and `get_team_info` show the user's teams; the `teams/{team_id}/members` resource
lists members and roles. A write the role doesn't allow fails with a permission error: say which
role it needs, don't retry. `get_internal_comments` shows the team's review notes on a draft.
Teams and roles are set up in the Postey app.

## Ask, Don't Guess

- **Instagram**: ask for `post_type` (feed, reel or story). Never assume feed.
- **TikTok**: confirm the post type.
- **YouTube**: ask for the video title. It is required and is not the caption.
- **Pinterest**: ask for the Pin title, and the destination link if it should link out.

## Automation Guidelines

- No duplicate content across accounts, no unsolicited automated replies, no fake engagement.
- Respect rate limits; the server reports them.

## References

In the `references` folder, loaded when you write captions:

- `caption-playbook`: the rules every caption follows
- `platform-archetypes`: per-platform structure, hashtags, CTAs
- `hook-formulas`: writing the first line
- `post-structures`: post templates by goal
- `thread-and-video-formats`: threads, reels, carousels
- `x-algorithm`: how X ranks posts
- `brand-profile-template`: capturing a brand's voice
