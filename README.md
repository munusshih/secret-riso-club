# SRC Next.js + Sanity test

Minimal Secret Riso Club integration test with TypeScript, Next.js App Router,
Tailwind CSS, ESLint, and the official `next-sanity` toolkit. This is a test
foundation, not the full SRC website.

## Local setup

Use Node.js 22.12 or newer (Node 22 LTS is recorded in `.nvmrc`) and npm.

```sh
npm ci
cp .env.example .env.local
```

The existing public SRC Sanity configuration is included as defaults. To override it, edit `.env.local`, then run:

```sh
npm run dev
```

- Homepage: http://localhost:3000
- Embedded Studio: http://localhost:3000/studio
- Sanity project: **SRC Test** (`8kwmm0xx`)
- Dataset: **production**, public
- Project management: https://www.sanity.io/manage/project/8kwmm0xx

The initial local `.env.local` is already configured for this project. A fresh
clone can use the included public defaults without `.env.local`. Restart Next.js after changing variables.
The CLI loads `.env.local` through `@next/env` as well.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SANITY_PROJECT_ID` | Optional | Sanity project ID; defaults to `8kwmm0xx` |
| `NEXT_PUBLIC_SANITY_DATASET` | Optional | Defaults to `production` |
| `NEXT_PUBLIC_SANITY_API_VERSION` | Optional | Pinned API behavior date; defaults to `2026-02-01` |

These three values are public configuration, visible to Studio in the browser.
No API token is needed for published reads from this public dataset. Studio uses
your Sanity login for editing. Never put secrets in `NEXT_PUBLIC_*` variables.
`.env.local` and other `.env*` files are ignored; only `.env.example` is tracked.
The defaults point to the existing SRC project; they are public identifiers, not credentials.
Do not publish confidential information to the public dataset.

## Verify content fetching

See [SANITY_DEMO.md](SANITY_DEMO.md) for the current live demonstration.

1. Open `/studio`, sign in to Sanity, and select **Homepage**.
2. Edit the **Introduction** field and click **Publish**.
3. Refresh `/`; the long introduction paragraph shows the published text.

The Homepage singleton is seeded with the original introduction. Drafts are
excluded. The homepage renders per request and fetches without caching
(`cache: "no-store"`, `useCdn: false`), so refreshing shows published updates.
Missing or empty published content uses the original paragraph as fallback.
The original Sample Note schema remains available but is not used by the homepage.

Optional repeatable seed command (creates a note only when none is published):

```sh
npx sanity login
npm run seed
```

This optional seed creates a Sample Note only; the homepage demo uses Homepage.
The seed uses the CLI's authenticated user token in memory, without writing it
to an environment file or source file. Sanity assigns the document ID.

Local Studio CORS access was configured with:

```sh
npx sanity cors add http://localhost:3000 --credentials
```

If you change the port or deploy, add the corresponding origin in Sanity project
settings or with the same CLI command. Run `npm run dev -- --port 3001` for an
alternate port, and add `http://localhost:3001` as a credential-enabled CORS origin.

## Checks and production

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

`npm run build` checks TypeScript but does not run ESLint; run both checks.
Production uses the same local URLs by default. The included public defaults work on Vercel; optionally set the three environment
variables in the hosting platform to override them. Studio is embedded and does
not require a separate `sanity deploy`. Its route exports noindex metadata.

Verified during setup: lint, TypeScript, production build, published sample
creation and read-back, and successful HTTP responses for `/`, `/studio`, and
`/studio/structure`. The homepage response contains the fetched sample note;
Studio responses include noindex metadata.
Dependencies use the stable npm releases available at setup and are locked in
`package-lock.json`: Next.js 16.4.2, React 19.3.1, next-sanity 13.3.4, Sanity 6.20.0,
and Tailwind CSS 4.3.3. ESLint 9 and TypeScript 5 follow the compatible scaffold.

`npm audit` currently reports advisories in transitive Sanity dependencies.
The suggested `npm audit fix --force` downgrades Sanity/next-sanity across major
versions, so it was not applied. Review `npm audit` and upstream updates before
using this starter for a production deployment.

## Structure

