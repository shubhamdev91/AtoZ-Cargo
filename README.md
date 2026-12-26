# AtoZ-Cargo

A phone tool to enter transport expenses against an LR (GR) number with a reason, approve them, and make sure each one reaches the customer's bill. The backend is a Google Sheet.

**Operator** picks the LR, the type, the amount and the reason, and gets a slip (E-1001) to send on WhatsApp. **Approver** checks the slip in the app, decides if the customer pays, approves, and marks it paid. The Sheet shows the same entry by LR, by bill and by customer.

- Set it up: [docs/SETUP.md](docs/SETUP.md)
- Try it on this computer with made-up data: `npm run dev`
- Tests: `npm test`, and `npm run test:screens` (needs Playwright)

| Folder | What is in it |
|---|---|
| `public/` | The app. `core.js` holds all the rules and is shared with the Sheet |
| `api/rpc.js` | The one server function: keeps the key secret and the login in a signed cookie |
| `apps-script/` | The Google Sheet side. `AtoZ.gs` is the file to paste, made by `npm run build` |

Never put customer, bank or billing data in this repository.
