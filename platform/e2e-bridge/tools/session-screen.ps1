<#
  Screen of an interactive Windows session: a continuous recording and a live frame.

  Runs INSIDE the machine under test, in the session where the tests work (for example from a
  scheduled task with an interactive principal). It only reads the screen: no input, no windows.

  - OutDir\seq\<ms>.jpg   — every IntervalMs a frame; <ms> is the time since the recording started
                            (a monotonic stopwatch, not the machine clock, which tests may shift);
  - OutDir\latest.jpg     — the newest frame, replaced atomically, for live viewing.
  Stops when OutDir\stop exists or after MaxMinutes.

    powershell -NoProfile -File session-screen.ps1 -OutDir C:\Stage\screen [-IntervalMs 1000] [-Quality 60] [-Width 1366]
#>
param(
    [Parameter(Mandatory)][string]$OutDir,
    [int]$IntervalMs = 1000,
    [int]$Quality = 60,
    [int]$Width = 1366,
    [int]$MaxMinutes = 1440,
    # Aftertime 1.12.0: the mouse is drawn on every frame (CopyFromScreen leaves it out) - the cursor with a soft halo, an orange
    # ring where a button was pressed (polled between frames) and where the cursor came to rest after a move (a test that
    # moves the cursor to an element and "clicks" it through an API presses no real button). -NoMouse turns it off.
    [switch]$NoMouse,
    [int]$PollMs = 40,
    [int]$RingMs = 1200
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
$sequence = Join-Path $OutDir 'seq'
New-Item -ItemType Directory -Force $sequence | Out-Null
$stop = Join-Path $OutDir 'stop'
$latest = Join-Path $OutDir 'latest.jpg'
$temp = Join-Path $OutDir 'latest.tmp'
$codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]$Quality)
$clock = [Diagnostics.Stopwatch]::StartNew()
$deadline = [TimeSpan]::FromMinutes($MaxMinutes)
$lastError = ''
$errorCount = 0
$lastLogged = 0
$frames = 0
$failed = 0
# Name of the desktop that receives input now: Default (user's desktop), Winlogon (lock screen, UAC), Screen-saver;
# a desktop other than ours explains "The handle is invalid" of CopyFromScreen.
Add-Type -Namespace AftertimeScreen -Name Desk -MemberDefinition @'
[DllImport("user32.dll", SetLastError = true)] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
[DllImport("user32.dll", SetLastError = true)] public static extern bool CloseDesktop(IntPtr desktop);
[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern bool GetUserObjectInformation(IntPtr obj, int index, System.Text.StringBuilder info, int length, out int needed);
'@
function Get-InputDesktop {
    try {
        $desk = [AftertimeScreen.Desk]::OpenInputDesktop(0, $false, 0x0001)
        if ($desk -eq [IntPtr]::Zero) { return "not available (error $([Runtime.InteropServices.Marshal]::GetLastWin32Error()))" }
        $name = New-Object Text.StringBuilder 256; $needed = 0
        [void][AftertimeScreen.Desk]::GetUserObjectInformation($desk, 2, $name, 512, [ref]$needed)
        [void][AftertimeScreen.Desk]::CloseDesktop($desk)
        $name.ToString()
    } catch { "unknown: $($_.Exception.Message)" }
}
Add-Type -ReferencedAssemblies System.Drawing -Namespace AftertimeScreen -Name Mouse -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
[StructLayout(LayoutKind.Sequential)] public struct CURSORINFO { public int cbSize; public int flags; public IntPtr hCursor; public POINT pt; }
[StructLayout(LayoutKind.Sequential)] public struct ICONINFO { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }
[DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO info);
[DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr icon, out ICONINFO info);
[DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr icon, int w, int h, int step, IntPtr brush, int flags);
[DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
[DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
public static int X, Y; public static bool Visible;
static IntPtr cursor;
public static void Read() {
    CURSORINFO ci = new CURSORINFO(); ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
    Visible = GetCursorInfo(ref ci) && (ci.flags & 1) != 0; X = ci.pt.X; Y = ci.pt.Y; cursor = ci.hCursor;
}
public static bool ButtonDown() { return (GetAsyncKeyState(0x01) & 0x8000) != 0 || (GetAsyncKeyState(0x02) & 0x8000) != 0; }
// the cursor as Windows shows it, its hotspot on (X, Y); left, top - the corner of the captured screen
public static void Draw(System.Drawing.Graphics g, int left, int top) {
    if (!Visible || cursor == IntPtr.Zero) return;
    ICONINFO ii; int hx = 0, hy = 0;
    if (GetIconInfo(cursor, out ii)) { hx = ii.xHotspot; hy = ii.yHotspot; if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask); if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor); }
    IntPtr hdc = g.GetHdc();
    try { DrawIconEx(hdc, X - left - hx, Y - top - hy, cursor, 0, 0, 0, IntPtr.Zero, 3); } finally { g.ReleaseHdc(hdc); }
}
'@
# rings to draw: @{x; y; at (ms of the stopwatch)}; a button press and the end of a move add one
$rings = New-Object System.Collections.ArrayList
$wasDown = $false; $moveFrom = $null; $restX = 0; $restY = 0; $restSince = 0
function Watch-Mouse([long]$now) {
    if ($NoMouse) { return }
    [AftertimeScreen.Mouse]::Read()
    $x = [AftertimeScreen.Mouse]::X; $y = [AftertimeScreen.Mouse]::Y
    $down = [AftertimeScreen.Mouse]::ButtonDown()
    if ($down -and -not $script:wasDown) { [void]$script:rings.Add(@{ x = $x; y = $y; at = $now }) }
    $script:wasDown = $down
    # the cursor moved far (> 40 px) and now rests for 300 ms: where it went is where the test acts
    if ([Math]::Abs($x - $script:restX) + [Math]::Abs($y - $script:restY) -gt 3) {
        if ($null -eq $script:moveFrom) { $script:moveFrom = @($script:restX, $script:restY) }
        $script:restX = $x; $script:restY = $y; $script:restSince = $now
    } elseif ($null -ne $script:moveFrom -and $now - $script:restSince -ge 300) {
        if ([Math]::Abs($x - $script:moveFrom[0]) + [Math]::Abs($y - $script:moveFrom[1]) -gt 40) { [void]$script:rings.Add(@{ x = $x; y = $y; at = $now }) }
        $script:moveFrom = $null
    }
}
function Draw-Mouse($graphics, $bounds, [long]$now) {
    if ($NoMouse) { return }
    [AftertimeScreen.Mouse]::Read()
    foreach ($ring in @($script:rings)) {
        $age = $now - $ring.at
        if ($age -gt $RingMs) { $script:rings.Remove($ring); continue }
        $r = 14 + [int](22 * $age / $RingMs); $alpha = [int](230 * (1 - $age / $RingMs))
        $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb($alpha, 255, 140, 0)), 4
        $graphics.DrawEllipse($pen, $ring.x - $bounds.Left - $r, $ring.y - $bounds.Top - $r, 2 * $r, 2 * $r)
        $pen.Dispose()
    }
    if ([AftertimeScreen.Mouse]::Visible) {
        $halo = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(90, 255, 220, 0))
        $graphics.FillEllipse($halo, [AftertimeScreen.Mouse]::X - $bounds.Left - 18, [AftertimeScreen.Mouse]::Y - $bounds.Top - 18, 36, 36)
        $halo.Dispose()
        [AftertimeScreen.Mouse]::Draw($graphics, $bounds.Left, $bounds.Top)
    }
}
Add-Content -Path (Join-Path $OutDir 'errors.log') -Value ("started: session {0}, user {1}, interactive {2}" -f [Diagnostics.Process]::GetCurrentProcess().SessionId, [Environment]::UserName, [Environment]::UserInteractive) -ErrorAction SilentlyContinue

