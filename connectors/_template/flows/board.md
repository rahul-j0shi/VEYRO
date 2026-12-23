# Example Board (Claude in Chrome)

The steps Claude follows on this site, read right before working on it. Keep it to what is
specific to the site; the general rules (gates, screening, answers) live in the skills.

1. **Signed in?** Open the `signedInCheck` page. A login page means signed out:
   `node bin/veyro.mjs login set example-board out "<what showed it>"` and stop.
2. **Search**: the site's own filters for role, experience and location; newest first.
3. **Read cards** with the card script from `descriptor.cards`, then pass its lines to
   `node bin/veyro.mjs cards example-board -`: it screens and stores them, and prints the ones worth opening.
4. **Apply** (apply flow only): open the job, fill the form from the run brief's facts and
   the answer bank, run `node bin/veyro.mjs claim '<json>'` right before the final click and
   `node bin/veyro.mjs confirm <id> '<json>'` right after, with the site's success text.
5. **Quirks**: write down anything surprising you find here, for the next run.
