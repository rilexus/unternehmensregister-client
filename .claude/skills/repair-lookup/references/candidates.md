# Write lookups that last

## What to find elements by

Use the first of these that works:

1. Role and accessible name: `role`
1. Label text, for form fields: `labelText`
1. Placeholder text: `findByPlaceholderText`
1. Text, for elements that aren't interactive: `findByText`
1. Test ID: `testId`
1. ID or CSS selector: `id` or `selector`

Never use generated class names or IDs, such as `button_button__x7Yz` or `_R_2539_`. They can
change with every release of the site.

For an element without a name of its own, use its role and where it is before you use a test ID or
a selector. Search inside a named element with `within`, or check its neighbors with `where`.

Names depend on the language. Copy them from the page in each supported language. In a role query,
`name` can be a list, such as `["Search", "Suchen"]`, and matches any of the names.

## Candidates

A locator's candidate is `{ query, where?, args? }`:

- `query` is a query as data, by `role`, `labelText`, `testId`, `id`, or `selector`. For
  placeholder text and other text, use a `role` or `selector` query with a `where` that checks it.
- `where` is a function, as a string. It runs in the page with each match as `this`, and keeps the
  matches for which it returns true. It can't use variables from your code.
- `args` holds the arguments for `where`, as JSON values.

This locator finds a form's search button in two languages, with a selector as the last resort:

```ts
import type { Locator } from "@rilexus/browser";

export const searchButtonLocator: Locator = {
  intent: "the search form's submit button",
  within: {
    intent: "the search form",
    candidates: [{ query: { by: "role", role: "search", exact: true } }],
  },
  candidates: [
    { query: { by: "role", role: "button", name: ["Search", "Suchen"], exact: true } },
    {
      query: { by: "selector", selector: "button[type=submit]" },
      where: "function () { return this.checkVisibility(); }",
    },
  ],
};
```

## Change a locator

- Put the new candidate where it belongs in the order above. Keep the old one, so that the flow
  still works on pages with the old layout. Remove it only if it can match the wrong element now.
- Fix the part that `notFound` names. A change to a shared `within` affects every locator inside it.
- Use `where` only to check what the element is. Check its state, such as whether a button is
  disabled, after `locate()`. Otherwise, `locate()` skips a disabled button and returns the next one.
- A selector also finds hidden elements, which a role query leaves out. Check visibility in `where`.
- `where` runs on every match, and again every 250 ms while a flow waits. Narrow the search with
  `within` or a selector first.
- Use `verify` only for clicks that can be undone, such as opening a dialog. A click that publishes
  or sends something must never fail after it happened.
- Update the comment above the locator if it says how the element is found.