```text
src/app/
  page.tsx                       # Basic homepage, server-side content fetch
  layout.tsx                     # Shared HTML shell
  globals.css                    # Tailwind and minimal global styles
  studio/[[...tool]]/page.tsx     # Embedded Studio, including nested routes
src/sanity/
  env.ts                         # Required public config
  lib/client.ts                  # Server-only client and sample GROQ query
  schemaTypes/                   # Sample Note document schema
scripts/seed-sample.ts            # Authenticated, repeatable sample seed
sanity.config.ts                 # Studio configuration
sanity.cli.ts                    # Sanity CLI environment/configuration
.env.example                    # Committed placeholders only
```

## GitHub

GitHub CLI was not installed at setup. After installing `gh`, authenticate with
`gh auth login`, then run from this project directory:

```sh
gh auth status
gh repo create src-next-sanity-test --private --source=. --remote=origin --push
```

The project has its own Git repository on `main`, separate from the enclosing
workspace's existing `secret-riso-club` remote. No GitHub repository creation or
push is claimed until authenticated execution succeeds.

## Official references

- https://nextjs.org/docs/app/getting-started/installation
- https://www.sanity.io/docs/nextjs/embedding-sanity-studio-in-nextjs
- https://github.com/sanity-io/next-sanity

## Square Sandbox payment lab

Open **http://localhost:3000/payment-test**. This isolated lab does not change
Sanity schemas, published content, or existing pages. It uses Square's REST APIs
pinned to **2026-11-18** and the Sandbox Web Payments SDK. Both API and SDK hosts
are hardcoded to Sandbox; there is no production mode or real payment endpoint.

### Setup

