---
name: sg-crud-front
description: Create or refactor SeedGrid CRUD flows in a Next.js app built on the SeedGrid boilerplate, using the project standard of separate `*_list` and `*_edit` pages, `publicId` routing, Next API proxy routes, and SeedGrid components. Use when you need to build or standardize an entity CRUD (users, roles, plans, API keys, audit screens, etc.) with `SgDatatable`, `SgInputTextSearch`, permissions, user-facing copy, and menu/breadcrumb integration.
---

# SeedGrid CRUD

Build SeedGrid CRUDs with the structure of the boilerplate's `users` and `roles` screens
(`app/security/users/user_list`, `user_edit`; `app/security/roles/role_list`, `role_edit`). Keep the
pages user-facing, consistent, and navigable through `SgMenu` and `SgBreadcrumb`.

Read the existing screens of the project before writing a new one and copy their conventions (imports,
hooks, helpers). The names below (`Shell`, `useSavedToast`, `ListLoadError`, `adminProxyClient`, ...)
are the boilerplate's own; if the project names them differently, use the project's equivalents.

To register the menu item, icon and permission of a new screen, use the `sg-new-screen` skill.

## Workflow

1. Identify the entity, its permissions, and the backend endpoints that already exist (do not invent
   endpoints; check the backend or the SeedGrid knowledge base in `.ai/brain/`).
2. Create the pages under `app/<module>/<entity>/`:
   - `<entity>_list/page.tsx`: table, search, pagination, sort and actions
   - `<entity>_edit/page.tsx`: create/update in a dedicated page
   - `page.tsx`: `redirect("/<module>/<entity>/<entity>_list")`
3. Prefer `publicId` in URLs and route params. Keep the numeric `id` internal only.
   In the list table, show an **ID column** with the last 5 characters of the `publicId` (ellipsis before, e.g. `…385e8`) and a copy icon that copies the full `publicId` (rule FE-36). Row actions use the **standard icons: pencil to edit and trash to delete** (rule FE-37): `SgButton` with `appearance="ghost"`, `iconOnly`, `Edit3` (`severity="secondary"`) and `Trash2` (`severity="danger"`) from `lucide-react`, with `aria-label` and `title`. Never invent other icons or text labels. Reference for the ID column: the users list of the report admin (`seedgrid-report`, commit `8cd5f02c`). The `user_list` of the boilerplates still shows the numeric `id` (field `id`, `dataKey="id"`); do **not** copy that column: FE-36 and BE-30 win. Its pencil and trash actions are fine to copy.
4. Use Next API routes in `app/api/<module>/<entity>/` as server-side proxies to the backend.
5. Use SeedGrid components for the whole UI structure.
6. Write user-facing labels and descriptions. Do not expose technical implementation details in the UI.
7. Validate navigation, permission gates, and loading/error states.

## Required Patterns

- Use the list/edit split described in `references/crud-front-patterns.md`.
- Use `publicId` routing and proxy conventions from `references/crud-front-routing.md`.
- Use `SgInputTextSearch` as the standard remote-search input.
- Use the checklist in `references/crud-front-checklist.md` before closing the task.

## Required UI Components

- Layout/navigation: `Shell`, `SgMenu`, `SgBreadcrumb`, `SgCard`, `SgStack`, `SgGrid`
- Listing: `SgDatatable`, `DatatableSkeleton` (table-shaped loading), `StatusBadge`, `ListLoadError`
  - Server-paginated list (`lazy` + `paginator`): always write `mobileMode` explicitly (FE-57, default `"scroll"`); decide cards x scroll per list and prove "Edit and Delete reachable at 360 px" before calling the screen done.
  - Lists that will be used on phones: mark the main column of `SgDatatable` with `cardTitle: true` (and `cardHidden: true` on columns that make no sense in a card). Since `@seedgrid/fe-components` 2026.11.1 (P127 + P137), omitting `mobileMode` is automatic: below 600 px (container width) each row becomes a card with infinite scroll (needs `paginator`; the paginator is hidden at that width, `infiniteScroll={false}` keeps it); wider keeps the table. `mobileMode="cards"` forces cards at any width, `mobileMode="scroll"` forces the table. With older versions set `mobileMode="cards"` explicitly. Do not create a local responsive-table component.
- Search: `SgInputTextSearch`
- Destructive confirmation: `SgConfirmationDialog`
- Feedback: `toast` from `@seedgrid/fe-components` (immediate answer to an action; it disappears on its own)
- Persistent notices to the logged-in user (report ready, backup finished, import done, invitation): `SgNotificationBell` in the authenticated layout header, never a toast and never a hand-made bell. It needs the `user-notifications` extension on the backend; set `types` to map each notification type to an icon and an open action. See `Preciso-de.md` and the `SgNotificationBell` section of `feedback-e-exibicao/API.md` in the components KB.
- Edit: `SgInputText`, `SgInputNumber`, `SgInputCurrency`, `SgInputPassword`, `SgInputDate`, `SgToggleSwitch`, `SgButton` as applicable

