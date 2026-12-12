# Builds the page and publishes it to the VPS (ssh host alias "vps2", folder /opt/frailejon).
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
try {
  npm run -s web:build
  ssh vps2 "mkdir -p /opt/frailejon/site && rm -rf /opt/frailejon/site/*"
  scp deploy/compose.yaml deploy/nginx.conf vps2:/opt/frailejon/
  scp -r web/dist/* vps2:/opt/frailejon/site/
  # scp from Windows keeps restrictive modes on folders; nginx must be able to read them.
  ssh vps2 "chmod -R a+rX /opt/frailejon/site && cd /opt/frailejon && docker compose up -d && docker compose ps --format '{{.Name}} {{.Status}}'"
} finally { Pop-Location }
