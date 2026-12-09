# Brand Teardown

A visitor drops their website and gets one brutally honest note on the biggest problem with their brand. Every teardown is saved as a lead. Runs as a Cloudflare Worker.

**Built:** URL in, free note out. Lead storage, contact details pulled from the site, optional visitor email, and a back office for working the leads.

**Not built yet:** the shareable report card, Stripe and the full teardown, automated outreach.

## Run it

```
cd teardown
npm install
cp .dev.vars.example .dev.vars    # then paste a Claude API key and admin logins into it
npm run dev                       # open the printed address
```

## Put it live

The database and the cache already exist in the Cloudflare account and are wired up in `wrangler.jsonc`. Two secrets and a deploy are left:

```
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put ADMIN_USERS           # type: ned:a-long-password,brian:another-long-password
npm run deploy
```

It goes live at `ihatemybrand.com/teardown`, with the free link pages at `ihatemybrand.com/links`. The rest of the domain stays with the main site.

## Back office

Open `/teardown/admin` and sign in with your name and your own password from `ADMIN_USERS`. Passwords can't contain a comma.

What it does:

- **Numbers at the top:** teardowns today, last 7 days, all time, how many you can reach, how many left their own email, how many you've won.
- **Work each lead:** set a stage (New, Contacted, Replied, Won, Not a fit, Do not contact), assign it to Ned or Brian, and keep notes. Every change is stamped with who made it.
- **Email them:** opens your own mail app with a draft built from their note, with an opt-out line. Nothing is sent by the system. Clicking it moves a New lead to Contacted.
- **Find things:** tabs per stage, search by site, email or note, and a "only leads we can reach" filter.
- **Download CSV:** exports whatever the current filter shows.
- **Open any teardown in full:** click its headline to see the screenshot, the quotes from their site, the whole note laid out as the visitor saw it, and the contacts, with the pipeline controls beside it.
- **Run a test teardown:** a box at the top of the Leads tab. Skips the daily limit, stays out of your numbers and the CSV, and is filed under the Tests tab.
- **Delete:** removes a lead for good, for when someone asks you to. Tick several rows to delete them together.
- **Lead score and AI read:** every lead gets a private analysis after the visitor has their note: what the business is, how real it looks out of 10, how strong the brand is out of 10, which package to pitch, and a drafted outreach email. The lead score (0 to 100) adds those to how reachable they are, and the lead page shows the sum.
- **Outreach draft:** on each lead, editable, signed with whoever is signed in. "Open in my email" opens it in your own mail app. Nothing is sent by the system.
- **Activity trail:** every lead keeps a dated history: teardown run, score, alert sent, email left, stage and owner changes, notes, replies. Add your own lines, or click "They replied".
- **Follow-ups:** set a date on a lead. The "Follow-ups due" tab shows what's due today or overdue.
- **Lead alerts:** set the addresses under "Lead alerts" on the Leads tab. An email goes out when a teardown is run and again if the visitor leaves their email. On the free Cloudflare plan the addresses must be verified destination addresses in Email Routing. "Send a test alert" checks it.
- **Funnel:** teardowns, reachable, contacted, replied, won, with percentages.
- **Email logging (needs one Cloudflare rule):** route an address such as `log@ihatemybrand.com` to this Worker in Email Routing. BCC it on outreach and the lead's trail records the email and moves New to Contacted. Mail from a lead's address records a reply. Only sender, recipients and subject are read.
- **Teardown controls:** pause new teardowns (stops all audit spending) and set how many free teardowns one visitor gets per day.
- **Auditor prompt** (its own tab): edit what the AI is told before it reads a site. Every save is a numbered version you can go back to, and "Try it before you save" runs a draft on a real site without saving or creating a lead. A saved change applies to the next teardown. The answer format and the never-invent rule are locked and added after your text.

Each teardown saves:

- the website they typed, where it ended up, and when
- the note they were shown (problem, why, fix)
- emails and phone numbers the site itself publishes (mailto and tel links, visible text, structured data, and one look at the contact page), plus the contact page link and social profiles
- the visitor's own email, if they leave it under the note
- the visitor's country

Sites that failed (down, blocking bots, empty) are saved too, with the reason and no note. Contact details are never sent back to the visitor's browser.

