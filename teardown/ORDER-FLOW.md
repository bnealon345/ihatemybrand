# Order flow, checkout, guide chatbot and back office update for ihmb-teardown

Version 2, Dec 11, 2026. Replaces the Dec 10 zip (adds Stripe checkout and the $1,199 five-page price).
Built against the code that was live in the `ihmb-teardown` Worker on Dec 10, 2026 (last deployed Dec 9).
If the project has changed since then, compare before copying.

## Prices in this build

Logo Fix $249, Brand Kit $349, Ad Pack $299, Content Kit $399, Website $749 (five pages $1,199),
I Hate Everything $1,499. All in `src/packages.js`.

## 1. Deploy the code

This folder is the complete `ihmb-teardown` project: the code that was live on Dec 9, 2026 (GitHub `main`
plus the first link-pages patch) with the order flow added. Nothing needs copying in.

1. Double-click `deploy.command` in this folder, or in Terminal: `cd` here, then `npm install && npx wrangler deploy`.
   The first time, wrangler opens a browser to sign in to Cloudflare. Approve it and the deploy carries on.
2. Check the homepage straight away:
   - each pricing card shows the new price and its button opens the order pop-up
   - the Website card says "5 pages: $1,199"
   - the "Break it down" section sits right after pricing
   - the "Not sure what you need?" button is bottom right
3. Sign in to `/teardown/admin` and check the Orders, Conversations and Settings tabs.

Not included: the second link-pages patch ("photo cards, build it from my site"), because it was not live.
GitHub `main` is behind this folder (it has neither the link pages nor the order flow).

Until step 2 below is done, checkout is off: the form ends with "we'll email your invoice" and
everything else works.

## 2. Turn on checkout (Stripe)

Payment runs on Stripe's hosted checkout page. Card details never touch the Worker.

1. Create (or sign in to) the business's Stripe account and finish its setup so it can take live payments.
2. Do a dry run in Stripe's test mode first:
   - `npx wrangler secret put STRIPE_SECRET_KEY` and paste the TEST secret key (starts `sk_test_`)
   - place an order on the site, pay with Stripe's test card, and confirm the order turns to Paid in the back office
3. In Stripe, add a webhook endpoint:
   - URL: `https://ihatemybrand.com/teardown/api/stripe-webhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`
   - `npx wrangler secret put STRIPE_WEBHOOK_SECRET` and paste that endpoint's signing secret (starts `whsec_`)
4. Go live: repeat `secret put` for both with the LIVE key and the live endpoint's signing secret.
5. In Stripe's settings, switch on emailed receipts for successful payments. The "Paid" page tells the
   client a receipt is coming, and the Worker cannot email clients itself.

How it behaves:
- The client fills in the brief, files upload, then they are sent to Stripe to pay the flat price.
- The order turns to "Paid: start work" on its own, from the webhook or from the client landing back on
  the site, whichever comes first. You get one alert email at order and another at payment.
- If a client backs out of checkout the order stays "New: not paid yet". Its page in the back office
  has a payment link you can send them. The link only pays that one order.
- Refunds are done in the Stripe dashboard. The back office does not change status on a refund.
- No sales tax is collected. Ask your accountant whether you need it before turning on Stripe Tax.
- Stripe's fees come out of each payment.

## Back office passwords, one per person

Sign-in still works with the existing `ADMIN_USERS` secret ("ned:password,brian:password"). To be able
to reset one person's password without retyping the other's, give each person their own secret instead:

    npx wrangler secret put ADMIN_PASS_NED
    npx wrangler secret put ADMIN_PASS_BRIAN

Each command asks for that one password and changes nothing else. The username is the part after
`ADMIN_PASS_`, in lower case. A per-person secret wins over that person's entry in `ADMIN_USERS`, so
once both are set you can delete the old one: `npx wrangler secret delete ADMIN_USERS`.
Secrets can be set but never read back, so neither of you can see the other's password.

## Things that were written without seeing the homepage's source

The main site's file could not be read from where this was built, so two parts rest on what the page
looks like from outside. Both fail safe (the piece is skipped, the page still loads):

- Prices: found by position, between one card's "Order:" email button and the next (`applyPriceEdits`
  in `src/home.js`). If a price doesn't change, the card's markup differs from the guess.
- "Break it down" is inserted after the element with `id="services"`. If the pricing section's id is
  on something other than the section itself, it will land in the wrong spot. Change the selector in
  `serveHome`.
- The homepage's "How it works" copy is not touched. It already says clients pay up front.

Better long term: put the new prices in the main site's own file, then set `OLD_PRICES` and
`OLD_FIVE_PAGE_PRICE` in `src/home.js` to match so the edits switch themselves off.

## Where to change things later

- Prices, what's included, intake questions, example images: `src/packages.js`
- The guide chatbot's instructions: `guideSystem()` in `src/order.js`
- Checkout and the "Paid" page: `src/pay.js`
- Pop-up and chatbot look and behaviour: `public/teardown/order.css` and `order.js`
  (bump `ASSET_VERSION` in `src/order-ui.js` after changing them)

## Limits to know about

- Client files are stored in the existing KV namespace: up to 8 files of 8 MB per order. Bigger sets
  go through the "link to a folder" box.
- Order and payment alerts use the same alert addresses as teardown alerts.
- The guide uses `GUIDE_MODEL` if set, else `CLAUDE_MODEL`, else the same default as the auditor.
  Caps: 800 characters a message, 40 messages a chat, 80 a day per visitor.
- New database tables (`orders`, `order_files`, `chat_sessions`, `chat_messages`) are created by the
  Worker on first use. Jarvis's watcher reads `orders` and `chat_sessions` once they exist.

## Running the checks locally

    npm install
    npm test                                   # the project's tests (one, about a scheduled limit change, already failed before this update)
    node local-test/home.test.mjs
    cd local-test && npx wrangler dev --port 8788 --local   # in one terminal
    node local-test/e2e.mjs                                  # in another, from the project folder

The local run uses a pretend Stripe and a pretend AI (`local-test/local-entry.js`). No real keys are needed.
