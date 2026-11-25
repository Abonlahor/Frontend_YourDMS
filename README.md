# YourDMS

Responsive Vietnamese-language frontend for the YourDMS API. The application uses Node.js built-in modules only; no dependency installation is required.

## Requirements

- Node.js 18 or newer
- YourDMS backend API URL

## Run locally

PowerShell:

```powershell
$env:API_BASE_URL = "http://localhost:5000"
$env:PORT = "3000"
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `API_BASE_URL` to the backend origin (without an `/api` suffix). The Node.js server serves the frontend and proxies `/api/*` requests to that configured backend, forwarding the browser's Bearer token. The frontend never hardcodes a deployment URL.

If `API_BASE_URL` is unset, the site displays a configuration notice and API requests return a visible setup error. `npm run dev` starts Node's built-in watch mode.

## Included screens

- Login and current-user session (`/api/auth/login`, `/api/auth/me`)
- Dashboard and sales report
- Contacts, leads, orders, employees/KPIs, attendance, approvals and electronic invoices
- Communications messages and integration logs
- POSM list/map view
- Admin-only user creation and audit log

Desktop uses the full sidebar and tables, tablet collapses the navigation, and mobile uses a navigation drawer, stacked forms and card-style table rows. Unsupported provider actions (invoice issue and sending messages) are never presented as successful operations.

The UI follows the API capabilities described in [All_api.md](./All_api.md); backend search/filter/CRUD operations are only used where documented.