1. Use a Sandbox application in the [Square Developer Console](https://developer.squareup.com/apps).
   Copy its Sandbox application ID, access token, and US/USD location ID into the
   Square fields in `.env.local` using `.env.example` as a reference. Preserve
   existing Sanity variables. The access token stays server-side; application and
   location IDs are public SDK configuration. No Square variable needs a
   `NEXT_PUBLIC_` prefix.
2. Set `SQUARE_TEST_ORIGIN` to the exact browser origin, for example
   `http://localhost:3000`. For a different port or deployment, update it and use
   HTTPS except on localhost. The SDK requires a secure context. If your deployment
   enforces CSP, allow Square's SDK, frames and connections according to its
   [Web Payments requirements](https://developer.squareup.com/docs/web-payments/overview).
3. Run `npm run square:link` once. This creates a fixed **$1.00 Sandbox link** and
   writes `SQUARE_SANDBOX_PAYMENT_LINK_ID` and `SQUARE_SANDBOX_PAYMENT_LINK_URL` to
   ignored `.env.local`. It does not take a payment. Each rerun creates a new link;
   old links remain in Square. Regenerate after changing the return origin.
4. Run `npm run dev` (restart after environment changes), then visit `/payment-test`.
   Hosting providers need the same server environment variables, including the
   generated link ID. Never commit `.env.local` or paste tokens into source code.

### Test the three methods

- **Direct Payment Link:** open the pre-generated link. The server retrieves its
  saved ID from Square, validates the Sandbox URL and order, and remembers the
  order before redirecting. Clicking the button does not create another link.
- **Checkout API:** enter a USD amount between $1.00 and $100.00. The server calls
  `POST /v2/online-checkout/payment-links` with a unique UUID, configures the success
  URL, and redirects to Square's returned Sandbox URL.
- **Web Payments SDK:** use Sandbox Visa `4111 1111 1111 1111`, CVV `111`, a future
  expiry and US ZIP `10001`. Use test names/email. The SDK owns the card inputs,
  tokenizes with buyer verification details, and sends only the token and amount
  to `POST /api/payment-test/payments`. The server calls `POST /v2/payments` and
  shows the status and transaction ID without leaving the page. For a decline,
  use `4000 0000 0000 0002`; for an SCA challenge, use `4310 0000 0020 1019` and
  verification code `123456`. Never use real card details.

### Verification, logging and retries

Hosted checkout returns to `/payment-test/success`. This page calls
`GET /api/payment-test/status`; **redirect parameters are never accepted as proof
of payment**. An HTTP-only, HMAC-signed, one-hour cookie binds verification to the
order and amount selected before checkout. The server retrieves the order and
its tender payments from Square and checks order ID, location, currency, amount,
and `COMPLETED` payment status. It only confirms payment when the completed total
matches the expected amount. An unpaid, pending, canceled, or previewed checkout
stays unconfirmed. Use **Check Square again** after an eventual status update.
The same browser and cookies are required. Start a fresh checkout if the session
expires; only the latest hosted checkout in that browser is tracked. A fixed link whose saved order already has a payment is rejected; regenerate
the link with `npm run square:link` for an independent fresh test.

Square Sandbox hosted checkout can provide a testing/preview experience with
limited payment or redirect behavior. If it does not return automatically, use
**Check the latest hosted checkout status** on `/payment-test`; it still checks
Square and never manufactures success. The embedded SDK flow can exercise actual
Sandbox payment success and decline responses. No webhook or fulfillment workflow
is implemented in this isolated test harness.

The transaction log keeps the latest 30 filtered responses in the current tab's
`sessionStorage` across hosted navigation. It records statuses, safe error codes,
order/link/payment IDs and monetary amounts. It excludes access tokens, payment
source tokens, raw API objects, contact information, and card data. Clear it with
**Clear log**. It is a debugging aid, not a durable transaction ledger. Storage
being unavailable does not block payment submission.

Both amount-entry APIs validate decimal strings server-side and convert to
integer cents without floating-point multiplication. Negative, zero, oversized,
exponent, or over-precision inputs are rejected. POST requests require the
configured same-origin JSON request. Server requests time out; an uncertain
result locks new submissions and offers a retry using the **same** amount, source
token and UUID. Tokens are held only in component memory, never persisted. For a
completed request, the next attempt gets a new UUID. If you close/reload during
an uncertain SDK request, inspect Square Sandbox payment history before starting
another test. This test harness is intended for local or private Sandbox testing;
it does not provide user accounts, a public transaction history, or a durable
idempotency/reconciliation database.

### Validation

```sh
npm run lint
npm run typecheck
npm run build
npm run test:payments
```

The payment checks cover server amount validation and UUID validation. Also test
all three flows manually, including a decline, a duplicate click, an interrupted
request and retry, an unpaid hosted order, a success URL with invented query
parameters, missing/invalid environment settings, and mobile layout. Check the
Square Sandbox dashboard for the resulting payment IDs. A direct visit to the
success URL without a valid session must never show a confirmed payment.

Official documentation followed:

- [Create Payment Link](https://developer.squareup.com/reference/square/checkout-api/create-payment-link)
- [Create Payment](https://developer.squareup.com/reference/square/payments-api/create-payment)
- [Web Payments card tokenization and buyer verification](https://developer.squareup.com/docs/web-payments/take-card-payment)
- [Checkout options and payment status](https://developer.squareup.com/docs/checkout-api/optional-checkout-configurations)
- [Sandbox cards and test scenarios](https://developer.squareup.com/docs/devtools/sandbox/payments)

Verified locally: lint, typecheck, production build, validation tests, embedded
$1.00 Sandbox payment success, `GENERIC_DECLINE`, Checkout API creation and same-key
order reuse, rejection of invalid amounts, missing-session rejection, invented
redirect-parameter rejection, completed hosted payment verification, filtered log
storage, and desktop/390px mobile layout without horizontal overflow. In the
hosted Sandbox panel, choose **Next → Test Payment** to simulate the one-time
payment, then follow the return URL (or open `/payment-test/success` in the same
browser). **Preview Link** only previews checkout and cannot take a payment.

## CMS-managed printing prototype

Open `/printing-service` for the normal product page. It defaults to Checkout API.
The on-page payment selector switches between all three methods while preserving
the selected package and inks. Web Payments SDK loads the secure card form on the
page. The selector is configured in application code, not Sanity. These URLs also
preselect a method for client demonstrations:

- `/printing-service?method=checkout` — Square-hosted order checkout (default).
- `/printing-service?method=direct` — an existing CMS-managed preset link only.
- `/printing-service?method=embedded` — the card form on the product page.

A small Sandbox indicator and the demo-price label remain visible. No real money
or physical printing order is processed. `/payment-test` remains the separate
technical payment lab; its page files are unchanged.

### Managing the product in Sanity

Studio is organized into **Website pages → Homepage**, **Printing services**, and
**Workshops & calendar**. The old sample-note content remains stored but is hidden
from navigation, search, and new-content templates.

Go to `/studio` → **Printing services** → **Poster Printing Pack**. Staff can edit:

- **Product:** service name, introduction, description, page address, availability,
  and photos. Drag photos to reorder; the first photo is the cover. Add an image
  description for visitors who cannot see it.
- **Customization & prices:** copy quantities, paper sizes, ink names and colors,
  and the number of ink colors per order. Drag choices to set their display order.
  Turn **Available to order** off to pause a choice while keeping its data.
  Choose quantity and paper names in each package price row. Enter prices in
  **dollars**, for example `65.00`, rather than cents.
- **Additional price ($):** an optional extra for a quantity, paper, or ink choice,
  added once per selected choice per package. Existing choices default to no extra
  charge and remain available. The visible total and server-created Square order
  use the same calculation. The existing Sandbox limit remains $1–$100 for the
  final package total, including extras.
- **Customer instructions:** artwork requirements, production time, and shipping
  or collection information.

Internal option references are generated automatically for new choices and stay
unchanged when names or order change. Prefer pausing a choice to deleting it.
When adding a quantity or paper size, add prices for its available combinations.
The Studio checks missing/duplicate prices, incomplete choices, and order limits.

Technical fields (test-mode flag, legacy checkout name override, Square catalog
references, and saved checkout links) stay in the schema and dataset but are hidden
and read-only in Studio. Credentials remain in server environment variables.
Existing checkout overrides are preserved; products without one use the service
name. Developers maintain saved presets with `printing:link`. Changes to selected
names, production details, or prices invalidate an old preset automatically;
hosted and embedded checkout continue to create orders from published content.
Hidden fields simplify the interface; they are not an API access-control boundary.

No existing fields, documents, identifiers, or saved links are deleted by this
refactor. No data migration is required: missing `available` means available and
missing `additionalCents` means zero. Prices remain stored as integer cents for
backend compatibility. Existing page addresses remain unchanged. Workshop import
source links are retained as hidden read-only provenance. Workshop dates, booking
links, and descriptions remain editable with plain-language labels.

Click **Publish**, then refresh the product page. Published content is fetched
from Sanity's API with the `published` perspective, `useCdn: false` and
`cache: "no-store"`. No deployment or webhook is required. Drafts are not shown.
There is no hardcoded frontend fallback for missing pricing or invalid CMS content;
checkout fails closed. Turning availability off keeps the description visible and
disables purchase. The page displays the first published print package; an
optional `?product=<slug>` selects a particular reusable package document.

The existing content and three product images were migrated into the existing
Sanity project using `npm run import:printing`. The importer uploads local SRC
images, lets Sanity assign the document ID, and skips an existing product with
the migrated slug to preserve editorial changes. No existing schemas or content
were rewritten. Only the new print-package schema and its registration were added.
The import source ink list is retained in `migration/printing-package-seed.json`;
it is not imported into the frontend.

The migrated prices remain **Sandbox demo prices**, not SRC retail pricing:

| Copies | Paper | Demo total (USD) |
| --- | --- | --- |
| 20 | 8.5 × 11 inches | $1.00 |
| 20 | 11 × 17 inches | $2.00 |
| 50 | 8.5 × 11 inches | $3.00 |
| 50 | 11 × 17 inches | $4.00 |

These migrated test totals have no additional tax, shipping or ink surcharge. Optional extras default to zero. SRC's source
page showed a $65 starting price, but this prototype deliberately retains the
requested test matrix. Product content and imagery originated from the
[Poster Printing Pack](https://secretrisoclub.com/Poster-Printing-Pack) and ink
names from [Riso Basics](https://secretrisoclub.com/Riso-Basics). HEX swatches are
approximate and editable.

### Fixed links and optional Catalog configuration

The printing page no longer uses the payment lab's fixed-link environment
variables. It reads a link from the selected price row in Sanity. The payment lab
continues using its existing configuration. Square credentials remain in the
same ignored `.env.local`; no credentials are stored in Sanity.

To pre-generate a matching **Sandbox** link outside the buyer flow:

```sh
npm run printing:link
# Another preset, using internal IDs retrieved through the authenticated CLI:
PRINT_QUANTITY_ID=copies-50 PRINT_PAPER_ID=tabloid PRINT_INK_IDS=blue,red npm run printing:link
```

Run maintenance commands through the authenticated Sanity CLI. They use your CLI
session to update this product. The default is the first quantity/paper row and
first required number of inks. `PRINT_SLUG` can select a different document.
The helper creates a Square order checkout link, then saves its ID, URL, exact
ink preset and SHA-256 configuration fingerprint on that price row. It uses a
revision guard when updating Sanity. **No link is created dynamically by direct
checkout.** Running the helper is an explicit pre-generation step.

A fixed link carries the original preset, not arbitrary custom ink choices. Only
that exact preset enables the button. On the direct page, the server checks the
CMS fingerprint and retrieves the actual Square link/order: Sandbox URL, location,
USD amount, expected order fingerprint, and unused status must match. It checks
again at submission. Changed specifications/prices, deleted links, used Sandbox
links, or conflicting URLs disable direct checkout. Regenerate/revalidate after
changes. Gallery-only changes do not invalidate a fixed link. Sandbox test links
are one-time test orders; generate a fresh preset after a demonstration.

Developers may set an existing Sandbox Catalog **variation** ID on a price row through internal tooling.
The server reads it, validates its type/currency and pins its Catalog version in
the order. The published CMS price is explicitly supplied and the resulting
Square order total is checked. The integration never creates or modifies
production Catalog objects. Catalog linking is optional and is **not a promise
that the image will appear in hosted checkout**; see the findings below.

### Order creation, pricing and payment safety

The browser sends product ID, document revision, stable option IDs and a unique
request UUID to `/api/printing-service/prepare`. The server refetches published
Sanity content, checks availability and the revision, validates all selections,
and recalculates price. Browser-supplied amounts are ignored. A changed revision
requires refresh, so an old visible price cannot silently become a new charge.

Preparation creates the immutable Square order from that published snapshot:

- Hosted checkout uses `CreatePaymentLink` with an **order object and line items**,
  not Quick Pay for the print product.
- Embedded checkout uses `CreateOrder`, then `CreatePayment` with that exact
  `order_id`. The card token is generated by the Sandbox Web Payments SDK.
- Direct checkout only retrieves and validates an existing preset order/link.

The line-item name contains product/checkout name, package quantity, paper and
inks so essentials are visible even where notes are not rendered. A package is
one line item with quantity **1 package**, with the copy count in its name,
variation, note and structured metadata; we do not multiply the package price by
the number of copies. Line-item notes hold the description and production details,
subject to Square's 2,000-character limit. Metadata stores stable option/product
IDs, copy count, paper label, ink IDs/names, CMS revision and configuration
fingerprint, with no customer or payment-source data. Long descriptions/notes
may be truncated to Square's field limits.

A signed, one-hour prepared-order token binds the exact snapshot, method, Square
order and UUID. The existing payment endpoints finish that prepared order; they
never reprice it from later CMS edits. Current published prices are validated
when the order is first created, before card tokenization/payment. An already
created order retains its original specifications and price during buyer
verification or a retry. Editing CMS content does not rewrite Square orders.

Idempotency UUIDs are reused for retries of the same attempt. After an uncertain
response, controls lock and **Retry checkout** reuses the prepared order, source
token and original key in component memory. Card tokens/contact information are
not persisted or logged. If the page is closed during an uncertain payment,
check Sandbox payment history before beginning another attempt; this prototype
does not have a durable buyer session/reconciliation database. Server logs contain
only safe event names/status/error codes, never request bodies or card/source
values. Sensitive credentials remain server-only. All Square API hosts and the
SDK are hardcoded to Sandbox.

The success page fetches Square order/payment status using the existing signed
HTTP-only checkout cookie; URL parameters never prove payment. It displays only
a clean confirmation, purchased package summary from the **Square order snapshot**,
verified paid total, and a return-to-shop link. Pending/unverified results do not
show a successful payment. The browser's latest hosted/prepared order session is
shared with the developer lab; it is not an order history.

### What Square actually displays

Checked against the current official **2026-11-18** API reference and Sandbox.
The Sandbox checkout preview explicitly warns that production presentation may
differ. Production display and emailed receipts have **not** been tested.

| Surface | Verified behavior | Limits / unverified behavior |
| --- | --- | --- |
| Hosted checkout preview | Our line-item name shows product, copy count, paper size and selected inks. The package price, subtotal and total appear. | No separate description or line-item note was visible in the tested preview. No claim is made that order metadata or arbitrary custom fields render. |
| Catalog-linked hosted preview | A Sandbox Catalog item and variation were both associated with a product image, and checkout was created with the variation ID/version. The specification name and price appeared. | **No product image appeared** in that Sandbox preview. Both Catalog image associations were confirmed by API. This does not establish production behavior. |
| Square Orders API | Retrieved order includes the original line-item name, quantity 1, variation name, note, amount and structured metadata. It retains the original price/specifications after CMS edits. | App metadata is for storage/retrieval, not guaranteed buyer-visible UI. Orders Dashboard rendering was not tested. |
| Square payment/transaction record | Retrieved `Payment` includes the correct amount, `COMPLETED` status, associated order ID and a note containing product, copies, paper and inks. | Square Transactions Dashboard layout/details were not inspected. Do not equate verified API fields with verified Dashboard display. |
| Receipts / confirmation email | Square's documentation says `payment_note` is added to the Payment and post-payment confirmation email; the integration supplies a short specification note. | The Sandbox Payment returned a receipt URL, but opening it returned **PAGE NOT FOUND**. Receipt rendering, item images/descriptions, notes and email delivery remain unverified. No production receipt claim is made. |

Square's `OrderLineItem` has no arbitrary product-image or separate description
input. We keep images on the website, put descriptive details in notes, and make
essential specifications part of the item name. Catalog item/variation images
are supported by Catalog API, but that alone did not make an image appear in the
tested checkout preview. Payment-link `description` is application-facing,
according to Square, so it is not used as a buyer-visible product description.
No custom-field display is claimed.

Official sources:

- [Square Order Checkout](https://developer.squareup.com/docs/checkout-api/square-order-checkout)
- [OrderLineItem fields and metadata limits](https://developer.squareup.com/reference/square/objects/OrderLineItem)
- [PaymentLink description and payment note](https://developer.squareup.com/reference/square/objects/PaymentLink)
- [Catalog image associations](https://developer.squareup.com/docs/catalog-api/manage-images)
- [Create Payment and order association](https://developer.squareup.com/reference/square/payments-api/create-payment)

### Testing and demonstration

Use the three URLs above. Embedded checkout uses Square’s secure card-entry form.
The Sandbox test card details appear as plain text below the card fields:
Visa `4111 1111 1111 1111`, CVV `111`, any future expiry, ZIP `10001`.
Enter test contact details when trying the form.
For a decline use `4000 0000 0000 0002`. In hosted Sandbox checkout choose
**Next → Test Payment**, then use the displayed return URL. **Preview Link**
previews presentation and cannot process payment.

```sh
npm run lint
npm run typecheck
npm run test:printing
npm run test:payments
npx sanity schema validate
npm run build
```

`npm run verify:printing:cms` is an **explicit integration test** requiring the
local site and authenticated CLI. It temporarily publishes title/image/ink/quantity/
price edits, checks the refreshed page, and restores original content with a
revision guard. It makes one Sandbox embedded API payment, verifies that a repeated
request returns the same payment, checks stale revision/fixed-link rejection, and
proves that a pre-existing order keeps its original snapshot after CMS changes.
It never modifies unrelated content or creates a real print order.

`scripts/investigate-square-catalog.mjs` is an explicit Sandbox-only investigation
script, not runtime application code. It creates a labeled test Catalog item,
variation, image and payment link, and saves nonsecret fixture IDs under
`/private/tmp`. It never touches production Catalog data. The fixture was used
to investigate checkout images; no additional business product was added to Sanity.
`scripts/audit-square-printing.mjs` retrieves selected non-sensitive Sandbox order,
payment and Catalog fields for evidence. These internal scripts do not expose
responses on the product page.

`npm run verify:printing:orders` checks all three prepared-order methods against
live Square line items without taking payments or consuming the fixed link. It
also exercises the optional Sandbox Catalog variation when the investigation
fixture is present. Names, notes, unit/package price and structured specifications
must match the CMS snapshot, even when an order still carries a matching total
and fingerprint. The optional Catalog order read-back passed; its image display
remains subject to the Sandbox-preview limitation above.

Final checks passed: lint, TypeScript, schema validation (zero errors/warnings),
unit/validation tests, production build, live CMS refresh/restoration, all three
Sandbox payment methods, replay/idempotency, and desktop/mobile review. The fixed
preset link was regenerated and left unused for the next demonstration.
