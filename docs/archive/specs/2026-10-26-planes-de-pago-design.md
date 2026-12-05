---
tags: [diseño, facturación, planes]
---

# Planes de pago: diseño (primera versión)

## Intención

Preparar la app para cobrar sin cambiar nada hasta que exista el acuerdo
comercial con TMDB. Todo vive detrás de `BILLING_ENABLED`: con el interruptor
apagado, la app se comporta exactamente como hoy (todo desbloqueado, sin
anuncios).

## Planes

| Plan | Precio | Incluye |
|---|---|---|
| `free` | 0 € | Lo básico, con anuncios. Hasta 3 listas propias y 3 favoritos de perfil por tipo |
| `adfree` | 1,49 €/mes · 12 €/año | Lo de `free`, sin anuncios |
| `pro` | 3,49 €/mes · 29 €/año | Sin anuncios, estadísticas, recap anual, vista neuronal, sincronización con Plex, listas ilimitadas y 5 favoritos de perfil por tipo |

Pro tiene 7 días de prueba la primera vez que se contrata.

## Decisiones

- **Proveedor:** Stripe Checkout para pagar y el portal de cliente de Stripe
  para gestionar la suscripción. Los webhooks (`checkout.session.completed`,
  `customer.subscription.*`) escriben `subscriptions` y sincronizan
  `users.plan` y `users.plan_expires_at`, que son la única fuente de verdad
  para los derechos.
- **Solo en la web/PWA.** La app de Android no vende suscripciones, para no
  depender de la facturación de Google Play.
- **IVA:** `STRIPE_AUTOMATIC_TAX=1` activa Stripe Tax en Checkout.
- **Usuarios existentes (decisión de Claude):** quien se registró antes de
  `BILLING_LAUNCH_AT` conserva Pro gratis durante `BILLING_GRACE_DAYS` días
  (30 por defecto) desde el lanzamiento.
- **Quién necesita el plan:** las pestañas de estadísticas y vista neuronal de
  un perfil dependen del plan de quien **mira**, no del dueño del perfil.
- **Dónde se aplica:** el backend aplica el límite de listas (402
  `plan_limit`) y la sincronización con Plex (402 `plan_required`). Las
  pantallas Pro (estadísticas, recap, vista neuronal) se bloquean en el
  cliente con una tarjeta de mejora.
- **Anuncios:** `<AdSlot>` reserva huecos (dashboard y final de la ficha) y
  solo pinta algo si el plan los lleva y hay red configurada
  (`NEXT_PUBLIC_ADSENSE_CLIENT`). Sin red no se pinta nada.
  `NEXT_PUBLIC_ADS_PREVIEW=1` muestra un marcador para maquetar.

## Superficies

- `/planes`: selector mensual/anual y tres tarjetas que comparan precio y
  características fila a fila. Vuelve de Checkout con
  `?checkout=success|cancel`.
- Ajustes → pestaña **Suscripción**: plan actual, renovación o cancelación
  programada, y botones «Gestionar» (portal) o «Mejorar» (`/planes`).
- `<ProGate>`: tarjeta de mejora en lugar del contenido bloqueado.

## API

- `GET /v1/billing/plans` (público): catálogo y si la facturación está activa.
- `GET /v1/billing/me`: derechos efectivos del usuario y su suscripción.
- `POST /v1/billing/checkout` `{ plan, interval }` → `{ url }`.
- `POST /v1/billing/portal` → `{ url }`.
- `POST /v1/billing/webhook`: firma de Stripe sobre el cuerpo sin procesar.

## Fuera de esta versión

- Conectar una red de anuncios real y su consentimiento (CMP).
- Plan familiar.
- Aplicar en el backend los bloqueos de estadísticas, recap y vista neuronal.

## Relacionado

- [[planes-y-suscripciones]]
