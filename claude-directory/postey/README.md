# Postey for Claude

Draft, schedule and publish social posts across X, LinkedIn, Instagram, TikTok, YouTube,
Threads, Bluesky, Facebook and Pinterest from Claude, through Postey's hosted MCP server.

- One caption per network, written to that network's real limits
- Validation and an optional virality review before anything goes out
- Comment-to-DM automations on Instagram and X, plus replies to comments
- Your own Store page: sell digital products and bookings and get paid out
- Post and Store analytics: views, clicks, sales and revenue
- Teams for agencies and brands, with roles and permissions
- Nothing publishes or schedules until you approve the exact copy

## What the server's tools can do

The Postey server has 60 tools. Most of them read your accounts, or write drafts and Store
changes that stay unpublished. These ones act in public, send messages, delete things or
touch money and access:

- **Publish:** publish a post now (publish_draft), schedule or reschedule it
  (schedule_post, update_schedule), and make your Store page live (publish_store).
- **Send:** reply in public to a comment on your post (reply_comment); turn on a comment
  automation that sends a DM and a public reply to people who comment on an Instagram or
  X post (comment_automation); email a buyer their order receipt and files again (one
  Store tool, for a buyer who lost the first email).
- **Delete or overwrite:** delete a draft to Trash or permanently (delete_draft); set a
  user-requested draft TTL (create_post, update_post) to move it to Trash later. Trash keeps
  posts for Free 3 days, Creator 7, Team (Brand) 14, Agency 30; older, pre-rollout Trash keeps
  its 30-day window. Trash counts toward storage until emptied or purged.
  Delete a Store item for good (delete_store_item);
  delete a tag (delete_tag); delete Store page sections (update_store_sections); throw away
  unpublished Store changes (discard_store_draft); unschedule a post (unschedule_post);
  overwrite a post's text (update_post, convert_post_content).
- **Money:** no tool pays, charges, refunds or withdraws money, and none takes card or bank
  details. Store tools set prices and put paid items on sale, and buyers pay on your Store
  page. Payout setup and withdrawals open in your browser (open_store_payments). Earnings
  and payouts are read-only; orders can only be archived or restored from view
  (archive_store_orders), which leaves money and buyers' files as they are.
- **Access:** connect or reconnect a social account through a link you open in your browser,
  and Claude never sees the credential (connect_account). No tool adds or removes team
  members or changes anyone's role.

Posts stay drafts until you say publish. Four tools, publish_draft, schedule_post,
delete_draft and reply_comment, are flagged so Claude asks you before every call.

## Example prompts

- Write a launch post for X, LinkedIn and Instagram, one caption each, and schedule it for 9am.
- DM everyone who comments "guide" on my latest Instagram reel.
- Set up a Store and list my ebook for 19 dollars.

## Support

Docs, support and the privacy policy are linked from this plugin's directory listing.
