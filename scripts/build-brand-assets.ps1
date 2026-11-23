# Rebuild the committed metadata images on Windows; no build-time dependency.
Add-Type -AssemblyName System.Drawing
$assetRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../static'))
$paper = [System.Drawing.ColorTranslator]::FromHtml('#f4f0e6')
$accent = [System.Drawing.ColorTranslator]::FromHtml('#882e23')
$ink = [System.Drawing.ColorTranslator]::FromHtml('#211e18')
$muted = [System.Drawing.ColorTranslator]::FromHtml('#524d43')

function Draw-Mark($graphics, [single]$x, [single]$y, [single]$size) {
    $state = $graphics.Save()
    $graphics.TranslateTransform($x, $y)
    $graphics.ScaleTransform($size / 32, $size / 32)
    $brush = [System.Drawing.SolidBrush]::new($accent)
    $pen = [System.Drawing.Pen]::new($paper, 1.8)
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    foreach ($corner in @(@(1,1,180), @(21,1,270), @(21,21,0), @(1,21,90))) {
        $path.AddArc($corner[0], $corner[1], 10, 10, $corner[2], 90)
    }
    $path.CloseFigure()
    $graphics.FillPath($brush, $path)
    $points = [System.Drawing.PointF[]]@([System.Drawing.PointF]::new(12,8.5), [System.Drawing.PointF]::new(12,21.5), [System.Drawing.PointF]::new(23,15))
    $graphics.DrawPolygon($pen, $points)
    $graphics.DrawLine($pen, 7, 25, 25, 25)
    $graphics.Restore($state)
    $path.Dispose(); $pen.Dispose(); $brush.Dispose()
}

foreach ($entry in @(@(32,'favicon-32x32.png'), @(180,'apple-touch-icon.png'), @(192,'icon-192.png'), @(512,'icon-512.png'))) {
    $size = [int]$entry[0]
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear($paper)
    Draw-Mark $graphics 0 0 $size
    $bitmap.Save((Join-Path $assetRoot $entry[1]), [System.Drawing.Imaging.ImageFormat]::Png)
    if ($size -eq 32) {
        # ICO with an embedded PNG, preserving the same antialiasing and colours.
        $png = [System.IO.File]::ReadAllBytes((Join-Path $assetRoot $entry[1]))
        $stream = [System.IO.File]::Create((Join-Path $assetRoot 'favicon.ico'))
        $writer = [System.IO.BinaryWriter]::new($stream)
        $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]1)
        $writer.Write([byte]32); $writer.Write([byte]32); $writer.Write([byte]0); $writer.Write([byte]0)
        $writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$png.Length); $writer.Write([uint32]22)
        $writer.Write($png); $writer.Dispose()
    }
    $graphics.Dispose(); $bitmap.Dispose()
}

$bitmap = [System.Drawing.Bitmap]::new(1200, 630)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$graphics.Clear($paper)
$redBrush = [System.Drawing.SolidBrush]::new($accent)
$inkBrush = [System.Drawing.SolidBrush]::new($ink)
$mutedBrush = [System.Drawing.SolidBrush]::new($muted)
$rule = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml('#c3b9a0'), 2)
$titleFont = [System.Drawing.Font]::new('Georgia', 82, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$bodyFont = [System.Drawing.Font]::new('Segoe UI', 34, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$smallFont = [System.Drawing.Font]::new('Segoe UI', 25, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$graphics.FillRectangle($redBrush, 0, 0, 1200, 12)
Draw-Mark $graphics 78 76 76
$graphics.DrawString('hema-archive.com', $smallFont, $mutedBrush, 176, 98)
$graphics.DrawString('HEMA-архив', $titleFont, $inkBrush, 72, 209)
$graphics.DrawString('Видео об историческом фехтовании', $bodyFont, $inkBrush, 78, 330)
$graphics.DrawLine($rule, 80, 449, 1120, 449)
$graphics.DrawString('Тренировки · Семинары · Разборы боёв', $smallFont, $mutedBrush, 78, 477)
$graphics.DrawString('Поиск по главам и расшифровкам', $smallFont, $mutedBrush, 78, 521)
$bitmap.Save((Join-Path $assetRoot 'social-preview-v1.png'), [System.Drawing.Imaging.ImageFormat]::Png)
foreach ($resource in @($rule,$redBrush,$inkBrush,$mutedBrush,$titleFont,$bodyFont,$smallFont,$graphics,$bitmap)) { $resource.Dispose() }