For an automated outreach system, read the same table (`teardowns` in the D1 database) or pull the CSV. Skip any row whose `stage` is `do_not_contact`.

**Before automating outreach, know this:** the person who typed a website is not always its owner, and nobody on this list has asked to hear from you unless `visitor_email` is filled. Cold email to a business address is generally allowed in the US if it is honest and has a working opt-out. Automated texts and calls to scraped numbers are a different matter and usually need consent. Check with a lawyer before turning on anything automatic.

## Free link pages (/links)

A free link-in-bio builder at `ihatemybrand.com/links`, like Linktree. Anyone can build a page and claim an address such as `ihatemybrand.com/links/marlborocoffee`. It's a lead magnet: every page carries a "Free link page by I Hate My Brand" badge that links back to the builder.

- **No accounts.** The first publish hands back a private edit link (`/links/#edit=name.key`). The builder keeps it in that browser, and the person is told to save it. Only a hash of the key is stored. Lose it and only we can help: an optional email is saved on the page for that.
- **Built in:** your own address, live preview, 8 themes plus custom colors, fonts and button styles, photo or logo, 9 social icons, featured link, view and click counts per link, and optional UTM tags on every link.
- **Safe by design:** links can only go to http(s), mailto or tel; the live pages run no scripts at all (strict content security policy); only JPEG/PNG/WebP photos up to about 150 KB; 25 links max; 5 new pages per visitor per day; reserved addresses (admin, teardown, ihatemybrand and others) can't be claimed.
- **Storage:** `link_pages` and `link_clicks` tables in the same D1 database, created on first use. No setup step.
- **Taking a page down** (abuse, impersonation): Cloudflare dashboard > D1 > ihmb-teardown > Console, run `UPDATE link_pages SET disabled = 1 WHERE handle = 'the-name';`. It shows "This page isn't available" and can't be edited or republished.
- **See who's using it:** `SELECT handle, email, views, created_at FROM link_pages ORDER BY created_at DESC;`

Not built yet: a back-office tab for link pages, a report button, a paid tier without the badge or with a custom domain.

## Where things are

| File | Job |
| --- | --- |
| `public/teardown/index.html` | The page. Colors and fonts are the variables at the top of the style block. |
| `src/index.js` | Routes, cache, rate limit, saving leads. |
| `src/safe-fetch.js` | Fetches the visitor's site. Blocks private addresses, caps time and size. |
| `src/extract.js` | Pulls page content for the auditor, and contact details for the lead. |
| `src/audit.js` | The auditor prompt and the Claude API call. |
| `src/analysis.js` | The private AI read on each lead, the package list, and the lead score. |
| `src/followup.js` | Runs the read, scores the lead, writes the trail, sends the alert. |
| `src/notify.js` | Lead alert emails. |
| `src/mail.js` | Logs email copied to the logging address onto the lead's trail. |
| `src/shot.js` | The screenshot shown with each teardown. |
| `src/home.js` | Adds the teardown band, nav links and thumbs logo to the main site's homepage. |
| `src/links.js` | Free link pages: publish, edit, live pages, click counts. |
| `public/links/` | The link page builder (`index.html`) and the renderer shared with the Worker (`render.js`). |
| `src/leads.js` | The leads table and CSV. |
| `src/admin.js` | The back office: sign-in, dashboard, lead actions, settings. |
| `test/` | `npm test`. No network or key needed. |

## Placeholders Brian needs to fill

- Booking or pricing link (`index.html`, the "Have us fix it" button)
- Claude API key, admin logins, database id (above)
- Real font names, if different from the ones matched by eye
- Later phases: price, Stripe keys, sender email

## Known limits

- The screenshot is the top of the page only, at desktop width. The free Cloudflare plan allows about 10 minutes of browser time a day and one screenshot every 10 seconds. Past that, teardowns still run, without a screenshot.
- A quote is only shown if those exact words are on the visitor's page, so some notes show fewer quotes than the auditor wrote.
- Sites that only show content after JavaScript runs come back as "too little content".
- Contact details are only what the site publishes in plain view. Sites that hide them behind forms will show none.
- The rate limit is per IP only.
