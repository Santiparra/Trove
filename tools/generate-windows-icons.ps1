# Regenerate the checked-in Windows resources. Requires the project's Wails CLI.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$sizes = @(16, 24, 32, 48, 64, 128, 256)

function New-IconFrame([int]$Size, [bool]$Development) {
    $image = [System.Drawing.Bitmap]::new($Size, $Size)
    $canvas = [System.Drawing.Graphics]::FromImage($image)
    $canvas.SmoothingMode = 'AntiAlias'
    $canvas.ScaleTransform($Size / 64.0, $Size / 64.0)
    $palette = if ($Development) { '#FFC371', '#38271A' } else { '#ACD6BD', '#18261E' }
    $background = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($palette[0]))
    $foreground = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($palette[1]))
    $shape = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $buffer = [System.IO.MemoryStream]::new()
    try {
        $shape.AddArc(3, 3, 18, 18, 180, 90)
        $shape.AddArc(43, 3, 18, 18, 270, 90)
        $shape.AddArc(43, 43, 18, 18, 0, 90)
        $shape.AddArc(3, 43, 18, 18, 90, 90)
        $shape.CloseFigure()
        $canvas.FillPath($background, $shape)
        # The sidebar's t. mark, drawn as geometry for reliable rendering at 16 px.
        [System.Drawing.Point[]]$letter = @(
            [System.Drawing.Point]::new(30, 13), [System.Drawing.Point]::new(30, 24),
            [System.Drawing.Point]::new(40, 24), [System.Drawing.Point]::new(40, 30),
            [System.Drawing.Point]::new(30, 30), [System.Drawing.Point]::new(30, 42),
            [System.Drawing.Point]::new(32, 45), [System.Drawing.Point]::new(37, 45),
            [System.Drawing.Point]::new(40, 43), [System.Drawing.Point]::new(40, 49),
            [System.Drawing.Point]::new(34, 51), [System.Drawing.Point]::new(26, 51),
            [System.Drawing.Point]::new(21, 46), [System.Drawing.Point]::new(21, 30),
            [System.Drawing.Point]::new(15, 30), [System.Drawing.Point]::new(15, 25),
            [System.Drawing.Point]::new(23, 21), [System.Drawing.Point]::new(26, 13)
        )
        $canvas.FillPolygon($foreground, $letter)
        $canvas.FillEllipse($foreground, 43, 43, 8, 8)
        $image.Save($buffer, [System.Drawing.Imaging.ImageFormat]::Png)
        return ,$buffer.ToArray()
    } finally {
        $buffer.Dispose(); $shape.Dispose(); $foreground.Dispose(); $background.Dispose()
        $canvas.Dispose(); $image.Dispose()
    }
}

foreach ($channel in @('devres', 'stableres')) {
    $directory = Join-Path $root "internal\branding\$channel"
    $ico = Join-Path $directory 'trove.ico'
    $frames = foreach ($size in $sizes) { ,(New-IconFrame $size ($channel -eq 'devres')) }
    $out = [System.IO.BinaryWriter]::new([System.IO.File]::Create($ico))
    try {
        $out.Write([uint16]0)
        $out.Write([uint16]1)
        $out.Write([uint16]$sizes.Count)
        $offset = 6 + 16 * $sizes.Count
        for ($i = 0; $i -lt $sizes.Count; $i++) {
            $side = [byte]($sizes[$i] % 256)
            $out.Write($side); $out.Write($side)
            $out.Write([uint16]0); $out.Write([uint16]1); $out.Write([uint16]32)
            $out.Write([uint32]$frames[$i].Length); $out.Write([uint32]$offset)
            $offset += $frames[$i].Length
        }
        foreach ($frame in $frames) { $out.Write([byte[]]$frame) }
    } finally { $out.Dispose() }
    Invoke-Checked 'wails3' @('generate', 'syso', '-arch', 'amd64', '-icon', $ico, '-manifest', (Join-Path $root 'build\windows.manifest'), '-out', (Join-Path $directory 'trove_windows_amd64.syso'))
}
