# Run from PowerShell with Hugo and Git installed.
param([string]$Message = "Publish blog")
$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot
try {
    if ((git branch --show-current) -ne "main") { throw "Switch to main before publishing." }
    git diff --cached --quiet
    if ($LASTEXITCODE -ne 0) { throw "Commit or unstage pending changes before publishing." }
    $pages = hugo list published | ConvertFrom-Csv
    if ($LASTEXITCODE -ne 0 -or !$pages) { throw "Could not list published posts." }
    hugo --minify --cleanDestinationDir --destination docs
    if ($LASTEXITCODE -ne 0) { throw "Hugo build failed." }
    New-Item -ItemType File -Path docs/.nojekyll -Force | Out-Null
    git add -- docs
    if ($LASTEXITCODE -ne 0) { throw "Could not stage site." }
    foreach ($page in $pages) {
        if ($page.path -match '^content[/\\]posts[/\\].+\.md$') {
            git add -- $page.path
            if ($LASTEXITCODE -ne 0) { throw "Could not stage post." }
        }
    }
    git diff --cached --quiet
    if ($LASTEXITCODE -eq 1) {
        git commit -m $Message
        if ($LASTEXITCODE -ne 0) { throw "Commit failed." }
    }
    git push origin main
    if ($LASTEXITCODE -ne 0) { throw "Push failed." }
} finally {
    Pop-Location
}
