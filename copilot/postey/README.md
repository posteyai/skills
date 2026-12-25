# Postey for GitHub Copilot

Postey is an AI social media manager. With this plugin, GitHub Copilot can write a post for
each network, check it against that network's rules, save it as a draft, and publish or
schedule it after you approve. It works with X, LinkedIn, Instagram, TikTok, YouTube, Threads,
Bluesky, Facebook and Pinterest.

## What you need

A [Postey account](https://app.postey.ai) with at least one social account connected.
Connecting an AI agent is included in the paid plans and the 7-day free trial. See
[pricing](https://postey.ai/pricing).

## Set up

```
copilot plugin install posteyai/skills:copilot/postey
```

The server uses OAuth, so there is no API key to copy. In a Copilot session, run
`/mcp auth postey` and finish signing in to Postey in your browser.

## What is included

- The hosted Postey MCP server, `https://mcp.postey.ai/mcp`
- One skill, `postey`, with writing guides for each network. It has Copilot show you the final
  text for every network and wait for your yes before anything is published or scheduled

This package is markdown and JSON only. It has no scripts, no hooks and no stored credentials.

## Try it

- Write a launch post for this repo's latest release, one caption each for X and LinkedIn, and
  save them as drafts
- What is scheduled for this week?
- Send my guide by DM to everyone who comments "guide" on my latest Instagram Reel

## Help

- [Postey MCP guide](https://postey.ai/mcp)
- Support: support@postey.ai
- [Privacy policy](https://postey.ai/privacy)

MIT licensed.
