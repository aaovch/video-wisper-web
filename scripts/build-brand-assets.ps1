# Rebuild committed web assets locally. The site build never needs Drive or Sharp.
param([string]$Source)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path -LiteralPath (Join-Path $root '.codex/art/node_modules/sharp'))) {
    npm.cmd install --no-audit --no-fund --prefix (Join-Path $root '.codex/art') sharp@0.35.6
    if ($LASTEXITCODE) { throw 'Cannot install the local image encoder' }
}
node (Join-Path $PSScriptRoot 'build-brand-assets.mjs') $Source
if ($LASTEXITCODE) { throw 'Artwork export failed' }
