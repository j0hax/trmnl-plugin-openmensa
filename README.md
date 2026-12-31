# OpenMensa

A [TRMNL](https://trmnl.com) plugin for ePaper displays, connected by
[GitHub Sync](https://help.trmnl.com/en/articles/15977899-github-sync): every save in TRMNL lands here as a commit.

<img width="150" alt="image" src="https://trmnl.com/images/brand/badges/light/works-with-trmnl/trmnl-badge-works-with-light.svg" />

Shows the menu of any [openmensa.org](https://openmensa.org) canteen for today — or the next
open day when the canteen is closed — grouped per counter, with prices for your price group
and vegan/vegetarian markers. Labels are available in English and German.

### Configuration

| Field | Meaning |
|---|---|
| Mensa ID | Numeric id of your canteen, find it at [openmensa.org](https://openmensa.org) |
| Language | `English` or `Deutsch` — weekday, prices and all labels |
| Price Group | Which price to show per meal: students, employees, pupils, others |

### Develop locally

Templates and settings live in [`src/`](src/), ready for [trmnlp](https://github.com/usetrmnl/trmnlp):

```sh
gem install trmnlp_preview
trmnlp serve
```

Render static previews for every layout:

```sh
trmnlp build --png
```

### Tests

Put RSpec files in `tests/` and run them with fake APIs, a fixed clock and every TRMNL device.
See [Testing plugins](https://github.com/usetrmnl/trmnlp#testing-plugins):

```sh
trmnlp test --report report
```

### Discoverability

Add the `trmnl` topic to this repo so other TRMNL plugin builders can find it.
