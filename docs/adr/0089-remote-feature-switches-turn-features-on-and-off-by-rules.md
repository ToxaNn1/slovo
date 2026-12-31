---
summary: A remote Feature Switch is a rule set in the admin and evaluated on the device, turning a feature on or off by Edition, app version, platform, the phone's region, share of readers (the Install id hashed with the rule id as salt), signed-in state, schedule (clock corrected by the `Date` header) and Update channel, with 2–3 variants reported to PostHog; one random Install id, new on reinstall, is the rollout key and the Analytics id; `edition.json` declares `on`, `off` or `unavailable`, and `unavailable` nothing overrides; fetched at launch, on foreground and every 2 min with 304; an unknown rule is skipped; the backend holds a feature on when on for anyone; soft and hard force-update minimums per Edition and platform travel in the rules answer; a one-feature kill switch with a reason, also `pnpm switches off` (amends 0068); amended by 0203: the answer in effect and the shipped answer are two types.
---

# Remote Feature Switches turn features on and off by rules

The backend could once only turn a feature off (ADR 0040, superseded), so every launch, rollout, schedule and test needed a build. The owner wants to do all of that from the admin (spec #1709). Amends ADR 0068.

**Amended by** ADR 0199 (dependencies live in the switch catalogue) and ADR 0203 (the answer in effect and the shipped answer are two types).

## Decision

- **A remote switch is a Rule, evaluated on the device.** It turns one feature on or off for the readers it targets; the first Rule that matches decides, else the Edition's state. Offline, the last Rules hold.
- **The Edition declares `on`, `off` or `unavailable`.** `unavailable` means it has no content or assets for the feature, and no Rule can override it.
- **A feature is in effect only while every switch it depends on is**, whatever the Rules say.
- **An unknown Rule is skipped, not the whole answer**, so a new targeting field does not switch old apps back.
- **One random Install id per install** is the key of rollouts and variants and, with Analytics on, the PostHog id. It belongs to no Account or device id and is never sent in a switch request, a Community Counter or a Mistake Report.
- **A share of readers hashes the Install id with the Rule's id as salt**: a reader stays in as a rollout grows, and two rollouts pick different readers.
- **A schedule uses the device's clock corrected by the server's `Date`**, so a wrong clock still switches on time.
- **Region is the phone's setting**, read offline.
- **A variant is picked on the device** and leaves it only as a property of Analytics events.
- **The app polls** at launch, on each return and every few minutes, with 304 when nothing changed.
- **For the backend a feature on for anyone is on**: it cannot tell which readers have it, and asks for no device facts.
- **Force update**: a soft minimum shows a banner, a hard one blocks. The minimums are per Edition and platform and travel in the Rules' answer.
- **The kill switch turns one feature off over every Rule**, with a reason and an alert. `pnpm switches off` does it when the admin is down. The whole app is stopped by the hard minimum.
- **Every change takes a confirmation and a reason** and is logged (ADR 0088).

## Rejected

- **Evaluating on the backend**: it would need the device's facts in every request, and an offline device would have nothing to evaluate.
- **Silent push**: APNs is not reliable enough for a kill switch.
- **The Account id for rollouts**: it leaves out readers without one and ties a rollout to a person.
- **A rollout id apart from the Analytics id**: two ids that both mean «this install».
- **Region from the store or the IP address**: one needs a store, the other the backend.
- **Trusting the device's clock**: a wrong one would miss a launch date.
- **An unsalted hash**: every 10% rollout would pick the same readers.
- **The minimums in an answer of their own**: one more thing to fetch and keep.
- **A hosted flag service**: the Rules must obey `unavailable` and the dependencies and be in our action log.
- **Two booleans, `enabled` and `available`**: they allow a pair that makes no sense.
