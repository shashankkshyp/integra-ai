# URL-Synced Filtering and Pagination

Meetings and Agents keep their list filters in the URL. The URL is the shared
state between the Next.js server render, the hydrated client query, and browser
navigation, so a filtered or paginated list can be refreshed or shared by URL.

## URL state and server/client data flow

The root layout wraps the application in `NuqsAdapter` from
`nuqs/adapters/next` ([`src/app/layout.tsx`](../src/app/layout.tsx)). This
connects nuqs to the Next.js App Router so its query-state hooks can read and
update the URL.

Each list has one parser definition in its `params.ts`, built with nuqs
server-side parsers. `createLoader(filtersSearchParams)` exports
`loadSearchParams`, which receives the page's asynchronous `searchParams` and
returns the parsed filter values. The Server Component spreads those values
into the matching tRPC `getMany.queryOptions` call and starts
`queryClient.prefetchQuery`. It then dehydrates the query cache inside a
`HydrationBoundary`.

The hydrated client view calls `useSuspenseQuery` with the same tRPC procedure
and the current filter values from its nuqs hook. The filter values therefore
form the query input on both sides. Updating a nuqs state hook synchronizes
those values to the URL; the updated state also changes the client query input.

```mermaid
flowchart TD
  URL["URL query parameters"] --> SP["Next.js Server Component searchParams"]
  SP --> PARSE["loadSearchParams / filter parsing"]
  PARSE --> PREFETCH["queryClient.prefetchQuery"]
  PREFETCH --> HYDRATE["HydrationBoundary"]
  HYDRATE --> QUERY["Client useSuspenseQuery"]
  QUERY --> STATE["nuqs useQueryStates / filter state"]
  STATE --> SYNC["URL synchronization"]
  SYNC --> URL
```

### Meetings filters

[`src/modules/meetings/params.ts`](../src/modules/meetings/params.ts) defines
the server loader's parser map. The same parsers are used by
[`useMeetingsFilters`](../src/modules/meetings/hooks/use-meetings-filter.ts)
on the client.

| Key | URL parser / value type | Default |
| --- | --- | --- |
| `search` | `parseAsString`; string | `""` |
| `page` | `parseAsInteger`; number | `DEFAULT_PAGE` (`1`) |
| `status` | `parseAsStringEnum(Object.values(MeetingStatus))`; `MeetingStatus` value or `null` | `null` when unset; allowed values are `upcoming`, `active`, `completed`, `processing`, and `cancelled` |
| `agentId` | `parseAsString`; string | `""` |
| `from` | `parseAsString`; string | `""` |
| `to` | `parseAsString`; string | `""` |

The string and integer parsers explicitly use `clearOnDefault: true`. `status`
has no explicit parser default; an unset value is `null`. The date values are
strings: the current date-range UI stores ISO timestamps (start/end of day) or
an empty string.

The shared filter type is
`MeetingsFilterState` in [`src/lib/filters.ts`](../src/lib/filters.ts): its
fields are `search: string`, `page: number`, `status: string | null`,
`agentId: string`, `from: string`, and `to: string`. The status URL parser
restricts its non-null values to `MeetingStatus`.

### Agents filters

[`src/modules/agents/params.ts`](../src/modules/agents/params.ts) defines
the Agents server parser map, also mirrored by
[`useAgentsFilter`](../src/modules/agents/hooks/use-agents-filter.ts).

| Key | URL parser / value type | Default |
| --- | --- | --- |
| `search` | `parseAsString`; string | `""` |
| `page` | `parseAsInteger`; number | `DEFAULT_PAGE` (`1`) |

`AgentsFilterState` in [`src/lib/filters.ts`](../src/lib/filters.ts) has
`search: string` and `page: number`. Agents does not currently define URL
parameters for `status`, `agentId`, `from`, or `to`.

### Parsing, prefetching, and hydration

Both list pages accept `searchParams` as `Promise<SearchParams>` and call
`await loadSearchParams(searchParams)` before prefetching:

- [`src/app/(dashboard)/meetings/page.tsx`](../src/app/(dashboard)/meetings/page.tsx)
  spreads the parsed fields into `trpc.meetings.getMany.queryOptions`.
- [`src/app/(dashboard)/agents/page.tsx`](../src/app/(dashboard)/agents/page.tsx)
  spreads them into `trpc.agents.getMany.queryOptions`.

Each page dehydrates that query client into a `HydrationBoundary`. The client
views then read the current nuqs filter state and pass it to the same tRPC
query:

