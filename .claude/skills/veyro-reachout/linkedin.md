# LinkedIn notes and DMs (Claude in Chrome)

Never comment on, like, react to, repost or share a post. Never send a connection
request without a note, an InMail, or anything from a paid feature.

1. **Claim**: `node bin/veyro.mjs outreach claim <id>`. Refused → leave it. Wait (exit 4) → wait, then claim again.
2. Open the person's profile (`/in/<slug>/`, the outreach `target`). Read the degree badge and the top-card buttons:
   - **"Message" primary and "1st"** → connected → step 4.
   - **"Connect"** (or "More" → "Connect", or "Follow" primary with Connect under "More") → step 3.
   - **"Pending"** → invite already sent → `confirm <id> '{"status": "skipped", "error": "invite already pending"}'`.
3. **Connect with a note**: Connect → **Add a note** → type the drafted note (≤200 characters; Rahul's account is free) → **Send** → the button turns "Pending" → `confirm <id> '{"status": "invite_sent"}'`.
   - "You've reached the monthly limit for personalised invitations", or LinkedIn asks for the person's email → `confirm <id> '{"status": "needs_you", "error": "<what LinkedIn said>"}'` and **stop sending invites for the rest of the run** (list the remaining leads with their note text).
   - The safety check blocks the Send click → `needs_you` with that reason; don't work around it.
4. **Message (1st-degree only)**: Message → type the drafted DM into the `[contenteditable=true]` box (`document.execCommand('insertText')` or the type action, **no newline keypress**: Enter can send early).
   - The post asked to be DMed ("DM me", "message me", "inbox me"), or it's a referral ask to a 1st-degree connection → **Send** → the message appears in the thread → `confirm <id> '{"status": "sent"}'`.
   - Rahul asked for drafts only → close the conversation window so LinkedIn keeps the draft → `confirm <id> '{"status": "dm_drafted"}'`.
5. Wait ~5 s between people (the claim also paces).
