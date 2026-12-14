# nginx (prod)

Nginx configuration for the production Docker deployment of cheesyman.com.

## Files

| File | Description |
|---|---|
| `nginx_docker.conf` | Active production config — redirects HTTP to HTTPS, terminates SSL, serves static HTML, and reverse-proxies API routes to Node.js containers with 5-minute response caching |

## Deployment

Changes to `nginx_docker.conf` merged to `main` are deployed by `.github/workflows/deploy-prod.yaml`. The workflow stages the file on the server, validates it with `nginx -t` inside the running container, overwrites the live file in place (same inode, so the single-file bind mount picks it up), then reloads nginx. A config that fails validation fails the workflow and leaves the running nginx untouched.

## Proxy Routes (`nginx_docker.conf`)

| Location | Proxies To | Container Port |
|---|---|---|
| `/cfb_api/` | `cfb_main_app` | 3001 |
| `/matchup_api/` | `cfb_matchup_app` | 3002 |
| `/cbb_api/` | `cbb_main_app` | 3003 |
| `/raceschedule/` | `race_schedule_app` | 3004 |
| `/` | Static HTML (`/usr/share/nginx/html`) | — |

## SSL

Certificates are managed by Let's Encrypt and mounted read-only from `/etc/letsencrypt` on the host. Renew with `certbot renew` on the host server.