- [`src/modules/meetings/ui/views/meetings-view.tsx`](../src/modules/meetings/ui/views/meetings-view.tsx)
  uses `useMeetingsFilters` and
  `trpc.meetings.getMany.queryOptions({ ...filters })`.
- [`src/modules/agents/ui/views/agents-view.tsx`](../src/modules/agents/ui/views/agents-view.tsx)
  uses `useAgentsFilter` and
  `trpc.agents.getMany.queryOptions({ ...filters })`.

`pageSize` is not currently part of either URL parser or filter hook. The
tRPC procedures provide its default instead.

## Filter update and reset helpers

[`src/lib/filters.ts`](../src/lib/filters.ts) contains the filter state types
and update helpers. The hooks wrap nuqs `setQueryStates` with the corresponding
resolver, so callers can pass an object or an updater function.

| Export | Signature / behavior |
| --- | --- |
| `MeetingsFilterState` | Interface: `search: string`, `page: number`, `status: string \| null`, `agentId: string`, `from: string`, `to: string`. |
| `AgentsFilterState` | Interface: `search: string`, `page: number`. |
| `resolveMeetingsFilterUpdate` | `(oldState: MeetingsFilterState, update: Partial<MeetingsFilterState> \| null \| ((old: MeetingsFilterState) => Partial<MeetingsFilterState> \| null)) => Partial<MeetingsFilterState> \| null`. Resolves an updater and sets `page` to `DEFAULT_PAGE` when `search`, `status`, or `agentId` changes, unless the update already includes `page`. A `null` update remains `null`. |
| `resolveAgentsFilterUpdate` | Same update shape for `AgentsFilterState`; resets `page` only when `search` changes and the update does not include `page`. A `null` update remains `null`. |
| `hasActiveMeetingsFilters` | Accepts `Pick<MeetingsFilterState, "search" \| "status" \| "agentId" \| "from" \| "to">`; returns whether any of those five filter values is truthy. It does not consider the page. |
| `getResetMeetingsFilters` | Returns `Partial<MeetingsFilterState>` with `search: ""`, `status: null`, `agentId: ""`, `from: ""`, `to: ""`, and `page: DEFAULT_PAGE`. |
| `useMeetingsFilters` | Returns the filter state and a nuqs setter wrapped with `resolveMeetingsFilterUpdate`; re-exports `MeetingsFilterState` and `resolveMeetingsFilterUpdate`. |
| `useAgentsFilter` | Returns the filter state and a nuqs setter wrapped with `resolveAgentsFilterUpdate`; re-exports `AgentsFilterState` and `resolveAgentsFilterUpdate`. |

Pagination reset is not identical for every meeting filter. Search, status,
and agent changes are reset by `resolveMeetingsFilterUpdate`. The date-range
control explicitly includes `page: DEFAULT_PAGE` when it changes or clears
`from`/`to` in
[`src/modules/meetings/ui/components/meetings-list-header.tsx`](../src/modules/meetings/ui/components/meetings-list-header.tsx).
Other date-range updates do not trigger an implicit reset in the resolver.
The Agents resolver resets pagination on search changes. In both resolvers,
including `page` in an update makes that explicit page value take precedence.

The Meetings Clear filters control uses `hasActiveMeetingsFilters` to decide
whether to display and calls `getResetMeetingsFilters` when clicked. The
Agents header clears `search` and sets `page` to `DEFAULT_PAGE` directly; it
does not use a shared clear helper. The nuqs parsers' `clearOnDefault: true`
options allow their explicit defaults to be omitted from the URL.

## Pagination architecture

The shared list pagination component is
[`src/components/data-pagination.tsx`](../src/components/data-pagination.tsx).
Its `getClampedPage(page: number, totalPages: number): number` computes an
effective total of at least zero, returns page `1` when there are no pages,
and otherwise clamps the requested page to the inclusive range `1..totalPages`.
The component uses that clamped value for its display and button states.

An effect also corrects the actual page through `onPageChange`: if there is at
least one page and the requested page is greater than the total, it requests
the last page; if the requested page is below `1`, it requests page `1`. When
there are zero result pages, the display is `Page 1 of 1` and Next is disabled,
but a positive out-of-range page is not written back by that effect.

| Constant | Value | Use |
| --- | ---: | --- |
| `DEFAULT_PAGE` | `1` | URL parser, filter reset, and tRPC `page` default. |
| `DEFAULT_PAGE_SIZE` | `10` | tRPC `pageSize` default for both list procedures. |
| `MIN_PAGE_SIZE` | `1` | Minimum accepted tRPC `pageSize`. |
| `MAX_PAGE_SIZE` | `100` | Maximum accepted tRPC `pageSize`. |
| `DataPagination` props | `page: number`, `totalPages: number`, `onPageChange: (page: number) => void` | The list view supplies its URL-synced page and the query result's page count; the callback is wired to `setFilters({ page })`. |

