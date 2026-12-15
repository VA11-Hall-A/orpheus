param(
    [switch]$NoOpen,
    [int]$Port = 5173
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$distDir = [System.IO.Path]::GetFullPath((Join-Path $rootDir 'dist'))
$indexPath = Join-Path $distDir 'index.html'

if ($Port -lt 1 -or $Port -gt 65535) {
    Write-Host '[Error] 端口必须在 1–65535 之间。'
    exit 1
}

if (-not (Test-Path -LiteralPath $indexPath -PathType Leaf)) {
    Write-Host '[Error] 未找到 dist\index.html，便携包文件不完整。'
    Write-Host '请重新复制完整便携包；开发电脑上可先运行 npm run build。'
    exit 1
}

$mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.js' = 'application/javascript; charset=utf-8'
    '.mjs' = 'application/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'
    '.svg' = 'image/svg+xml'
    '.png' = 'image/png'
    '.jpg' = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.gif' = 'image/gif'
    '.ico' = 'image/x-icon'
    '.json' = 'application/json; charset=utf-8'
    '.woff' = 'font/woff'
    '.woff2' = 'font/woff2'
    '.ttf' = 'font/ttf'
    '.wasm' = 'application/wasm'
    '.mp3' = 'audio/mpeg'
    '.wav' = 'audio/wav'
    '.ogg' = 'audio/ogg'
}

function Test-ExistingInstance {
    param([int]$TargetPort)

    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $client.ReceiveTimeout = 500
        $client.SendTimeout = 500
        $client.Connect('127.0.0.1', $TargetPort)
        $stream = $client.GetStream()
        $request = [System.Text.Encoding]::ASCII.GetBytes(
            "GET / HTTP/1.1`r`nHost: 127.0.0.1:$TargetPort`r`nConnection: close`r`n`r`n"
        )
        $stream.Write($request, 0, $request.Length)
        $buffer = New-Object byte[] 4096
        $read = $stream.Read($buffer, 0, $buffer.Length)
        if ($read -le 0) {
            return $false
        }
        $response = [System.Text.Encoding]::UTF8.GetString($buffer, 0, $read)
        return $response.StartsWith('HTTP/1.1 200') -and $response.Contains('Orpheus')
    }
    catch {
        return $false
    }
    finally {
        $client.Close()
    }
}

function Read-RequestLine {
    param([System.Net.Sockets.NetworkStream]$Stream)

    $memory = New-Object System.IO.MemoryStream
    $previous1 = -1
    $previous2 = -1
    $previous3 = -1

    while ($memory.Length -lt 16384) {
        $value = $Stream.ReadByte()
        if ($value -lt 0) {
            break
        }
        $memory.WriteByte([byte]$value)

        if ($value -eq 10 -and $previous1 -eq 13 -and $previous2 -eq 10 -and $previous3 -eq 13) {
            break
        }
        $previous3 = $previous2
        $previous2 = $previous1
        $previous1 = $value
    }

    if ($memory.Length -eq 0) {
        return $null
    }

    $headerText = [System.Text.Encoding]::ASCII.GetString($memory.ToArray())
    return ($headerText -split "`r`n")[0]
}

function Send-Response {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [int]$StatusCode,
        [string]$StatusText,
        [string]$ContentType,
        [byte[]]$Body,
        [bool]$HeadOnly,
        [string]$CacheControl = 'no-cache'
    )

    $headers = @(
        "HTTP/1.1 $StatusCode $StatusText"
        "Content-Type: $ContentType"
        "Content-Length: $($Body.Length)"
        "Cache-Control: $CacheControl"
        'X-Content-Type-Options: nosniff'
        'Connection: close'
        ''
        ''
    ) -join "`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if (-not $HeadOnly -and $Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
}

