# Builds the page and publishes it to the VPS (ssh host alias "vps2", folder /opt/frailejon).
# Run from PowerShell, so Windows OpenSSH (with its agent) is used.
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
function Invoke-Step($cmd) { & $cmd; if ($LASTEXITCODE -ne 0) { throw "failed: $cmd" } }
try {
  Invoke-Step { cmd /c "npm run -s web:build 2>&1" }
  Invoke-Step { ssh vps2 "mkdir -p /opt/frailejon/site && rm -rf /opt/frailejon/site/assets /opt/frailejon/site/index.html" }
  Invoke-Step { scp deploy/compose.yaml deploy/nginx.conf vps2:/opt/frailejon/ }
  Invoke-Step { scp -r web/dist/index.html web/dist/assets vps2:/opt/frailejon/site/ }
  # scp from Windows keeps restrictive modes on folders; nginx must be able to read them.
  Invoke-Step { ssh vps2 "chmod -R a+rX /opt/frailejon/site && cd /opt/frailejon && docker compose up -d && docker compose ps --format '{{.Name}} {{.Status}}'" }
} finally { Pop-Location }
