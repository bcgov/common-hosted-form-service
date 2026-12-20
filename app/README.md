# Common Hosted Forms Application

This node.js app hosts the Common Hosted Forms frontend.

## Settings

This app will require some configuration. The API will be locked down and require a valid JWT Token to access. We will need to configure the application to authenticate using the same Keycloak realm as the [frontend](frontend).

## Super Quickstart

Ensure that you have filled in all the appropriate configurations shown in [config/custom-environment-variables.json](config/custom-environment-variables.json) before proceeding.
You can configure your **database connection**, **front and back-end paths** and **authentication parameters** as well as **object storage** for file uploads with a local configuration file '/app/config/local.json' or [openshift config maps](../openshift/README.md).

In general, most of these npm run scripts can be prepended with `all:` in order to run the same operation on both the application and the frontend sequentially.

### Database Tasks

Migrate Database

``` sh
npm run migrate
```

Seed Database with Example Data

``` sh
npm run seed:run
```

### Production Build and Run

``` sh
npm run all:fresh-start
```

### Development Run

``` sh
npm run serve
```

Start a new terminal

``` sh
cd frontend
npm run serve
```

### Run application tests

``` sh
npm run test
```

### Lints and fixes application files

``` sh
npm run lint
npm run lint-fix
```

### Turnstile for hosted form submission

Set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` to the keys for a Cloudflare
Turnstile widget that allows the CHEFS hostname. Set `TURNSTILE_HOSTNAMES` to a
comma-separated list of allowed browser hostnames. OpenShift sets this from
the deployment route hostname and any additional browser hostnames. Provision the
`chefs-<JOB_NAME>-turnstile` Secret with `turnstile-site-key` and
`turnstile-secret-key` entries.
CHEFS must be able to reach `https://challenges.cloudflare.com` for server-side
verification, and browsers must be able to load the widget from that origin.

Set `FEATURES_TURNSTILE_ENABLED=true` after provisioning the credentials. The
flag defaults to false. OpenShift requires both Secret entries when the flag
is enabled. CHEFS requires non-empty values to verify a challenge.
When enabled, forms that allow Public or Basic BCeID require verification
unless exempted under Admin Feature Flags (by form or tenant). With missing
credentials, protected forms stay closed.

CHEFS compares Cloudflare's reported widget hostname against
`TURNSTILE_HOSTNAMES`. Each DNS hostname covers itself and its subdomains.
Keep the CHEFS hostname configured in the Cloudflare widget as well.

The verification cookie lasts 15 minutes and is scoped to the form and current
CHEFS identity. Secure cookies use `SameSite=None` and `Partitioned` so HTTPS
iframe sessions can complete verification. Append `minimal=true` to a hosted
form URL (for example `/app/form/submit?f=<formId>&minimal=true`) to hide the
CHEFS header, navigation bar, enterprise banner, and footer across submit-mode
screens while keeping the form and Turnstile verification dialog visible.
Keyless Public web component embeds
(release 1.2.0+) complete verification through a CHEFS-hosted Turnstile gate
iframe restricted by `Content-Security-Policy: frame-ancestors` to the form's
configured allowed origins, and send the signed proof in
`X-Chefs-Turnstile-Proof`.
If proof expires while a user fills out the form, CHEFS asks them to verify
again before sending the submission.

Turnstile rate limits default to 60 status requests and 15 verification
requests per IP per pod in a 60-second window. Set
`SERVER_RATELIMIT_TURNSTILE_LIMITSTATUS`,
`SERVER_RATELIMIT_TURNSTILE_LIMITVERIFICATION`, or
`SERVER_RATELIMIT_TURNSTILE_WINDOWMS` to override the defaults, then restart
the CHEFS API. For local development, use `server.rateLimit.turnstile` in
`local.json`.

Each verification allows one new submission (including a new draft), draft
finalization, or bulk import. Bulk imports on forms that allow BCeID Basic are
limited to 1,000 rows per batch. Saving changes to an existing draft does not
spend the allowance.
PostgreSQL records a spent proof in the same transaction as the submission.
A bounded cleanup runs every 30 minutes and retains expired proof IDs for five
extra minutes to cover duplicate Cloudflare token redemption.

Receipt email limits default to 20 requests in 10 minutes and 100 in 24 hours
per pod, counted by user or by IP address when not signed in. Set
`SERVER_RATELIMIT_RECEIPT_LIMIT`, `SERVER_RATELIMIT_RECEIPT_WINDOWMS`,
`SERVER_RATELIMIT_RECEIPT_DAILYLIMIT`, or
`SERVER_RATELIMIT_RECEIPT_DAILYWINDOWMS` to override the defaults, then restart
the CHEFS API.
