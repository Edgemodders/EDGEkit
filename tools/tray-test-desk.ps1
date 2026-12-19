# The hands and eyes of tools/tray-test.mjs: runs the tray program on a Windows desktop of its own, so nothing shows on
# the player's screen and no key or click of theirs reaches it. Started twice: first to make that desktop, then on it.
# Takes commands as files in the work folder (do-<n>.json) and answers in did-<n>.json.
param([string]$Work, [string]$Exe, [string]$ArgsFile, [switch]$OnDesk)
$ErrorActionPreference = 'Stop'
if (-not $OnDesk) {
  Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Desk {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr process, thread; public int pid, tid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string name, IntPtr d, IntPtr m, int flags, uint access, IntPtr s);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string app, string cmd, IntPtr a, IntPtr b, bool inherit, int flags, IntPtr env, string dir, ref SI si, out PI pi);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  public static void Run(string name, string cmd, uint ms) {
    IntPtr d = CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (d == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    SI si = new SI(); si.cb = Marshal.SizeOf(typeof(SI)); si.desktop = name; PI pi;
    if (!CreateProcess(null, cmd, IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref si, out pi)) throw new System.ComponentModel.Win32Exception();
    WaitForSingleObject(pi.process, ms); CloseDesktop(d);
  }
}
'@
  [Desk]::Run("EDGEkitTest$PID", "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -OnDesk -Work `"$Work`" -Exe `"$Exe`" -ArgsFile `"$ArgsFile`"", 90000)
  exit
}
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Collections.Generic; using System.Drawing; using System.Runtime.InteropServices; using System.Text;
public sealed class Win { public IntPtr Handle; public string Text, Class; public bool On, Focus; public Rectangle Box; }
public static class Eye {
  delegate bool Each(IntPtr h, IntPtr p);
  [StructLayout(LayoutKind.Sequential)] struct Gui { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public R box; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref Gui g);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, StringBuilder l, uint flags, uint ms, out IntPtr r);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static void Press(IntPtr h) { PostMessage(h, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
  public static void Close(IntPtr h) { PostMessage(h, 0x0112, (IntPtr)0xF060, IntPtr.Zero); }
  static Win Of(IntPtr h) {
    var t = new StringBuilder(2000); IntPtr x; SendMessageTimeout(h, 0x000D, (IntPtr)2000, t, 2, 1000, out x);
    var c = new StringBuilder(200); GetClassName(h, c, 200);
    int pid; var g = new Gui(); g.size = Marshal.SizeOf(typeof(Gui)); GetGUIThreadInfo(GetWindowThreadProcessId(h, out pid), ref g);
    R r; GetWindowRect(h, out r);
    return new Win { Handle = h, Text = t.ToString(), Class = c.ToString(), On = IsWindowEnabled(h), Focus = g.focus == h, Box = Rectangle.FromLTRB(r.l, r.t, r.r, r.b) };
  }
  public static Win[] Windows(int pid) {
    var all = new List<Win>();
    EnumWindows(delegate(IntPtr h, IntPtr p) { int of; GetWindowThreadProcessId(h, out of); if (of == pid && IsWindowVisible(h)) { var w = Of(h); if (w.Text.StartsWith("EDGEkit")) all.Add(w); } return true; }, IntPtr.Zero);
    return all.ToArray();
  }
  public static Win[] Parts(IntPtr top) {
    var all = new List<Win>();
    EnumChildWindows(top, delegate(IntPtr h, IntPtr p) { if (IsWindowVisible(h)) all.Add(Of(h)); return true; }, IntPtr.Zero);
    return all.ToArray();
  }
  [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  static Eye() { SetProcessDPIAware(); }
  public static void Shot(IntPtr h, string file) {
    R r; GetWindowRect(h, out r);
    using (var b = new Bitmap(r.r - r.l, r.b - r.t)) { using (var g = Graphics.FromImage(b)) { IntPtr dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); } b.Save(file); }
  }
  public static string Squares(string file, int x, int y, int w) { // the picture's dark and light, one line a row
    using (var b = new Bitmap(file)) { var s = new System.Text.StringBuilder(); for (int j = 0; j < w && y + j < b.Height; j++) { for (int i = 0; i < w && x + i < b.Width; i++) s.Append(b.GetPixel(x + i, y + j).GetBrightness() < 0.5 ? '1' : '0'); s.Append('\n'); } return s.ToString(); }
  }
}
'@
$app = $null
function Get-Top($title) { [Eye]::Windows($app.Id) | Where-Object { $_.Text -eq $title } | Select-Object -First 1 }
for ($n = 1; ; $n++) {
  $in = Join-Path $Work "do-$n.json"
  $until = (Get-Date).AddSeconds(60)
  while (-not (Test-Path $in)) { if ((Get-Date) -gt $until) { if ($app -and -not $app.HasExited) { $app.Kill() }; exit }; Start-Sleep -Milliseconds 40 }
  Start-Sleep -Milliseconds 20
  $c = Get-Content $in -Raw -Encoding utf8 | ConvertFrom-Json
  $answer = @{ ok = $true }
  try {
    switch ($c.do) {
      'start' { $app = Start-Process -FilePath $Exe -ArgumentList (Get-Content $ArgsFile -Raw -Encoding utf8) -PassThru; $answer.id = $app.Id }
      'again' { $p = Start-Process -FilePath $Exe -ArgumentList $c.with -PassThru; $answer.ended = $p.WaitForExit(4000); if (-not $answer.ended) { $p.Kill() } } # a second copy must never stay
      'see' {
        $answer.running = -not $app.HasExited
        $answer.windows = @(foreach ($w in [Eye]::Windows($app.Id)) {
          $parts = [Eye]::Parts($w.Handle)
          @{ title = $w.Text; texts = @($parts | Where-Object { $_.Class -match 'STATIC' } | ForEach-Object { $_.Text }); buttons = @($parts | Where-Object { $_.Class -match 'BUTTON' } | ForEach-Object { @{ name = $_.Text; on = $_.On; focus = $_.Focus } }) }
        })
      }
      'press' {
        $b = [Eye]::Parts((Get-Top $c.window).Handle) | Where-Object { $_.Class -match 'BUTTON' -and $_.Text -eq $c.button } | Select-Object -First 1
        if (-not $b) { throw "no button $($c.button)" }
        [Eye]::Press($b.Handle)
      }
      'close' { [Eye]::Close((Get-Top $c.window).Handle) }
      'shot' {
        $w = Get-Top $c.window
        $file = Join-Path $Work $c.file
        [Eye]::Shot($w.Handle, $file)
        $q = [Eye]::Parts($w.Handle) | Where-Object { $_.Text -eq 'QR code' } | Select-Object -First 1
        if ($q) { $answer.qr = [Eye]::Squares($file, $q.Box.X - $w.Box.X, $q.Box.Y - $w.Box.Y, $q.Box.Width) }
      }
      'kill' { $app.Kill(); $null = $app.WaitForExit(3000) }
      'end' { if ($app -and -not $app.HasExited) { $app.Kill() } }
    }
  } catch { $answer = @{ ok = $false; error = "$_" } }
  $out = Join-Path $Work "did-$n"
  [IO.File]::WriteAllText("$out.tmp", (ConvertTo-Json $answer -Depth 8 -Compress))
  Move-Item "$out.tmp" "$out.json"
  if ($c.do -eq 'end') { exit }
}
