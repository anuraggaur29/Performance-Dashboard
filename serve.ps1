# PowerShell Native Static Web Server for Coding Ninjas Performance & Conversion Hub
param(
  [int]$Port = 5505,
  [string]$Path = "C:\Users\Coding Ninjas\.gemini\antigravity\scratch\cn-performance-dashboard",
  [switch]$OpenBrowser
)

$resolvedRoot = (Resolve-Path $Path).Path.TrimEnd('\')
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")

try {
  $listener.Start()
  Write-Host "=========================================================="
  Write-Host " Coding Ninjas | Team Performance & Conversion Hub"
  Write-Host " Running at: http://localhost:$Port/"
  Write-Host " Serving directory: $resolvedRoot"
  Write-Host " Press Ctrl+C in this terminal to stop the server."
  Write-Host "=========================================================="

  if ($OpenBrowser) {
    Start-Process "http://localhost:$Port/"
  }

  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    $localPath = $request.Url.LocalPath

    # Local Editor Publish Endpoint: writes updated snapshot directly to data.json
    if ($request.HttpMethod -eq "POST" -and $localPath -eq "/api/save-data") {
      try {
        $reader = New-Object System.IO.StreamReader($request.InputStream, [System.Text.Encoding]::UTF8)
        $body = $reader.ReadToEnd()
        $reader.Close()

        $parsed = $body | ConvertFrom-Json
        if ($null -eq $parsed -or $null -eq $parsed.yearsData) {
          $response.StatusCode = 400
          $errBytes = [System.Text.Encoding]::UTF8.GetBytes('{"ok":false,"error":"Invalid data payload"}')
          $response.ContentType = "application/json; charset=utf-8"
          $response.OutputStream.Write($errBytes, 0, $errBytes.Length)
        } else {
          $dataFile = Join-Path $resolvedRoot "data.json"
          [System.IO.File]::WriteAllText($dataFile, $body, (New-Object System.Text.UTF8Encoding($false)))
          $response.StatusCode = 200
          $okBytes = [System.Text.Encoding]::UTF8.GetBytes('{"ok":true}')
          $response.ContentType = "application/json; charset=utf-8"
          $response.OutputStream.Write($okBytes, 0, $okBytes.Length)
        }
      } catch {
        $response.StatusCode = 500
        $errBytes = [System.Text.Encoding]::UTF8.GetBytes('{"ok":false,"error":"Failed to write data.json"}')
        $response.ContentType = "application/json; charset=utf-8"
        $response.OutputStream.Write($errBytes, 0, $errBytes.Length)
      }
      $response.Close()
      continue
    }

    if ($localPath -eq "/" -or [string]::IsNullOrEmpty($localPath)) {
      $localPath = "/index.html"
    }

    $relative = $localPath.TrimStart('/').Replace('/', '\')
    $candidatePath = [System.IO.Path]::GetFullPath((Join-Path $resolvedRoot $relative))

    if ($candidatePath.StartsWith($resolvedRoot, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $candidatePath -PathType Leaf)) {
      $bytes = [System.IO.File]::ReadAllBytes($candidatePath)
      $ext = [System.IO.Path]::GetExtension($candidatePath).ToLower()
      $contentType = switch ($ext) {
        ".html" { "text/html; charset=utf-8" }
        ".css"  { "text/css; charset=utf-8" }
        ".js"   { "application/javascript; charset=utf-8" }
        ".json" { "application/json; charset=utf-8" }
        ".png"  { "image/png" }
        ".jpg"  { "image/jpeg" }
        ".jpeg" { "image/jpeg" }
        ".svg"  { "image/svg+xml" }
        ".ico"  { "image/x-icon" }
        default { "application/octet-stream" }
      }
      $response.ContentType = $contentType
      $response.ContentLength64 = $bytes.Length
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $response.StatusCode = 404
      $notFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
      $response.OutputStream.Write($notFound, 0, $notFound.Length)
    }
    $response.Close()
  }
} catch {
  Write-Error $_
} finally {
  $listener.Stop()
}
