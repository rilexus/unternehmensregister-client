# Failure report format

`saveFailureReports()` writes one JSON file for each failed flow, named `<time>-<flow>.json`, and
keeps the newest 50 by default. It saves a report only when the outermost flow fails because of a
lookup, and not when the flow was stopped.

| Field                           | Value                                                                                                                                                                                                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `at`                            | When the flow failed, as an ISO time.                                                                                                                                                                                                                                                        |
| `version`                       | The project's version, or null. The code might have changed since an older version.                                                                                                                                                                                                          |
| `flow`                          | The outermost flow.                                                                                                                                                                                                                                                                          |
| `path`                          | The flows and steps that were running, innermost last, such as `["search", "open the results"]`. Search the flows for a step's label to find it.                                                                                                                                             |
| `message`                       | The flow's error message.                                                                                                                                                                                                                                                                    |
| `diagnosis`                     | `{ kind, reason }`: why the lookup failed. See [Diagnosis kinds](#diagnosis-kinds).                                                                                                                                                                                                          |
| `query`                         | What the lookup searched for. See [Query kinds](#query-kinds).                                                                                                                                                                                                                               |
| `count`                         | How many elements matched: 0, or more than 1 where the lookup expected one. For `verify` with `disappears`, 1 means that the element was still there.                                                                                                                                        |
| `url`, `language`, `readyState` | The tab's address, its `lang` attribute, and its `document.readyState`.                                                                                                                                                                                                                      |
| `tree`                          | The accessibility tree of the element that the lookup searched inside, or of the whole page. It has one element per line, indented by depth, such as `  button "Search"`. It leaves out ignored elements, unnamed wrappers, and text that repeats its parent's name, and stops at 500 lines. |
| `profileDir`                    | The Chrome profile that the flow used, or null.                                                                                                                                                                                                                                              |
| `rules`                         | The project's `PageRules` at the time, which the diagnosis is based on.                                                                                                                                                                                                                      |

## Diagnosis kinds

`diagnoseFailure()` checks these in order:

| `kind`                 | When                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `off-site`             | The address isn't on the origin of any of the `rules`, or isn't a web page.                                      |
| `checkpoint`           | The path is one of the site's `checkpointPaths`, or below one.                                                   |
| `signed-out`           | The path is one of the site's `loginPaths`, or below one.                                                        |
| `not-loaded`           | `readyState` wasn't `complete`.                                                                                  |
| `unsupported-language` | The site's rules list `languages`, and the page's `lang` isn't one of them. An empty `lang` counts as supported. |
| `broken-lookup`        | None of the others.                                                                                              |

## Query kinds

| `by`                                   | Fields                                     | Comes from                                                                                                                                                                                                                                                   |
| -------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `role`                                 | `role`, `name`, `exact`                    | A role query. `name` is a text or a list of texts.                                                                                                                                                                                                           |
| `labelText`, `text`, `placeholderText` | `text`, `exact`                            | The queries by text.                                                                                                                                                                                                                                         |
| `id`, `testId`                         | `id`, `testId`                             | The queries by `id` and `data-testid`.                                                                                                                                                                                                                       |
| `selector`                             | `selector`                                 | A locator's candidate with a CSS selector.                                                                                                                                                                                                                   |
| `helper`                               | `what`, `misses`                           | `waitForValue()` timed out because its lookup returned null. `what` names the element. `misses` lists the locators that found nothing on the last attempt, in order. It's missing if every locator found its element, or if the lookup doesn't use locators. |
| `verify`                               | `clicked`, `expected`, `locator`, `misses` | `clickAndVerify()` clicked the element that `clicked` finds, but `locator` didn't appear or disappear, as `expected` says. Usually, `clicked` found the wrong element. Check `locator` too.                                                                  |

Each entry of `misses` is `{ locator, notFound }`. `locator` is the whole locator, and `notFound`
is the intent of the part that found nothing: the locator's own, or that of a `within`.

When the code tries a second locator after the first finds nothing, `misses` lists both. Fix the
last one first.