## Input Type Standard

Never use `SgInputText` (or a raw text input with `inputMode`) for numeric or
monetary fields — it lets the user type letters and the value only fails at
submit. Match the input component to the data type:

- **Monetary value** (price, fee, overage, balance) → `SgInputCurrency`
  with `currency="BRL"`, `decimals={2}`, `minValue={0}` (or `allowNegative`
  when negatives are valid). Read it back with `parseDecimalInput` from
  `@/lib/format` (handles the pt-BR comma).
- **Integer count** (requests, users, quantity, day-of-month) → `SgInputNumber`
  with `decimals={0}` and an appropriate `minValue`. From `@seedgrid/fe-components` `2026.11.x`, `onChange` delivers `number | null` (before, a string): store the number or convert with `numberToText`; do not `parseInt` a number.
- **Decimal non-money** (rates, factors) → `SgInputNumber` with the needed
  `decimals` and `parseDecimalInput`.
- **Date** → `SgInputDate`. **Free text** → `SgInputText`.

Both `SgInputCurrency` and `SgInputNumber` are controlled via
`inputProps={{ value }}` and report back a string through `onChange`. Keep the
form state as the raw string and convert only on submit.

## Search Standard

For searchable lists:

- Use `SgInputTextSearch` by name, not an ad-hoc input.
- Apply minimum 3 characters.
- Use debounce and distinct semantics.
- Cancel in-flight requests when the query changes (an RxJS `Subject` + `switchMap`, with an
  `AbortController` aborted on unsubscribe).
- Keep the request server-side paginated and sortable.

### Server-side `LIKE` must be a PREFIX match

The backend that feeds the `SgDatatable` binds the search term as `term + "%"`, never
`"%" + term + "%"`. A leading wildcard makes the database unable to use the column index, so every
keystroke turns the list query into a full table scan — the cost grows with the table, exactly where
it hurts most.

```java
// CORRECT — uses the index
queryObj.setParameter("term", query + "%");
// WRONG — scans the whole table
queryObj.setParameter("term", "%" + query + "%");
```

Text search ignores case and accents (BE-79: "José" and "jose" are the same search). The query compares the
searchable field's `<field>Search` column (written by the Java entity with `SearchText.normalize`) with the
normalized term plus `%`; never `lower(unaccent(column))`, which cannot use the index. Trade-off accepted deliberately: the user finds "AVENTAL IMPERIO" by typing `avental`, not by
typing `imperio`.

Equality (`= :param`) stays the right call for codes/IDs and for closed option lists (the filter fed
by a `DISTINCT`, rendered as `SgCombobox`/`SgAutocomplete`), where no `LIKE` is needed at all.

### Critical RxJS pitfall (incremental search must keep working)

The debounce in `SgInputTextSearch` lives inside an `useEffect` subscription. Do
**not** put the `onSearchChange`/`onChange` callbacks in that effect's dependency
array. Parent pages recreate those callbacks on every render (and each keystroke
triggers a parent re-render via `setRawSearch`), so a callback-dependent effect
tears down and re-subscribes on every keystroke. The cleanup `unsubscribe()`
cancels the pending `debounceTime` timer, so the debounced value never reaches
`onSearchChange` and the search silently never fires.

Correct pattern: hold the latest callback in a `useRef`, keep the subscription
effect dependencies limited to stable values (`changes$`, `debounceMs`,
`minChars`), and call `onSearchChangeRef.current(...)` inside the subscriber.

```ts
const onSearchChangeRef = useRef(onSearchChange);
onSearchChangeRef.current = onSearchChange;

useEffect(() => {
  const subscription = changes$
    .pipe(map((raw) => raw.trim()), debounceTime(debounceMs), distinctUntilChanged())
    .subscribe((next) => {
      if (next.length === 0 || next.length >= minChars) {
        onSearchChangeRef.current(next);
      }
    });
  return () => subscription.unsubscribe();
}, [changes$, debounceMs, minChars]); // never include the callbacks here
```

The parent does not need `useCallback` for this to work — the component must be
robust to recreated callbacks on its own.

## List Toolbar Layout Standard

The list header (search + `Novo` action) must not split the row into two equal
halves. The search is the primary control and should dominate the width.

- Lay the toolbar out with `SgStack direction="row" align="end" gap={12} wrap`
  (not a 50/50 `SgGrid`).
- Wrap `SgInputTextSearch` in a growing container so it takes the remaining
  space: `<div style={{ flex: 1, minWidth: 240 }}>`.
- Keep the create button compact: short label (`Novo`, not `Novo usuario`) and
  `size="md"`.
