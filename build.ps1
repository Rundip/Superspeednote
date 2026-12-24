# Super Speed Note build script
# - Uses the C# compiler that ships with Windows (.NET Framework 4.x) - no SDK install needed.
# - Downloads the Microsoft WebView2 SDK package from nuget.org once (cached in .\packages).
# Usage:  powershell -ExecutionPolicy Bypass -File build.ps1 [-Icon]

param([switch]$Icon)

$ErrorActionPreference = 'Stop'
$root   = $PSScriptRoot
$csc    = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$wv2Ver = '1.0.4258.31'
$pkgDir = Join-Path $root "packages\webview2.$wv2Ver"
$dist   = Join-Path $root 'dist'
$assets = Join-Path $root 'assets'
$obj    = Join-Path $root 'obj'

if (-not (Test-Path $csc)) { throw "csc.exe not found: $csc" }
New-Item -ItemType Directory -Force $dist, $assets, $obj | Out-Null

# 1) WebView2 SDK
$coreDll   = Join-Path $pkgDir 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$loaderDll = Join-Path $pkgDir 'runtimes\win-x64\native\WebView2Loader.dll'
if (-not (Test-Path $coreDll)) {
    Write-Host "Downloading WebView2 SDK $wv2Ver from nuget.org ..."
    $nupkg = Join-Path $root "packages\webview2.$wv2Ver.zip"
    New-Item -ItemType Directory -Force (Split-Path $nupkg) | Out-Null
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$wv2Ver/microsoft.web.webview2.$wv2Ver.nupkg" -OutFile $nupkg
    Expand-Archive -Path $nupkg -DestinationPath $pkgDir -Force
    Remove-Item $nupkg
}

# 2) App icon (sky -> violet tile, a note with an "S" cut out) - redrawn whenever tools\IconGen.cs changes
$ico = Join-Path $assets 'app.ico'
$genSrc = Join-Path $root 'tools\IconGen.cs'
$genStamp = Join-Path $obj 'icongen.sha256'
# the stamp pairs the generator with the icon it made: a changed generator, or an icon put back by git, redraws it
function IconStamp { (Get-FileHash $genSrc -Algorithm SHA256).Hash + ':' + $(if (Test-Path $ico) { (Get-FileHash $ico -Algorithm SHA256).Hash } else { '' }) }
$genOld = if (Test-Path $genStamp) { (Get-Content $genStamp -Raw).Trim() } else { '' }
if ($Icon -or -not (Test-Path $ico) -or $genOld -ne (IconStamp)) {
    Write-Host 'Generating icon ...'
    $gen = Join-Path $obj 'IconGen.exe'
    & $csc /nologo /optimize+ /out:$gen /reference:System.Drawing.dll $genSrc
    if ($LASTEXITCODE) { throw 'IconGen compile failed' }
    & $gen $ico $assets
    if ($LASTEXITCODE) { throw 'IconGen failed' }
    Set-Content -Path $genStamp -Value (IconStamp) -Encoding ascii
}

# 3) A running copy locks the exe: ask it to save and exit first. Notes live in %APPDATA%, never in dist\,
#    so rebuilding never touches them. (v1.0 builds don't know the quit message: hiding them saves, then stop.)
#    The exe may be named SuperSpeedNote_<version>.exe (or renamed): any SuperSpeedNote* process but the start-up helper.
function AppProcs { Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'SuperSpeedNote*' -and $_.ProcessName -ne 'SuperSpeedNoteStartup' } }
$running = AppProcs
if ($running) {
    Write-Host 'Asking the running app to save and exit ...'
    Add-Type -Namespace SSN -Name W -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int RegisterWindowMessage(string s);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
'@
    [SSN.W]::PostMessage([IntPtr]0xFFFF, [SSN.W]::RegisterWindowMessage('SuperSpeedNote.Quit'), [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
    $running | ForEach-Object { $_.WaitForExit(15000) | Out-Null }
    $still = AppProcs
    if ($still) {
        $still | ForEach-Object { $_.CloseMainWindow() | Out-Null }
        Start-Sleep -Seconds 2
        $still | Stop-Process -Force
    }
}

# 3b) The page: src\ui\parts.txt lists its pieces (head, style, the scripts one per part of the app, end), joined in
#     that order with nothing added between them into obj\index.html - that file goes into the exe
$parts = Get-Content (Join-Path $root 'src\ui\parts.txt') -Encoding UTF8 | Where-Object { $_ -and -not $_.StartsWith('#') }
$page = New-Object System.IO.MemoryStream
foreach ($p in $parts) {
    $f = Join-Path $root ('src\ui\' + $p.Trim())
    if (-not (Test-Path $f)) { throw "page part missing: $p" }
    $b = [IO.File]::ReadAllBytes($f); $page.Write($b, 0, $b.Length)
}
$html = [Text.Encoding]::UTF8.GetString($page.ToArray()).Replace("`r`n", "`n")   # one kind of line end, whatever git checked out
New-Item -ItemType Directory -Force (Join-Path $root 'obj') | Out-Null
$pageFile = Join-Path $root 'obj\index.html'
[IO.File]::WriteAllText($pageFile, $html, (New-Object Text.UTF8Encoding $false))

# 4) App, named with its version: dist\SuperSpeedNote_<version>.exe (the version comes from src\Program.cs)
$m = Select-String -Path (Join-Path $root 'src\Program.cs') -Pattern 'const string Version = "(\d+\.\d+\.\d+)"'
if (-not $m) { throw 'Version not found in src\Program.cs' }
$appVersion = $m.Matches[0].Groups[1].Value
$out = Join-Path $dist "SuperSpeedNote_$appVersion.exe"
Write-Host "Compiling $(Split-Path $out -Leaf) ..."

$cscArgs = @(
    '/nologo', '/codepage:65001', '/target:winexe', '/platform:x64', '/optimize+', '/debug-',
    "/out:$out",
    "/win32icon:$ico",
    "/win32manifest:$(Join-Path $root 'src\app.manifest')",
    '/reference:System.dll', '/reference:System.Core.dll',
    '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll',
    "/reference:$coreDll",
    "/resource:$pageFile,SSN.index.html",
    "/resource:$ico,SSN.app.ico",
    "/resource:$coreDll,SSN.WebView2.Core.dll",
    "/resource:$loaderDll,SSN.WebView2Loader.dll",
    (Join-Path $root 'src\Program.cs')
)
& $csc @cscArgs
if ($LASTEXITCODE) { throw 'Compile failed' }

$size = [math]::Round((Get-Item $out).Length / 1KB)
# the unversioned name of older builds would only be mistaken for the current one
$old = Join-Path $dist 'SuperSpeedNote.exe'
if (Test-Path $old) { Remove-Item $old -Force -ErrorAction SilentlyContinue }
Write-Host "OK -> $out ($size KB, single file)"
