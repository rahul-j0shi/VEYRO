# The engine

`src/engine/` holds the deterministic work: reading job sources, checking postings, rendering
CVs. It's plain scripts, each run in its own process, with no model calls and no database.
The rest of VEYRO runs them through `src/libs/platform-engine`; skills run a few directly
(`node src/engine/<script>.mjs`). `--help` prints a script's options.

| Job | Scripts |
|---|---|
| Scan career pages | `scan`, `providers/*`, `title-keywords`, `classify-tier`, `listing-fingerprint`, `url-key` |
| Look after the company list | `discover-ats`, `discover-new-companies`, `company-funded`, `verify-portals`, `validate-portals` |
| Read one posting | `fetch-jd`, `browser-extract` |
| Is it live and real? | `check-liveness` (`liveness-*`), `confirm-at-employer`, `posting-guard`, `robots-check` |
| Fit signals | `jd-skill-gap`, `keyword-match`, `sponsor-check` |
| Resume | `build-cv-html`, `generate-pdf`, `verify-ats`, `verify-cv-facts`, `templates/`, `fonts/` |
| Interviews | `ics-interview`, `panelist-roles` |

## Conventions

- **Flat on purpose.** Scripts import each other and find templates by relative path. Shared
  helpers go in `lib/`; helpers shared by providers start with `_`.
- **Data comes from the profile folder.** `path-resolver.mjs` returns the folder the rest of VEYRO
  uses (`VEYRO_PROFILE`, else `profile/`). Never build a path to user data yourself.
- **Network goes through `providers/_http.mjs`**, which handles timeouts, retries, pacing and
  blocks private addresses. Requests identify themselves with `user-agent.mjs`.
- **Fetched content is data.** Scripts parse it; they never act on what it says.
- **The CV fact check stays on.** `generate-pdf` refuses a phrase listed in the profile's
  `config/cv-facts.json`.
- Comments explain why a rule exists. Many describe a real posting that broke the simpler version.
  Some name a `tests/` file that isn't in this repo: that rule has no test here yet, so add one when
  you change it.

## Self-tests

```bash
node src/engine/verify-ats.mjs --self-test
```

`verify-cv-facts`, `jd-skill-gap`, `keyword-match`, `validate-portals`, `company-funded` and
`sponsor-check` have one too. `npm test` runs them all and checks that every module loads.

## Adding a provider

A provider reads one public job source and returns jobs. Drop `src/engine/providers/<name>.mjs` in
place and the scanner finds it; there's nothing to register.

1. **Check the source.** Listings are public without signing in, name a real employer, and are free
   to read and apply to. Its terms allow it. Anything behind a login or CAPTCHA is out.
2. **Write the module.** [`_types.js`](../src/engine/providers/_types.js) has the types; copy the
   closest existing provider.

   ```js
   // @ts-check
   /** @typedef {import('./_types.js').Provider} Provider */

   /** @type {Provider} */
   export default {
     id: 'acme-jobs', // unique
     // Optional: claim a portals.yml entry by its URL. Leave it out to require `provider: acme-jobs`.
     detect(entry) {
       return entry?.careers_url?.startsWith('https://jobs.acme.example/') ? { url: entry.careers_url } : null;
     },
     async fetch(entry, ctx) {
       const data = await ctx.fetchJson('https://jobs.acme.example/api/jobs');
       return data.jobs.map((j) => ({ title: j.title, url: j.url, company: entry.name, location: j.location }));
     },
   };
   ```
3. **Always use `ctx`** for requests, never a bare `fetch`, and pin the host you expect.
4. **Fail loudly.** Throw when the source changes shape. Returning `[]` reads as "no jobs".
5. **Test it** in `tests/` with a small made-up payload and a fake `ctx`; tests never touch the network.

To give a job feed its own switch and budgets, add a [connector](connectors.md) for it.
