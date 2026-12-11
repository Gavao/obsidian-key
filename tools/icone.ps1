# Disegna le icone dell'app (gemma di ossidiana sfaccettata con il buco della serratura viola) in icons/.
Add-Type -AssemblyName System.Drawing
$dir = Join-Path (Split-Path $PSScriptRoot -Parent) 'icons'
New-Item -ItemType Directory -Force $dir | Out-Null
function Col($a, $r, $g, $b) { [System.Drawing.Color]::FromArgb($a, $r, $g, $b) }
function Pt($x, $y) { New-Object System.Drawing.PointF -ArgumentList $x, $y }
foreach ($size in 512, 192, 180) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.ScaleTransform($size / 512.0, $size / 512.0)
  # sfondo nero con alone viola
  $g.Clear((Col 255 7 6 11))
  $alone = New-Object System.Drawing.Drawing2D.GraphicsPath
  $alone.AddEllipse(46, 40, 420, 420)
  $pb = New-Object System.Drawing.Drawing2D.PathGradientBrush $alone
  $pb.CenterColor = Col 150 139 92 246
  $pb.SurroundColors = @((Col 0 7 6 11))
  $g.FillPath($pb, $alone)
  # gemma: esagono allungato diviso in sfaccettature
  $top = Pt 256 52; $dx = Pt 432 170; $bdx = Pt 392 400; $bot = Pt 256 470; $bsx = Pt 120 400; $sx = Pt 80 170; $c = Pt 296 214; $c2 = Pt 206 228
  $facce = @(
    @(@($top, $dx, $c), (Col 255 58 46 88)),
    @(@($dx, $bdx, $c), (Col 255 30 24 48)),
    @(@($bdx, $bot, $c2, $c), (Col 255 18 14 30)),
    @(@($bot, $bsx, $c2), (Col 255 26 20 42)),
    @(@($bsx, $sx, $c2), (Col 255 40 32 64)),
    @(@($sx, $top, $c, $c2), (Col 255 72 56 110))
  )
  foreach ($f in $facce) { $g.FillPolygon((New-Object System.Drawing.SolidBrush $f[1]), [System.Drawing.PointF[]]$f[0]) }
  $bordo = New-Object System.Drawing.Pen -ArgumentList (Col 255 196 181 253), 7
  $bordo.LineJoin = 'Round'
  $g.DrawPolygon($bordo, [System.Drawing.PointF[]]@($top, $dx, $bdx, $bot, $bsx, $sx))
  $fili = New-Object System.Drawing.Pen -ArgumentList (Col 110 167 139 250), 3
  foreach ($l in @(@($top, $c), @($c, $dx), @($c, $bdx), @($c, $c2), @($c2, $sx), @($c2, $bsx), @($c2, $bot))) { $g.DrawLine($fili, $l[0], $l[1]) }
  # serratura con il gradiente viola-magenta
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush -ArgumentList (Pt 200 200), (Pt 320 400), (Col 255 196 181 253), (Col 255 217 70 239)
  $g.FillEllipse($grad, 216, 196, 80, 80)
  $g.FillPolygon($grad, [System.Drawing.PointF[]]@((Pt 238 250), (Pt 274 250), (Pt 286 360), (Pt 226 360)))
  $g.FillEllipse((New-Object System.Drawing.SolidBrush (Col 255 18 14 30)), 240, 220, 32, 32)
  $bmp.Save((Join-Path $dir "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}
Get-ChildItem $dir | ForEach-Object { "$($_.Name) $($_.Length)" }
