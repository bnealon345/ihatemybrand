# ihatemybrand

Shared brain for **ihatemybrand**, a company founded by Ned Rossi and Brian Nealon. Started 2026-11-09.

This file is read automatically by Claude Code in every session, on every machine, so anything both founders need Claude to know belongs here.

## Who we are
- **Ned** (GitHub: Nerer399) and **Brian** (GitHub: bnealon345), co-founders.
- Contact: hello@ihatemybrand.com

## How we work with Claude
- One shared Claude login for now. Each founder's Claude Code sessions auto-connect to Remote Control, so both can open any live session at https://claude.ai/code and type into it.
- Only one person can host a live session in VS Code; the other follows in the browser. Alternate who hosts.
- Durable knowledge goes in this repo, not in Claude's per-machine memory. If Claude learns something both founders should keep, add it here.

## Repo conventions
- Branch: `main`. Commit directly for now; branches when the codebase grows.
- Commit messages start with the author's name, e.g. `Ned: ...` or `Brian: ...`.
- Keep this file current. Update it when a decision is made.

## The site
- `teardown/` is the `ihmb-teardown` Cloudflare Worker. It answers all of ihatemybrand.com: it layers changes onto the homepage (which comes from the separate static `ihatemybrand` Worker), serves the Brand Teardown, the link pages, the order form, checkout, the guide chatbot and the back office, and passes every other address to the main site.
- Prices and package details live in one file: `teardown/src/packages.js`.
- `teardown/ORDER-FLOW.md` explains the order flow, Stripe setup, passwords and how to deploy.
- Deploy: push to `main`. Cloudflare Workers Builds is connected to this repo (root directory `/teardown`, deploy command `npx wrangler deploy`) and publishes every push within a minute or two. Nobody needs to run a deploy by hand; `teardown/deploy.command` is only a fallback.
- After a push, check the live site: the homepage, a homepage link with something on the end (`/?x=1`), `/teardown/`, `/links`, and an address that should 404.

## Open items
- Define what ihatemybrand does, for whom, and how it makes money.
- Decide on Team plan vs shared login once usage limits start to pinch.