function Send-TextResponse {
    param(
        [System.Net.Sockets.NetworkStream]$Stream,
        [int]$StatusCode,
        [string]$StatusText,
        [string]$Message,
        [bool]$HeadOnly
    )

    $body = [System.Text.Encoding]::UTF8.GetBytes($Message)
    Send-Response -Stream $Stream -StatusCode $StatusCode -StatusText $StatusText `
        -ContentType 'text/plain; charset=utf-8' -Body $body -HeadOnly $HeadOnly
}

function Open-Browser {
    param([string]$Url)

    if ($NoOpen) {
        return
    }
    try {
        Start-Process $Url
    }
    catch {
        Write-Host "[Orpheus] 无法自动打开浏览器，请手动访问：$Url"
    }
}

if (Test-ExistingInstance -TargetPort $Port) {
    $existingUrl = "http://127.0.0.1:$Port/"
    Write-Host "[Orpheus] 服务已在运行：$existingUrl"
    Open-Browser -Url $existingUrl
    exit 0
}

$listener = $null
$actualPort = 0
$lastError = $null
for ($attempt = 0; $attempt -le 20; $attempt++) {
    $candidatePort = $Port + $attempt
    if ($candidatePort -gt 65535) {
        break
    }

    $candidateListener = New-Object System.Net.Sockets.TcpListener `
        -ArgumentList ([System.Net.IPAddress]::Loopback), $candidatePort
    try {
        $candidateListener.Start()
        $listener = $candidateListener
        $actualPort = $candidatePort
        break
    }
    catch {
        $lastError = $_.Exception
        try {
            $candidateListener.Stop()
        }
        catch {
        }
    }
}

if ($null -eq $listener) {
    Write-Host "[Error] 没有可用端口：$($lastError.Message)"
    exit 1
}

$url = "http://127.0.0.1:$actualPort/"
Write-Host '===================================================='
Write-Host '  Orpheus · 简谱视唱工坊 已启动（免 Node.js）'
Write-Host "  访问地址: $url"
Write-Host '  提示: 请保持此窗口开启；关闭窗口即可停止服务。'
Write-Host '===================================================='
Open-Browser -Url $url

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 10000
            $client.SendTimeout = 10000
            $stream = $client.GetStream()
            $requestLine = Read-RequestLine -Stream $stream
            if ([string]::IsNullOrWhiteSpace($requestLine)) {
                continue
            }

            $parts = $requestLine.Split(' ')
            if ($parts.Length -lt 2) {
                Send-TextResponse -Stream $stream -StatusCode 400 -StatusText 'Bad Request' `
                    -Message 'Bad Request' -HeadOnly $false
                continue
            }

            $method = $parts[0].ToUpperInvariant()
            $headOnly = $method -eq 'HEAD'
            if ($method -ne 'GET' -and $method -ne 'HEAD') {
                Send-TextResponse -Stream $stream -StatusCode 405 -StatusText 'Method Not Allowed' `
                    -Message 'Only GET and HEAD are supported.' -HeadOnly $headOnly
                continue
            }

            $rawPath = $parts[1].Split('?')[0].Split('#')[0]
            try {
                $decodedPath = [System.Uri]::UnescapeDataString($rawPath)
                $relativePath = $decodedPath.Replace('/', '\').TrimStart([char[]]@('/', '\'))
                if ([string]::IsNullOrEmpty($relativePath)) {
                    $relativePath = 'index.html'
                }
                $filePath = [System.IO.Path]::GetFullPath((Join-Path $distDir $relativePath))
            }
            catch {
                Send-TextResponse -Stream $stream -StatusCode 400 -StatusText 'Bad Request' `
                    -Message 'Invalid path.' -HeadOnly $headOnly
                continue
            }

            $distPrefix = $distDir.TrimEnd('\') + '\'
            if (-not $filePath.StartsWith($distPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                Send-TextResponse -Stream $stream -StatusCode 403 -StatusText 'Forbidden' `
                    -Message 'Forbidden' -HeadOnly $headOnly
                continue
            }

            if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
                $filePath = $indexPath
            }

            $body = [System.IO.File]::ReadAllBytes($filePath)
            $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($extension)) {
                $mimeTypes[$extension]
            }
            else {
                'application/octet-stream'
            }
            $cacheControl = if ($extension -eq '.html') {
                'no-cache'
            }
            else {
                'public, max-age=31536000, immutable'
            }

            Send-Response -Stream $stream -StatusCode 200 -StatusText 'OK' `
                -ContentType $contentType -Body $body -HeadOnly $headOnly -CacheControl $cacheControl
        }
        catch {
            Write-Host "[Orpheus] 请求失败：$($_.Exception.Message)"
            try {
                Send-TextResponse -Stream $stream -StatusCode 500 -StatusText 'Internal Server Error' `
                    -Message 'Internal Server Error' -HeadOnly $false
            }
            catch {
            }
        }
        finally {
            $client.Close()
        }
    }
}
finally {
    $listener.Stop()
}
