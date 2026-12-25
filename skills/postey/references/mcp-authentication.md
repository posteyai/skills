# MCP Authentication — Credentials, Scopes and Mint Paths

This file is the new home for the auth detail that used to live in the **MCP server's
instruction block** — the scope list, the mint endpoints and the browser-less path
(mcp-northstar N1.4). It loads on demand, so it costs nothing on a request that is not
about authentication.

**It lives in the hub, and only in the hub.** `postey` carries the routing, the accounts,
the write path and the craft layer; the optional packs are add-ons that cannot be
installed without it. So auth is documented once here and every pack reads it. A pack
that documented its own credentials would be a second copy of this file, free to drift.

**Why it had to leave the instruction block, and why it had to land somewhere fetchable.**
The block is delivered on `initialize`, and `initialize` needs a credential — `POST /mcp`
with none answers `401` with a `WWW-Authenticate` header. A client that cannot
authenticate therefore never reads the block at all. The block is the wrong surface for
teaching a client how to get its *first* credential, whatever else it is good for. This
file and [`setup.md`](../../../setup.md) are fetched over plain HTTPS with no Postey
credential, so they are the right one.

**What stayed on the server** and is therefore *not* repeated here: the three credential
headers, permission levels, rate limits and the response envelope. Read those from the
server's instructions.

## Pick by track

[`setup.md`](../../../setup.md) sorts every client into one of three tracks in Step 0, and
the track decides the credential. Do not choose a credential before you know the track.

| Track | Client | Credential | Header |
|---|---|---|---|
| A, local | anything that can open a browser | OAuth 2.1 access token | `Authorization: Bearer <jwt>` |
| B, web | a web client that added Postey as a connector | none of your own — the connector authorized in Step 2B | — |
| C, headless | CI, containers, cron, SDK callers | MCP key, `mk_*` | `X-API-Key: <key>` |

A fourth credential exists and is not a track: an **agent token**, `pat_*`, sent as
`Authorization: Bearer <token>`. Existing installs only. See [Agent tokens](#agent-tokens).

**Track B needs nothing from you.** The connector holds the grant, the host attaches it,
and there is no key to mint, store or ask for. If a web client asks you for a credential,
it is on the wrong track — send it back to Step 2B rather than minting one.

Every mint path below needs an **already-authenticated session**. None of them bootstraps
a client that holds no credential at all. For that client there is exactly one path, and
it is a human one: the user creates an MCP key in a signed-in browser and saves it as a
secret where the client runs. It never goes through the chat.
See [API key](#api-key).

---

## OAuth scopes

The interactive path, track A. Discovery is at
`https://srvr.postey.ai/.well-known/oauth-authorization-server`; the flow is standard
Authorization Code with PKCE, and the token goes back as `Authorization: Bearer <jwt>`.

Trigger your own client's MCP login rather than driving the flow by hand — `claude mcp
login postey`, `codex mcp login postey`, `hermes mcp login postey`. [`setup.md`](../../../setup.md)
Step 3 carries the per-agent commands and the Hermes ordering trap.

Twelve scopes drive the consent screen:

```
post:read          post:edit          post:delete
publishing:read    publishing:edit
scheduling:read    scheduling:edit    scheduling:delete
analytics:read
comments:read      comments:edit      comments:delete
```

These scope strings decide **what the consent screen offers**, not what the grant stores.
A grant issued by the consent bridge always persists the full permission matrix —
resource × verb × account or team — so a grant is narrower than its scope list whenever
the user restricted it to particular accounts. When grants are enforced, an MCP denial
is a `ToolError` with code `PERMISSION_DENIED` inside an HTTP 200 response. Read the tool
error on a real call; do not infer access from the scopes you asked for or HTTP status alone.

**Installed packs do not widen a grant.** The scope list is the server's and is fixed.
Installing `postey-analytics` does not add the analytics scope to a token that was granted
without it. Calls returning `PERMISSION_DENIED` need an auth fix, not another pack install.

---

## API key

An MCP key is the credential for track C — a client that cannot open a browser. It starts
with `mk_`, it never expires, and it works on every plan including the free one. There is
no cap on how many exist: the MCP key type sits outside both the paid API-key entitlement
and the five-key limit that every other key type carries.

**You cannot create one for yourself.** Creating a key needs a signed-in browser. Stop
and give the user these steps.

1. Open <https://app.postey.ai?settings=agents&section=advanced>
2. Choose **New MCP key**
3. Name it, then pick what it may do. **Read only** is enough to connect and read;
   **Publishing** is what a posting agent needs
4. Choose **Create API Key**, then save the key as `POSTEY_API_KEY` in this agent's
   environment or secret store

Send that whole address. `?settings=api` opens Integrations instead, where the
general-purpose API keys live, and those are plan-gated.

Ask them not to paste the key into the chat, where it would stay in the history. You do not
need to see it. The client reads the variable and sends it as the `X-API-Key` header:

```json
{ "headers": { "X-API-Key": "${POSTEY_API_KEY}" } }
```

A client that does not expand variables in its config needs the user to put the value there.

`POST /v1/keys` requires a signed-in browser session. MCP OAuth, agent-token and API-key
callers receive `403`; holding one of those credentials does not authorize key creation.

**The same key authenticates the CLI.** The hub ships `scripts/postey.js`, which reads
`POSTEY_API_KEY` first, then `POSTEY_AUTH_TOKEN`, then a stored OAuth session. Setting
the environment variable covers both surfaces at once; an OAuth-only track A install has
no `POSTEY_API_KEY`, which is why local-file commands fail there until Step 5 sets one.

The plan still decides what a key can *do*. Publishing, scheduling and analytics
are gated one at a time, so a free-plan key connects and reads, then answers `402` on the
call that needs a paid feature. That is a limit on the action, not on the key.

Never write a key into a file a repository tracks. A container or a CI job injects it as
a secret. The store holds it in plain text; if it leaks, revoke it and create another.

---

## Agent tokens

An older headless install may hold an agent token instead, starting with `pat_`, sent as
`Authorization: Bearer <token>`. The app no longer offers these and an MCP key replaces
them, but the server still accepts valid tokens already issued.

Agent-token creation requires a signed-in **browser session**. Both endpoints below
reject MCP OAuth (`mcp_oauth`), agent-token (`agent_token`) and API-key (`api_key`)
callers with `403`:

| Endpoint | Needs | Lifetime |
|---|---|---|
| `POST /v1/auth/mcp/agent-tokens` | a signed-in browser session and an existing grant of the caller's from browser consent | 90 days |
| `POST /v1/auth/mcp/self-issued-agents` | a signed-in browser session — it creates the grant too | does not expire |

A headless client cannot use its agent token or MCP OAuth grant to mint a replacement.
If its token expires or is revoked, follow [API key](#api-key): the user creates an MCP
key in the signed-in app and saves it for the client, as [`setup.md`](../../../setup.md) Step 3 says.

Both tokens inherit their grant's scopes and die when that grant is revoked. Revoking the
grant kills every key under it.

A 90-day token fails as `401` when it lapses, which reads as a broken setup rather than
an expiry. Prefer an MCP key.

---

## Three rules that bind every credential

1. Never print a credential back to the user, and never write one anywhere except the
   config file [`setup.md`](../../../setup.md) names for your client.
2. Never read one out of a config file, a keychain or a process environment in order to
   call Postey yourself. The client sends it. You do not handle it.
3. Never call the REST API at `srvr.postey.ai/v1` to check whether auth works. It is a
   different surface, and a result from it says nothing about whether MCP works.
