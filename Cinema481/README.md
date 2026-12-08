# Cinema Box Office

Extract the entire ZIP and open `index.html` in a current browser such as Chrome
or Edge. Keep `index.html`, `styles.css` and `Cinema481/` together. The demo
uses plain HTML, CSS, JavaScript and system fonts. It runs offline without
installing dependencies.

## Publish with GitHub Pages

1. Create a public GitHub repository and initialize it with a README.
2. On its Code tab, choose **Add file → Upload files**. Drag in the extracted
   files and folders so `index.html` is at the repository root. Commit to `main`.
3. Open **Settings → Pages** and set **Source** to **Deploy from a branch**.
   Choose `main` and `/(root)`, then click **Save**.
4. Once deployment finishes, open **Settings → Pages → Visit site** and copy
   the URL to share the demo.

See [GitHub’s publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Source layout

- `index.html` contains the page shell and loads the scripts in order.
- `styles.css` controls layout, component styling, and print styles.
- `Cinema481/js/state.js` defines training data, shared state, and browser storage.
- `Cinema481/posters/` holds the artwork. To swap an image, upload the replacement and
  update that film’s `poster` filename in `Cinema481/js/state.js` if the name changed.
- `Cinema481/js/ui.js` provides shared controls, navigation, and rendering.
- `Cinema481/js/programme.js` handles dashboard screenings, the film-title carousel and catalogue.
- `Cinema481/js/ticket-sales.js`, `Cinema481/js/payments.js`, and `Cinema481/js/tickets.js` cover the sale and handoff.
- `Cinema481/js/guest-services.js` handles admissions, ticket changes, cases, and equipment.
- `Cinema481/js/operations.js` handles food handoff, analytics, and manager workflows.
- `Cinema481/js/session.js` handles demo sign-in, role sessions, and the idle lock.
- `Cinema481/js/main.js` registers event handlers and starts the workspace.

## Demo data

Sign in with one of the demo accounts below. Enter the role name or code as
your username. Use the code as your password.

| Role | Demo code |
| --- | --- |
| Ticket Staff | `ticketstaff` |
| Guest Services | `guestservices` |
| Supervisor | `supervisor` |

To change roles, choose **Sign out** and sign in with the other account. Food
deliveries are handled from the Ticket Staff dashboard.

For a fresh run, Help & shortcuts has a Reset training records action. The demo
PIN is 1234. Ticket records and settings are stored in the current browser.
The sign-in is a browser-only simulation for the prototype.
Payments and printer confirmations are simulated. The demo QR is the same on
each ticket. For admission, enter the seat reference printed beneath it.
Camera scanning for other codes requires a browser with camera and code-reading support.