- The button is shorter than the input by default. `SgInputText` is `h-11`
  (44px); `SgButton size="md"` is `h-10` (40px). Match them with
  `style={{ height: 44 }}` so the button lines up with the field.
- `align="end"` keeps the button aligned to the input's baseline (the input has
  a label above it).
- `wrap` lets them stack on narrow viewports.

```tsx
<SgStack align="end" direction="row" gap={12} wrap>
  <div style={{ flex: 1, minWidth: 240 }}>
    <SgInputTextSearch id="<entity>-search" label="Busca por nome" ... />
  </div>
  {canCreate ? (
    <SgButton
      appearance="outline"
      label="Novo"
      leftIcon={<Plus size={16} />}
      severity="secondary"
      size="md"
      style={{ height: 44 }}
      onClick={() => router.push("/<module>/<entity>/<entity>_edit")}
    />
  ) : null}
</SgStack>
```

## Destructive Action Standard

Delete (and any irreversible action) must use `SgConfirmationDialog`, never the
native `window.confirm`. The native dialog is the wrong, inconsistent popup.

- Drive the dialog with controlled state: a single `entityToDelete` state opens
  it (`open={entityToDelete !== null}`).
- The row action only sets state (`onClick={() => setEntityToDelete(row)}`); it
  does not perform the delete.
- Run the request in `onConfirm`. Keep the dialog open during the async call
  with `closeOnConfirm={false}`, show progress on the confirm button
  (`label: deleting ? "Excluindo..." : "Excluir"`, `enabled: !deleting`), and
  clear the state in a `finally` to close it.
- Use `severity="danger"`, a user-facing title and message that names the entity
  and warns the action cannot be undone.
- After deleting the last row on a page, step `page` back by one (mirror the
  existing list paging logic).

```tsx
<SgConfirmationDialog
  open={entityToDelete !== null}
  severity="danger"
  title="Excluir <entity>"
  message={entityToDelete ? `Tem certeza que deseja excluir "${entityToDelete.name}"? Esta acao nao pode ser desfeita.` : ""}
  confirmButton={{ label: deleting ? "Excluindo..." : "Excluir", severity: "danger", enabled: !deleting }}
  cancelButton={{ label: "Cancelar", enabled: !deleting }}
  closeOnConfirm={false}
  onConfirm={() => void confirmDelete()}
  onCancel={() => setEntityToDelete(null)}
/>
```

## ID column and row actions (standard, FE-36 and FE-37)

Copy this shape for every list table. The `publicId` is a UUID v7, so its first characters are a timestamp and barely change between rows created together: show the **last 5** and keep the full value in the tooltip and in the copy button. Never show or sort by the numeric `id`.

```tsx
import { Copy, Edit3, Trash2 } from "lucide-react";

async function copyPublicId(publicId: string) {
  try {
    await navigator.clipboard.writeText(publicId);
    toast.success("ID copiado.");
  } catch {
    toast.error("Nao foi possivel copiar o ID.");
  }
}

const columns: SgDatatableColumn<Entry>[] = [
  {
    columnId: "entity-id",
    field: "publicId",          // search and sort use the full publicId
    header: "ID",
    sortable: true,
    body: (row) => (
      <SgStack align="center" direction="row" gap={4}>
        <span tabIndex={0} title={row.publicId} aria-label={`ID ${row.publicId}`}>
          {`…${row.publicId.slice(-5)}`}
        </span>
        <SgButton appearance="ghost" iconOnly aria-label="Copiar ID" title="Copiar ID completo"
          leftIcon={<Copy size={14} />} onClick={() => void copyPublicId(row.publicId)} />
      </SgStack>
    ),
  },
  // ...business columns...
  {
    columnId: "entity-actions",
    header: "Acoes",
    body: (row) => (
      <div className="row-actions">
        {canEdit ? (
          <SgButton appearance="ghost" severity="secondary" iconOnly
            aria-label={`Editar ${row.name}`} title={`Editar ${row.name}`}
            leftIcon={<Edit3 size={16} />}
            onClick={() => router.push(`/<module>/<entity>/<entity>_edit?publicId=${row.publicId}`)} />
        ) : null}
        {canDelete && !isProtected(row) ? (
          <SgButton appearance="ghost" severity="danger" iconOnly
            aria-label={`Excluir ${row.name}`} title={`Excluir ${row.name}`}
            leftIcon={<Trash2 size={16} />} onClick={() => setToDelete(row)} />
        ) : null}
      </div>
    ),
  },
];
// <SgDatatable dataKey="publicId" ... />   (never dataKey="id")
```

