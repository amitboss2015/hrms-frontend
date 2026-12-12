# AWS production snapshot (pre-develop deploy)

This folder is the **exact** frontend that was live on https://chandrahr.in
before the `develop` deploy on 2026-12-12.

- Captured from EC2 backup: `/opt/hrms/backups/20261212-011956/www`
- Original deploy date on server: **2026-03-12**
- Bundles: `assets/index-COTuHP4i.js`, `assets/index-BuDXrvkg.css`
- Branch purpose: preserve production UI features that are not fully represented in `develop`/`main` source history

To serve locally: copy contents to any static host (or nginx root).
