# vinext-starter

A clean full-stack starter running on
[vinext](https://github.com/cloudflare/vinext), with optional Cloudflare D1 and
Drizzle support.

## Prerequisites

- Node.js `>=22.13.0`
- Linux with `flock`, `curl`, and GNU `timeout`

## Sites Lifecycle

The Sites lifecycle CLI runs the locked dependency install before returning this checkout. Edit the source under `app/`, then checkpoint when a coherent milestone is ready to inspect or share. The remote Sites builder runs `npm run build` against the pushed commit. Do not repeat install or build as a normal pre-checkpoint step.

This starter does not use `wrangler.jsonc`.

`install:ci` is intentionally a single, non-retrying `npm ci`. It refuses a concurrent install for the same project, consumes a matching image-seeded npm cache with `--prefer-offline` while retaining registry fallback for a missing cache object, otherwise downloads and verifies the complete vinext tarball recorded in `package-lock.json`, limits npm to one socket, and terminates a stalled install. `build` applies a short timeout and then validates the Sites artifact. These helpers target Linux and use GNU `timeout`; they are not native macOS scripts.

Scripts that need writable project-scoped home, npm, XDG, and temporary paths use `scripts/sites-env.sh`. The `dev` and `start` scripts honor the caller's runtime environment and keep Wrangler logs inside the checkout. The generated `.sites-runtime/` directory is disposable and ignored by Git.

## Vercel Deployment

Vercel uses the separate `build:vercel` script with Nitro and writes its
deployment output to `.vercel/output/`. The included `vercel.json` selects the
custom framework preset and build command. Set the Vercel project root directory
to `Jova-Store`. The default `npm run build` remains the Cloudflare Workers
build.

## Included Shape

- edit site code under `app/`
- `app/chatgpt-auth.ts` provides optional dispatch-owned ChatGPT sign-in helpers
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `db/index.ts` reads the D1 binding from the Cloudflare Worker environment
- `db/schema.ts` starts intentionally empty
- `examples/d1/` contains an optional D1 example surface
- `drizzle.config.ts` supports local migration generation when needed

## Supabase Customer Orders

Customer accounts use Supabase Auth. Apply the SQL files in
`supabase/migrations/` in filename order using the Supabase SQL Editor. The
customer migrations add saved delivery profiles, customer-owned order history,
stock reservation and admin approval/rejection. Rejected orders return their
reserved units to inventory. Later migrations configure private receipt-photo
storage, assign sequential `JV0001`-style order numbers, and save product images
with order items for the customer order history. Checkout includes $7
Servientrega shipping below $99 and free shipping on orders of $99 or more.
The order-shipping migration adds admin-managed shipping states and tracking
details for approved orders.
The product-gallery migration adds support for multiple photos per product;
apply it before using the multi-photo upload in `/admin`.

The customer area is available at `/cuenta`; the store admin is at `/admin`.
To authorize the existing administrator account, set its `app_metadata` role
from the Supabase SQL Editor (replace the placeholder with that account's email):

```sql
update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = 'ADMIN_EMAIL';
```

Sign out and back in after setting the role so the refreshed session includes
the admin claim. Customer accounts cannot grant themselves this role.

### Avisos gratuitos de pedidos en Administración

En `/admin`, abre la foto del comprobante y verifica primero que el depósito
aparezca en tu cuenta bancaria. Después pulsa **Confirmar pago y aprobar**; si
el pago no llegó, rechaza el pedido. La foto no confirma por sí sola que el
dinero se haya recibido.

En **Compras realizadas**, pulsa **Activar avisos gratuitos** y permite las
notificaciones del navegador. La página de Administración debe permanecer
abierta; mientras esté activa, revisa si entran pedidos nuevos cada 30 segundos
y muestra un aviso del sistema. No hace falta configurar WhatsApp ni ejecutar
una migración SQL para estas notificaciones.

### Avisos de pedidos nuevos

The store owner gets an email for every new order. Deploy the function first,
then apply the migration that calls it:

1. `npx supabase functions deploy new-order-email --project-ref urupggabwrlhiwfcoebr`
2. `supabase/migrations/20261227000000_notify_new_orders.sql`

It uses the same `WELCOME_SMTP_USER` and `WELCOME_SMTP_PASSWORD` secrets as the
welcome email and writes to that mailbox. To use another one, set the
`ORDER_NOTIFICATION_EMAIL` secret.

### Cuentas bancarias

Apply `supabase/migrations/20261226230000_add_payment_accounts.sql`, then add the
accounts under **Administración → Cuentas bancarias**. They are stored only in
Supabase and shown to signed-in customers at checkout. Never commit account
numbers or identity documents: this repository is public. The same migration
lets administrators delete categories.

### Descuentos y carrusel

En Administración, "Descuentos" baja el precio de una categoría, de productos
elegidos o de toda la tienda, y "Carrusel" publica fotos en el inicio. Si un
producto tiene varios descuentos, se aplica el mayor. Requiere la migración
`20261227010000_add_promotions_and_banners.sql`; el pedido se cobra con
`product_sale_price`, que debe coincidir con `utils/promotions.ts`.

### Suscriptores y descuento de bienvenida

Los clientes se suscriben desde el inicio y reciben por correo un código único
de 10% para su primera compra. Se escribe en el carrito, sirve una sola vez, se
acepta uno por pedido y no se suma a otras ofertas. La lista se descarga en
Administración > Suscriptores. Requiere la migración
`20261227040000_add_newsletter_discount.sql` y la función
`discount-code-email`, que usa los mismos secretos SMTP que `welcome-email`.

### Fotos de las categorías

En Administración > Categorías se sube la foto de cada una (600 × 600 px). Sin
foto propia se usa la del último producto. Requiere la migración
`20261227050000_add_category_photo.sql`.

### Seguimiento del envío

After an order is approved, Administration can set its shipping status to
**Pedido recibido**, **Recogido**, **En tránsito**, or **Entregado**. To mark a
package as picked up or later, enter the carrier's HTTPS tracking URL. The
tracking number is optional. Customers can see the shipping status and open the
tracking link from their order history.

### Account confirmation and password reset emails

The account page requests email confirmation when a customer registers and now
supports password recovery. It also sends a separate welcome email after the
customer confirms their address and signs in. In Supabase:

Administrators can request a password reset from the `/admin` login screen or
the **Cambiar contraseña** button in the admin panel. The email link opens the
password form in `/cuenta` and returns to `/admin` after the password changes.
The existing `/cuenta` redirect URL must be allowlisted in Supabase.

1. In **Authentication → Providers → Email**, enable **Confirm email**.
2. In **Authentication → URL Configuration**, set the Site URL to
   `https://jova-store-jova-store-3xgo.vercel.app` and add
   `https://jova-store-jova-store-3xgo.vercel.app/cuenta` to **Redirect URLs**.
   Authentication emails always return to this deployed store, including when
   registration is started from a local development server.
3. Keep the **Confirm signup** and **Reset password** email templates enabled.
   The standard `{{ .ConfirmationURL }}` link must remain in each template.
   The registration form lets customers request another confirmation email
   after a 30-second cooldown.
4. Deploy the `welcome-email` Edge Function. It sends a one-time email after
   confirmation and uses `WELCOME_SMTP_USER` and `WELCOME_SMTP_PASSWORD` Edge
   Function secrets. In the project dashboard, add those values under
   **Edge Functions → Secrets**; never put the Gmail app password in frontend
   code or a committed file. Then deploy from the project root with the
   Supabase CLI:

   ```sh
   npx supabase login
   npx supabase link --project-ref urupggabwrlhiwfcoebr
   npx supabase functions deploy welcome-email
   ```

Supabase's built-in mailer is for testing only: it currently sends only to
project team email addresses and is limited to 2 messages per hour. To send
confirmation and password-reset emails to customers, configure a custom SMTP
provider in **Authentication → Email → SMTP Settings**.

One free option is Resend's free transactional plan (currently up to 3,000
emails per month and 100 per day). Resend requires a domain verified by adding
DNS records, so the email allowance is free but a domain may have a separate
cost. After verifying a domain in Resend, use its SMTP credentials in Supabase:

- Host: `smtp.resend.com`
- Port: `465`
- Username: `resend`
- Password: the Resend SMTP/API key
- Sender: an address on the verified domain, such as `no-reply@your-domain`

Keep the SMTP/API key private; enter it only in the Supabase dashboard, never
in frontend code or a committed file. After saving, test registration and
**¿Olvidaste tu contraseña?** with a real inbox and check the spam folder.

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Diagnostic Commands

- `npm run install:ci`: perform the one bounded lockfile install
- `npm run dev`: start the Vite/Vinext development server
- `npm run build`: build and validate the deployable Sites artifact
- `npm run start`: start the built Vinext application
- `npm test`: build, validate, and verify the rendered development-preview metadata
- `npm run validate:artifact`: recheck an existing artifact's manifest and ESM `default.fetch` export
- `npm run db:generate`: generate Drizzle migrations after schema changes

Use build and validation commands for targeted diagnosis after a remote failure, not as part of the normal checkpoint path.

The timeout defaults can be overridden for a controlled canary with `SITES_INSTALL_TIMEOUT`, `SITES_INSTALL_KILL_AFTER`, `SITES_BUILD_TIMEOUT`, and `SITES_BUILD_KILL_AFTER`. A timeout fails the command; the helpers never retry an unchanged install or build.

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)
