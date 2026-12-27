# Bluff!

[Play online](https://card-games.intelligentape.online)

Play solo against three bots or create a room and share its URL or six-character code. Use distinct browser profiles or devices for each player. Refresh the same URL in the same profile to reconnect. Anyone with the code can join before the deal.

The host deals to 2–6 players. Choose a rank and submit any number of cards from one to your entire hand. Each play is shuffled automatically before entering the pile. The challenge positions stay fixed after that shuffle. Earlier cards stay separate and your hand stays sorted. Later plays must claim the same rank until the pile clears. Only the player immediately following a play can challenge it. A pass closes the challenge. Pick one face-down card from that play. A matching rank makes the challenger take the entire pile, even if other cards were bluffs. A mismatch makes the player who submitted the cards take it. Only the chosen card is revealed. Everyone must pass consecutively, including the last player to play cards. Any new play restarts the count. After all passes, the pile clears and the last contributor leads again. Challenge a final play or accept the win.

## Development

Run `node test.mjs` with Node 22+. No packages are required. The tests exercise the browser game engine and a simulated Room storage adapter.

The ES module Worker entry point is `worker.mjs`. It serves the page, validates requests and exports the Room Durable Object. Bind ROOMS to Room with a SQLite migration (v1, already applied on the deployed Worker card-games). Compatibility date 2026-03-01. The live Worker was deployed directly via Cloudflare's API. Git pushes alone do not deploy changes.

Active tabs poll every 2.2 seconds. Rooms expire two hours after the last non-sync action. Leaving explicitly ends the current deal for everyone. Closing the tab preserves the seat until the room expires. There is no turn timeout.