These constants are defined in [`src/constants.ts`](../src/constants.ts).
Both `meetings.getMany` and `agents.getMany` validate `pageSize` with
`MIN_PAGE_SIZE` and `MAX_PAGE_SIZE`, default it to `DEFAULT_PAGE_SIZE`, and
default `page` to `DEFAULT_PAGE`. The procedures apply limit/offset pagination
and return `totalPages`; see
[`src/modules/meetings/server/procedures.ts`](../src/modules/meetings/server/procedures.ts)
and [`src/modules/agents/server/procedures.ts`](../src/modules/agents/server/procedures.ts).

`DataPagination` itself does not read or write the URL. The Meetings and Agents
views connect its `onPageChange` callback to their nuqs setter
(`setFilters({ page })`). That setter updates `page` in URL state and changes
the tRPC query input. Previous and Next move by one page within the clamped
display range. The filter hooks' default-clearing behavior applies when a page
update sets `page` back to `DEFAULT_PAGE`.

## Adding a URL-synced filter

Use the existing list's parser map, page loader, filter hook, and tRPC query
input together. For example, to add a string `category` filter to a list,
replace `category` with the real field and accepted domain values as
appropriate:

1. **Define its parser and default.** Choose the nuqs parser matching the
   desired URL value type. For a string with an empty default, follow the
   existing convention:

   ```ts
   category: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
   ```

2. **Add it to that list's `filtersSearchParams`.** Add the parser entry in
   `src/modules/<list>/params.ts`, which is the parser map passed to
   `createLoader`.

3. **Update server-side parsing.** The page already calls
   `loadSearchParams(searchParams)`. Confirm the parsed result includes the
   new field and that its value is valid for the server procedure.

4. **Pass it into query prefetching.** Keep the page's existing spread of
   parsed filters in the list's `queryClient.prefetchQuery` input, or add the
   field explicitly if the query input is intentionally selected.

5. **Add or update the client hook.** Mirror the parser in the matching
   `useQueryStates` object in `src/modules/<list>/hooks/`. Update its filter
   state type/resolver if needed. The list view should continue to pass the
   resulting filter state to its `useSuspenseQuery` tRPC query.

6. **Include it in the tRPC input.** Add a matching validator to the relevant
   `getMany` procedure. For the string example, the validator can follow the
   existing optional-string convention:

   ```ts
   category: z.string().nullish(),
   ```

   Then apply it to the query conditions as appropriate. Keep its input type
   consistent with the URL parser's output.

7. **Reset pagination where appropriate.** Decide whether a change to this
   filter should reset the current page. If it should, update the list's
   resolver to add `page: DEFAULT_PAGE` when the filter changes, unless the
   update already specifies a page. Also account for controls that update
   several filters together, as the Meetings date control does.

8. **Document and test the behavior.** Update this guide and add focused tests
   for parsing/default behavior and pagination reset/clear behavior using the
   existing test conventions. Verify that changing the URL gives the same
   filter input to server prefetch and the hydrated client query.

## Source reference index

- Root adapter: [`src/app/layout.tsx`](../src/app/layout.tsx)
- Shared constants and filter helpers: [`src/constants.ts`](../src/constants.ts), [`src/lib/filters.ts`](../src/lib/filters.ts)
- Pagination component: [`src/components/data-pagination.tsx`](../src/components/data-pagination.tsx)
- Meetings parsers, hook, page, view, procedure: [`params.ts`](../src/modules/meetings/params.ts), [`use-meetings-filter.ts`](../src/modules/meetings/hooks/use-meetings-filter.ts), [`page.tsx`](../src/app/(dashboard)/meetings/page.tsx), [`meetings-view.tsx`](../src/modules/meetings/ui/views/meetings-view.tsx), [`procedures.ts`](../src/modules/meetings/server/procedures.ts)
- Agents parsers, hook, page, view, procedure: [`params.ts`](../src/modules/agents/params.ts), [`use-agents-filter.ts`](../src/modules/agents/hooks/use-agents-filter.ts), [`page.tsx`](../src/app/(dashboard)/agents/page.tsx), [`agents-view.tsx`](../src/modules/agents/ui/views/agents-view.tsx), [`procedures.ts`](../src/modules/agents/server/procedures.ts)
- Meeting filter clearing and date pagination reset: [`meetings-list-header.tsx`](../src/modules/meetings/ui/components/meetings-list-header.tsx)