while (-not (Test-Path $stop) -and $clock.Elapsed -lt $deadline) {
    $tick = $clock.ElapsedMilliseconds
    try {
        $bounds = [Windows.Forms.SystemInformation]::VirtualScreen
        $screen = New-Object Drawing.Bitmap $bounds.Width, $bounds.Height
        $graphics = [Drawing.Graphics]::FromImage($screen)
        $graphics.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $screen.Size)
        # a mouse error must not cost the frame
        try { Draw-Mouse $graphics $bounds $tick } catch { }
        $graphics.Dispose()
        $w = [Math]::Min($Width, $bounds.Width)
        $h = [int]($w * $bounds.Height / $bounds.Width)
        $frame = if ($w -lt $bounds.Width) { New-Object Drawing.Bitmap $screen, $w, $h } else { $screen }
        $frame.Save($temp, $codec, $params)
        if ($frame -ne $screen) { $frame.Dispose() }
        $screen.Dispose()
        Copy-Item -Force $temp (Join-Path $sequence ('{0:D9}.jpg' -f $tick))
        Move-Item -Force $temp $latest
        $frames++
        if ($lastError) {
            Add-Content -Path (Join-Path $OutDir 'errors.log') -Value ('{0:D9} recovered: frames again (input desktop: {1}; failed {2})' -f $tick, (Get-InputDesktop), $failed) -ErrorAction SilentlyContinue
            $lastError = ''
        }
    } catch {
        # A locked or switching desktop has no screen to copy; try again on the next tick.
        # Keep the reason (each new message once, at most 50) in OutDir\errors.log: read it with "VM files".
        $message = "$($_.Exception.GetType().FullName): $($_.Exception.Message)"
        $failed++
        # a new message at once, the same one again once a minute (is it the whole recording or a moment?)
        if (($message -ne $lastError -or $tick - $lastLogged -ge 60000) -and $errorCount -lt 200) {
            $errorCount++; $lastLogged = $tick
            Add-Content -Path (Join-Path $OutDir 'errors.log') -Value ('{0:D9} {1} (input desktop: {2}; frames {3}, failed {4})' -f $tick, $message, (Get-InputDesktop), $frames, $failed) -ErrorAction SilentlyContinue
        }
        $lastError = $message
    }
    # between frames the mouse is polled (a click is shorter than a frame interval)
    do {
        try { Watch-Mouse $clock.ElapsedMilliseconds } catch { }
        $wait = $IntervalMs - ($clock.ElapsedMilliseconds - $tick)
        if ($wait -gt 0) { Start-Sleep -Milliseconds ([Math]::Min($PollMs, $wait)) }
    } while ($wait -gt 0)
}
Remove-Item -Force -ErrorAction SilentlyContinue $stop
