# Live continuity review input

CQ-12 A source as shipped in the isolated CQ-13 A bundles. Use Node 24 with LF source files.
From this directory run:

    node compose.cjs <pinned-CQ-10-directory>
    node route.test.cjs

The first command uses the existing module locator and pins.json to check both inputs, eight module replacements and both outputs in memory. CQ-10 is an external prerequisite. Distribution assets and the private integration harness are excluded. The second command uses the repository's simulated database and needs no extension or network.

A new target on the same document shares the outstanding read constraint. The fixture contrasts settled and uncertain dispatch. The synthetic database version shim exercises store decisions only. Native restart, actual playback and end-to-end SPA remain outside this test. No diagnostic overlay is included.