The lists of the boilerplates (users, roles, models, currencies, exchange, billing, subscriptions, audit, self-enter, home) still use `dataKey="id"` and numeric ids (`row.id` in routes such as `.../retry`); when you reuse any of them as a model, convert to `publicId` (rule BE-30) instead of copying the numeric id. Delete always opens the confirmation dialog. Do not replace the pencil and the trash can with other icons or text buttons. Source: the users list of the report admin (`seedgrid-report`, commit `8cd5f02c`).

> **Version of `@seedgrid/fe-components`.** The examples above use `enabled` on `SgButton` and on `confirmButton`/`cancelButton`, as in the current components. From `@seedgrid/fe-components` `2026.11.15` (the version of the boilerplates and of the report) `enabled` is the API; projects created before that pin `2026.10.0` or older, which only accept `disabled` (`tsc` fails with `enabled`). Check the version in `package.json` before typing these props: update the package or use `disabled`. Also from `2026.11.x`, `SgInputNumber` and `SgInputCurrency` deliver `number | null` in `onChange` (not a string); keep a text state with the helper `numberToText` from `lib/format.ts` when the screen stores strings.
>
> `PublicIdCell` and `DatatableSkeleton` are helpers of the projects, not components of the package. If the project does not have them, create them in `app/components/` (a `PublicIdCell` renders the last 5 characters of the `publicId` with the copy button above, with `white-space: nowrap`) instead of inventing another pattern.

## Masked fields, back end and checks (learned in the pilot)

- **Fields with a mask** (CPF, CNPJ, phone, WhatsApp, postal code, e-mail) use the specific component (`SgInputCPF`, `SgInputCNPJ`, `SgInputPhone`, `SgInputPostalCode`, `SgInputEmail`) and the request sends the value as the product defined. By default send the masked value and store it masked (owner, 2026-11-18); only a product that already stores digits (the `seedgrid-report`) strips the mask before the call. Do not strip the mask on your own.
- **Use `react-hook-form` with the SeedGrid fields and do not reimplement CPF, CNPJ, phone, postal code or e-mail validation (FE-28).** From the `@seedgrid/fe-components` version that brings T1s of P210 (not published yet), the masked fields (CPF, CNPJ, CPF/CNPJ, phone, postal code, e-mail) block the submit of an invalid value inside a `<form>` with `react-hook-form` (even with `noValidate`), through `setCustomValidity` plus a `validate` rule; `disabled`/`readOnly`/`<fieldset disabled>` do not block. The page needs no validation of its own for them. (The Flutter side is `sg-crud-front-flutter`: `SgForm` + `handleSubmit`.)
- **Back end:** the AIDLC creates the back end, the admin and the front together (start with `sg-crud-back`). The permissions (`<ENTITY>_READ/CREATE/UPDATE/DELETE`) are created by the back-end migration; the front only gates the screen and the menu. If the back end is not there yet, say so and follow the standard contract (`/<entity>` with `{ items, total, page, size }` and only `publicId`) instead of inventing another.
- **Load failure never looks like an empty list.** The `SgDatatable` already shows its own empty message, so on a failed request show the error notice (with a retry) and **hide the table**; do not render the table with "Nenhum registro". `ListLoadError` is not a component of the package or of the boilerplates: do not require it.
- **Row-actions wrapper:** use `SgStack` (the classes `row-actions` and `plan-actions-cell` have no CSS in the admin).
- **Type-check** in **every** app of the project (`admin/`, `frontend/`, etc.), not only `frontend/`. If `next build` fails on a BOM in a `fe-theme` JSON after `pnpm install --ignore-scripts`, run `node scripts/strip-bom-seedgrid.mjs`.

## Business days is one screen (FE-38)

O calendário da empresa (feriados, semana de trabalho, exceções) **não é CRUD**: não gere `holiday_list`, `holiday_edit`, `week_profile` e afins. Os boilerplates já trazem a tela única `app/dias-uteis/page.tsx` (regra FE-38); mantenha-a e só adapte textos. Produto novo que precisa de dias úteis usa essa tela e a extension `business-days`.

## Permission Standard

- Hide menu entries if the user lacks view permission.
- Hide create/edit/delete actions if the user lacks the corresponding permission.
- If the page is opened without permission, render a proper blocked state (a `Shell` with a
  "Sem permissao" card) instead of failing.
- Permissions are checked in the UI **and** enforced by the backend; the UI gate is only for
  usability.

## Error And Fallback Standard

- A load failure must never look like an empty list. Keep the error in its own state and render
  `ListLoadError` (with a retry) **instead of** the table; do not fall through to "Nenhum registro
  encontrado".
- If the backend is unavailable or the session is invalid, proxy routes return the real error status
  as `problem+json` (use the project's `problemResponse`), never a `200` with an empty page.
- Show the message from the backend with `extractApiErrorMessage`, falling back to a generic
  user-facing text.
- Avoid uncaught runtime failures: every request has a `catch` that ends in a visible state.
