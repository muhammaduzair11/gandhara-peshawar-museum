# Serves the site folder beside this script at http://localhost:8765/ and opens it in the default browser.
# Needed because browsers will not run WebGL textures from file:// pages. Close this window to stop.
param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$site = [IO.Path]::GetFullPath((Join-Path $here 'site'))
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json'; '.webp' = 'image/webp'; '.jpg' = 'image/jpeg'; '.png' = 'image/png'
  '.svg' = 'image/svg+xml'; '.mp4' = 'video/mp4'; '.woff2' = 'font/woff2'; '.woff' = 'font/woff'
}
# first free port from 8765 up; another program may already be using one
$listener = $null; $port = 0; $err = ''
foreach ($p in 8765..8774) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $port = $p; break } catch { $err = $_.Exception.Message; $l.Close() }
}
if (-not $listener) {
  Write-Host "Could not start the local server: $err" -ForegroundColor Yellow
  Write-Host "Press Enter to close."
  [void](Read-Host)
  exit 1
}
if (-not $NoBrowser) { Start-Process "http://localhost:$port/" }
Write-Host ""
Write-Host "  Gandhara - Peshawar Museum" -ForegroundColor White
Write-Host "  Running at http://localhost:$port/" -ForegroundColor Gray
Write-Host "  Close this window to stop." -ForegroundColor Gray
Write-Host ""
$buf = New-Object byte[] 262144
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request; $res = $ctx.Response; $fs = $null
  try {
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    if ($path.EndsWith('/')) { $path += 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $site ($path.TrimStart('/') -replace '/', '\')))
    if (-not $file.StartsWith($site, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) {
      $res.StatusCode = 404
      continue
    }
    $ext = [IO.Path]::GetExtension($file).ToLower()
    if ($types.ContainsKey($ext)) { $res.ContentType = $types[$ext] } else { $res.ContentType = 'application/octet-stream' }
    $res.Headers.Add('Accept-Ranges', 'bytes')
    $res.Headers.Add('Cache-Control', 'no-cache')
    $fs = [IO.File]::OpenRead($file)
    $len = $fs.Length; $start = [int64]0; $end = $len - 1
    $range = $req.Headers['Range']
    if ($range -and $range -match 'bytes=(\d*)-(\d*)') {
      if ($matches[1] -ne '') {
        $start = [int64]$matches[1]
        if ($matches[2] -ne '') { $end = [Math]::Min([int64]$matches[2], $len - 1) }
      } elseif ($matches[2] -ne '') {
        $start = [Math]::Max([int64]0, $len - [int64]$matches[2])
      }
      if ($start -ge $len) {
        $res.StatusCode = 416
        $res.Headers.Add('Content-Range', "bytes */$len")
        continue
      }
      $res.StatusCode = 206
      $res.Headers.Add('Content-Range', "bytes $start-$end/$len")
    }
    $count = $end - $start + 1
    $res.ContentLength64 = $count
    if ($req.HttpMethod -eq 'HEAD') { continue }
    [void]$fs.Seek($start, 'Begin')
    while ($count -gt 0) {
      $n = $fs.Read($buf, 0, [int][Math]::Min($buf.Length, $count))
      if ($n -le 0) { break }
      $res.OutputStream.Write($buf, 0, $n)
      $count -= $n
    }
  } catch {
    # the browser often cancels a video request part way; that is normal
  } finally {
    if ($fs) { $fs.Dispose() }
    try { $res.Close() } catch { }
  }
}
