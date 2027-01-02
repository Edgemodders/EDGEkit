// EDGEkit Remote's tray program (design, "Remote control", "R1 as built"): the player's side of Remote control.
// It turns the agent (agent.mjs) on and off, shows the QR code, and asks Allow or Deny. Off means nothing runs.
//
// C# 5 on .NET Framework 4.8, which Windows 10 and 11 have: tools/build-tray.mjs compiles it with Windows' own csc.exe.
// Beside EDGEkitRemote.exe: agent.mjs and its files, and server\ (the editor's server, with the node.exe that runs both).
//   EDGEkitRemote.exe [a link of ours]     opens the window. A link can do only that: never turn it on, never allow.
//   EDGEkitRemote.exe edgekit-remote://open   (R3, "Open my EDGEkit" on edgemods.ai): asks at the PC, Deny focused,
//   and only after Allow opens EDGEkit in this PC's browser, starting it on this PC only (no tunnel) if it was off.
//   The link is compared whole; nothing in it is read, nothing goes back to the page, and it never opens a tunnel or
//   allows a device.
//   A test build (TEST) also takes --server <folder> --agent-args "<...>"; the released one reads no other argument,
//   because a link may hold anything.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("EDGEkit Remote")]
[assembly: AssemblyProduct("EDGEkit Remote")]
[assembly: AssemblyCompany("Edgemodders")]
[assembly: AssemblyCopyright("MIT License")]

static class Program
{
	/// <summary>Open my EDGEkit's link, compared whole (case aside). Any other text is only a reason to open the window.</summary>
	static readonly string[] OpenLinks = { "edgekit-remote://open", "edgekit-remote://open/" };

	static bool WantsOpen(string[] args)
	{
#if TEST
		return args.Any(a => OpenLinks.Contains(a.Trim(), StringComparer.OrdinalIgnoreCase)); // a test build has its options too
#else
		return args.Length == 1 && OpenLinks.Contains(args[0].Trim(), StringComparer.OrdinalIgnoreCase);
#endif
	}

	[STAThread]
	static void Main(string[] args)
	{
		bool first, opening = WantsOpen(args);
		using (var one = new Mutex(true, "Local\\EDGEkitRemote", out first))
		using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\EDGEkitRemoteShow"))
		using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\EDGEkitRemoteOpen"))
		{
			if (!first) { (opening ? open : show).Set(); return; } // the running one opens its window, or asks
			Application.EnableVisualStyles();
			Application.SetCompatibleTextRenderingDefault(false);
			var main = new MainWindow(args);
			ThreadPool.RegisterWaitForSingleObject(show, delegate { main.BeginInvoke((Action)main.ShowUp); }, null, -1, false);
			ThreadPool.RegisterWaitForSingleObject(open, delegate { main.BeginInvoke((Action)main.AskOpen); }, null, -1, false);
			// Started by Open my EDGEkit's link: only the question, with no main window behind it (the owner, 2027-01-02).
			if (opening) main.AskOpen(); else main.ShowUp();
			Application.Run();
			GC.KeepAlive(one);
		}
	}
}

static class Look
{
	public static readonly Color Back = Color.FromArgb(8, 9, 13), Panel = Color.FromArgb(20, 23, 31), Text = Color.FromArgb(232, 234, 240),
		Dim = Color.FromArgb(160, 166, 180), Yellow = Color.FromArgb(252, 238, 10), Cyan = Color.FromArgb(0, 240, 255), Red = Color.FromArgb(255, 92, 108);
	static readonly float scale = ScreenScale();
	static float ScreenScale() { using (var g = Graphics.FromHwnd(IntPtr.Zero)) return g.DpiX / 96f; }
	/// <summary>A size for this screen's scale. Windows scales the fonts by itself; the rest is ours to do.</summary>
	public static int Px(int n) { return (int)Math.Round(n * scale); }
	public static Padding Pad(int left, int top, int right, int bottom) { return new Padding(Px(left), Px(top), Px(right), Px(bottom)); }
	public static int Wide { get { return Px(400); } }

	public static Label Label(string text, float size, Color color, bool bold = false)
	{
		return new Label { Text = text, AutoSize = true, MaximumSize = new Size(Wide, 0), ForeColor = color, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular), Margin = Pad(0, 0, 0, 8), Padding = new Padding(0), UseMnemonic = false };
	}

	public static Button Button(string text, Color color, EventHandler click)
	{
		var b = new Button { Text = text, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, FlatStyle = FlatStyle.Flat, ForeColor = color, BackColor = Panel, Font = new Font("Segoe UI", 10f), Padding = Pad(10, 4, 10, 4), Margin = Pad(0, 0, 8, 8), UseMnemonic = false };
		b.FlatAppearance.BorderColor = color;
		b.Click += click;
		return b;
	}

	public static FlowLayoutPanel Stack(FlowDirection direction)
	{
		return new FlowLayoutPanel { FlowDirection = direction, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = false, Margin = new Padding(0) };
	}

	public static void Window(Form f, string title)
	{
		f.Text = title;
		f.BackColor = Back;
		f.AutoScaleMode = AutoScaleMode.None;
		f.AutoSize = true;
		f.AutoSizeMode = AutoSizeMode.GrowAndShrink;
		f.FormBorderStyle = FormBorderStyle.FixedSingle;
		f.MaximizeBox = false;
		f.StartPosition = FormStartPosition.CenterScreen;
		f.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
	}
}

/// <summary>The agent as a child process, in a job that ends it and all it started when this program ends, however it ends.</summary>
sealed class Agent
{
	readonly Process process;
	readonly IntPtr job;
	readonly JavaScriptSerializer json = new JavaScriptSerializer();

	public Agent(string server, string agentFile, string more, Action<Dictionary<string, object>> heard, Action ended)
	{
		job = CreateJobObject(IntPtr.Zero, null);
		var limits = new Limits { Flags = 0x2000 }; // kill on close
		if (job == IntPtr.Zero || !SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(Limits)))) throw new InvalidOperationException("Windows did not give a job object.");
		process = new Process
		{
			StartInfo = new ProcessStartInfo(Path.Combine(server, "node.exe"), "\"" + agentFile + "\" \"" + server + "\" " + more)
			{
				UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
				StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8, WorkingDirectory = Path.GetDirectoryName(agentFile),
			},
			EnableRaisingEvents = true,
		};
		process.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
		{
			if (string.IsNullOrEmpty(e.Data)) return;
			Dictionary<string, object> m;
			try { m = json.Deserialize<Dictionary<string, object>>(e.Data); } catch (Exception) { return; }
			heard(m);
		};
		process.ErrorDataReceived += delegate { };
		process.Exited += delegate { ended(); };
		process.Start();
		if (!AssignProcessToJobObject(job, process.Handle)) { process.Kill(); throw new InvalidOperationException("Windows did not take the agent into its job."); }
		process.BeginOutputReadLine();
		process.BeginErrorReadLine();
	}

	public void Tell(object message)
	{
		try { process.StandardInput.WriteLine(json.Serialize(message)); process.StandardInput.Flush(); } catch (IOException) { } catch (InvalidOperationException) { }
	}

	/// <summary>Asks it to stop, then makes sure.</summary>
	public void Stop()
	{
		Tell(new { t = "off" });
		try { process.WaitForExit(2000); } catch (InvalidOperationException) { }
		CloseHandle(job);
	}

	[StructLayout(LayoutKind.Sequential)]
	struct Limits // JOBOBJECT_EXTENDED_LIMIT_INFORMATION
	{
		public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinSet, MaxSet; public uint Active; public UIntPtr Affinity; public uint Priority, Scheduling;
		public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes; public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
	}
	[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr security, string name);
	[DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, int size);
	[DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
	[DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
}

sealed class QrView : Control
{
	string[] rows;
	public QrView() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true); Size = new Size(Look.Px(260), Look.Px(260)); Margin = Look.Pad(0, 4, 0, 8); BackColor = Color.White; Text = AccessibleName = "QR code"; }
	public string[] Rows { set { rows = value; Invalidate(); } }
	protected override void OnPaint(PaintEventArgs e)
	{
		e.Graphics.Clear(Color.White);
		if (rows == null) return;
		int n = rows.Length + 8, size = Math.Max(1, Width / n), from = (Width - size * rows.Length) / 2; // a white edge of four squares
		for (int r = 0; r < rows.Length; r++) for (int c = 0; c < rows.Length; c++) if (rows[r][c] == '1') e.Graphics.FillRectangle(Brushes.Black, from + c * size, from + r * size, size, size);
	}
}

/// <summary>Allow or Deny, for one device. Deny has the focus, closing it denies, and Allow waits a moment, so a key pressed for something else cannot allow.</summary>
sealed class AskWindow : Form
{
	bool answered;
	public AskWindow(string name, string code, Action<bool> answer)
	{
		Look.Window(this, "EDGEkit Remote: a new device");
		TopMost = true;
		MinimizeBox = false;
		var all = Look.Stack(FlowDirection.TopDown);
		all.Padding = Look.Pad(22, 18, 22, 14);
		all.Controls.Add(Look.Label("A new device wants to control this PC", 13f, Look.Yellow, true));
		all.Controls.Add(Look.Label(name, 11f, Look.Text));
		all.Controls.Add(Look.Label(code, 30f, Look.Cyan, true));
		all.Controls.Add(Look.Label("Allow it only if the device in your hands shows this same number. It will be able to do anything you can do on this PC, until you remove it.", 10f, Look.Text));
		Action<bool> done = delegate(bool yes) { if (answered) return; answered = true; answer(yes); Close(); };
		var row = Look.Stack(FlowDirection.LeftToRight);
		var deny = Look.Button("Deny", Look.Text, delegate { done(false); });
		var allow = Look.Button("Allow", Look.Yellow, delegate { done(true); });
		allow.Enabled = false;
		allow.BackColor = Look.Dim; // readable while it waits
		var wait = new System.Windows.Forms.Timer { Interval = 1500 };
		wait.Tick += delegate { wait.Dispose(); if (IsDisposed) return; allow.Enabled = true; allow.BackColor = Look.Panel; };
		Shown += delegate { deny.Focus(); Activate(); wait.Start(); };
		row.Controls.Add(deny);
		row.Controls.Add(allow);
		all.Controls.Add(row);
		Controls.Add(all);
		CancelButton = deny;
		FormClosed += delegate { wait.Dispose(); if (!answered) { answered = true; answer(false); } };
	}
	/// <summary>The time ran out, or the agent stopped: nothing left to answer.</summary>
	public void Withdraw() { answered = true; Close(); }
}

/// <summary>Open my EDGEkit's question: a web page asked, so the PC decides. Deny has the focus, closing it denies, and Allow waits a moment.</summary>
sealed class OpenWindow : Form
{
	bool answered;
	public OpenWindow(Action<bool> answer)
	{
		Look.Window(this, "EDGEkit Remote: open EDGEkit?");
		TopMost = true;
		MinimizeBox = false;
		var all = Look.Stack(FlowDirection.TopDown);
		all.Padding = Look.Pad(22, 18, 22, 14);
		all.Controls.Add(Look.Label("Open EDGEkit in this PC's browser?", 13f, Look.Yellow, true));
		all.Controls.Add(Look.Label("A web page asked for it. Allow only if you just chose Open my EDGEkit. It opens on this PC only: no other device can get in this way.", 10f, Look.Text));
		Action<bool> done = delegate(bool yes) { if (answered) return; answered = true; answer(yes); Close(); };
		var row = Look.Stack(FlowDirection.LeftToRight);
		var deny = Look.Button("Deny", Look.Text, delegate { done(false); });
		var allow = Look.Button("Allow", Look.Yellow, delegate { done(true); });
		allow.Enabled = false;
		allow.BackColor = Look.Dim;
		var wait = new System.Windows.Forms.Timer { Interval = 1500 };
		wait.Tick += delegate { wait.Dispose(); if (IsDisposed) return; allow.Enabled = true; allow.BackColor = Look.Panel; };
		Shown += delegate { deny.Focus(); Activate(); wait.Start(); };
		row.Controls.Add(deny);
		row.Controls.Add(allow);
		all.Controls.Add(row);
		Controls.Add(all);
		CancelButton = deny;
		FormClosed += delegate { wait.Dispose(); if (!answered) { answered = true; answer(false); } };
	}
}

sealed class MainWindow : Form
{
	// The tunnels (other devices) are in a build only with TUNNELS: the first release carries this PC only, until R1's test
	// from another device has passed (the owner, 2027-01-01). Test builds have them.
#if TUNNELS
	static readonly bool Tunnels = true;
#else
	static readonly bool Tunnels = false;
#endif
	static string OffAction { get { return Tunnels ? "Turn on" : "Open in this PC's browser"; } }

	readonly string server, agentFile, more;
	readonly NotifyIcon tray;
	readonly Label status = Look.Label("Off", 11f, Look.Text);
	readonly Label problem = Look.Label("", 10f, Look.Red);
	readonly Label about = Look.Label("Use EDGEkit on this PC from another device's browser.\n\nWhile it is on, a device you allow can do anything you can do on this PC, so allow only your own. Each new device needs the code shown here and your Allow.\n\nThe first time, it gets Cloudflare's tunnel program (cloudflared, 53 MB) from Cloudflare's GitHub page. What you see and type passes through Cloudflare, which could read it.", 9.5f, Look.Dim);
	// The owner accepted this for the preview with this warning (2026-12-20; design, "R1 as built", what is left).
	readonly Label warning = Look.Label("Preview: on the other device, the pages of all the EDGE tools share one web address. A harmful mod file or web page that got its own code running inside one tool could read the others and press their buttons. Open only files you trust.", 9.5f, Look.Yellow);
	readonly Button power, connect, local, copy;
	string link;
	readonly FlowLayoutPanel code = Look.Stack(FlowDirection.TopDown); // the QR code, its text and its button
	readonly QrView qr = new QrView();
	readonly Label qrText = Look.Label("", 10f, Look.Text);
	readonly FlowLayoutPanel devices = Look.Stack(FlowDirection.TopDown);
	readonly FlowLayoutPanel buttons = Look.Stack(FlowDirection.LeftToRight);
	readonly System.Windows.Forms.Timer countdown = new System.Windows.Forms.Timer { Interval = 500 };
	DateTime codeEnds;
	Agent agent;
	int run; // which agent a message came from: an old one's last words are not this one's
	string state = "off";
	AskWindow ask;
	string askId;
	OpenWindow opening; // Open my EDGEkit's question, while it shows
	bool openWhenOn; // after Allow: open this PC's browser as soon as it is on
	bool hereOnly; // started by Open my EDGEkit: this PC only, no tunnel, so no devices

	public MainWindow(string[] args)
	{
		var here = Path.GetDirectoryName(Application.ExecutablePath);
		server = Path.Combine(here, "server");
		more = "";
#if TEST
		Func<string, string, string> opt = delegate(string name, string otherwise) { int i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : otherwise; };
		server = opt("--server", server);
		more = opt("--agent-args", more);
#endif
		agentFile = Path.Combine(here, "agent.mjs");

		Look.Window(this, "EDGEkit Remote");
		power = Look.Button(OffAction, Look.Yellow, delegate { if (agent == null) { if (Tunnels) TurnOn(); else OpenHere(); } else TurnOff("Off"); });
		connect = Look.Button("Connect a device", Look.Cyan, delegate { Tell(new { t = "code" }); });
		local = Look.Button("Open in this PC's browser", Look.Text, delegate { Tell(new { t = "local" }); });
		copy = Look.Button("Copy the link instead", Look.Text, delegate { if (link != null) Copy(link); });
		var all = Look.Stack(FlowDirection.TopDown);
		all.Padding = Look.Pad(22, 18, 22, 14);
		all.MinimumSize = new Size(Look.Wide, 0);
		all.Controls.Add(Look.Label("EDGEkit Remote", 16f, Look.Yellow, true));
		all.Controls.Add(status);
		problem.Visible = false;
		all.Controls.Add(problem);
		if (!Tunnels) about.Text = "Use EDGEkit in this PC's browser, with the EDGE tools. Open my EDGEkit on edgemods.ai comes here too, and asks you first.\n\nIt runs on this PC only: no other device can get in.";
		all.Controls.Add(about);
		all.Controls.Add(warning);
		code.Controls.Add(qr);
		code.Controls.Add(qrText);
		code.Controls.Add(copy);
		code.Visible = false;
		all.Controls.Add(code);
		all.Controls.Add(devices);
		buttons.Controls.Add(power);
		buttons.Controls.Add(connect);
		buttons.Controls.Add(local);
		all.Controls.Add(buttons);
		Controls.Add(all);
		AcceptButton = null;

		tray = new NotifyIcon { Icon = Icon, Text = "EDGEkit Remote: off", Visible = true, ContextMenuStrip = new ContextMenuStrip() };
		tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowUp(); };
		tray.BalloonTipClicked += delegate { ShowUp(); };
		tray.ContextMenuStrip.Items.Add("Open", null, delegate { ShowUp(); });
		var toggle = tray.ContextMenuStrip.Items.Add(OffAction, null, delegate { if (agent == null) { if (Tunnels) TurnOn(); else OpenHere(); } else TurnOff("Off"); });
		tray.ContextMenuStrip.Items.Add("Exit", null, delegate { Quit(); });
		tray.ContextMenuStrip.Opening += delegate { toggle.Text = agent == null ? OffAction : "Turn off"; };
		countdown.Tick += delegate { Countdown(); };
		CreateHandle(); // messages are passed to this thread through it, window shown or not
		Draw("Off", new object[0]);
	}

	public void ShowUp() { Show(); WindowState = FormWindowState.Normal; Activate(); }

	/// <summary>Open my EDGEkit's link arrived: ask at the PC. A second link while the question shows only brings it forward.</summary>
	public void AskOpen()
	{
		if (opening != null && !opening.IsDisposed) { opening.Activate(); return; }
		opening = new OpenWindow(delegate(bool yes)
		{
			opening = null;
			if (yes)
			{
				OpenHere();
				// With no main window showing, the tray icon is all there is: say where to turn it off.
				if (!Visible && agent != null) tray.ShowBalloonTip(6000, "EDGEkit Remote is on", "EDGEkit opens in your browser. Turn it off from this icon.", ToolTipIcon.None);
			}
			else if (agent == null && !Visible) Quit(); // denied with nothing running and no window: nothing is left
		});
		opening.Show();
	}

	/// <summary>After Allow: this PC's browser, starting it on this PC only if it was off. Never a tunnel, never a device.</summary>
	void OpenHere()
	{
		if (agent == null) { TurnOn(true); if (agent != null) openWhenOn = true; }
		else if (state == "on") Tell(new { t = "local" });
		else openWhenOn = true;
	}

	// Closed while on: it stays in the tray. Closed while off: the program ends.
	protected override void OnFormClosing(FormClosingEventArgs e)
	{
		if (e.CloseReason == CloseReason.UserClosing && agent != null)
		{
			e.Cancel = true;
			Hide();
			tray.ShowBalloonTip(4000, "EDGEkit Remote is still on", "Turn it off from its icon here.", ToolTipIcon.None);
			return;
		}
		base.OnFormClosing(e);
		if (e.CloseReason != CloseReason.ApplicationExitCall) Quit();
	}

	void Quit()
	{
		if (agent != null) TurnOff("Off");
		tray.Visible = false;
		Application.Exit();
	}

	void Tell(object message) { if (agent != null) agent.Tell(message); }

	void TurnOn(bool here = false)
	{
		using (var me = WindowsIdentity.GetCurrent())
			if (new WindowsPrincipal(me).IsInRole(WindowsBuiltInRole.Administrator)) { Draw("EDGEkit Remote was started as administrator, so a connected device would be one too. Close it and start it normally.", new object[0]); return; }
		int mine = ++run;
		state = "starting";
		hereOnly = here;
		try
		{
			agent = new Agent(server, agentFile, here ? (more + " --local").Trim() : more,
				delegate(Dictionary<string, object> m) { BeginInvoke((Action)delegate { if (mine == run) Heard(m); }); },
				delegate { BeginInvoke((Action)delegate { if (mine == run && agent != null) TurnOff(state == "off" ? status.Text : "Remote control stopped by itself."); }); });
			Draw("Starting...", new object[0]);
		}
		catch (Exception err) { agent = null; state = "off"; Draw("It did not start: " + err.Message, new object[0]); }
	}

	void TurnOff(string why)
	{
		run++;
		var old = agent;
		agent = null;
		state = "off";
		openWhenOn = false;
		hereOnly = false;
		Withdraw();
		NoCode();
		problem.Visible = false;
		Draw(why, new object[0]);
		if (old != null) old.Stop();
	}

	static string Str(Dictionary<string, object> m, string key) { object v; return m.TryGetValue(key, out v) ? v as string : null; }

	void Heard(Dictionary<string, object> m)
	{
		switch (Str(m, "t"))
		{
			case "state":
				state = Str(m, "status");
				var list = ((System.Collections.IEnumerable)m["devices"]).Cast<object>().ToArray();
				Draw(Str(m, "text"), list);
				if (openWhenOn && state == "on") { openWhenOn = false; Tell(new { t = "local" }); }
				break;
			case "entered": // nobody signs in silently
				tray.ShowBalloonTip(5000, "EDGEkit Remote", Str(m, "name") + " is connected to this PC.", ToolTipIcon.None);
				break;
			case "problem":
				problem.Text = Str(m, "text");
				problem.Visible = true;
				tray.ShowBalloonTip(8000, "EDGEkit Remote", problem.Text, ToolTipIcon.Warning);
				break;
			case "pending":
				Withdraw();
				var id = Str(m, "id");
				if (id == null) break;
				NoCode();
				askId = id;
				ask = new AskWindow(Str(m, "name"), Str(m, "code"), delegate(bool yes) { if (askId == id) { askId = null; Tell(new { t = "decide", id = id, yes = yes }); } });
				ask.Show();
				break;
			case "code":
				qr.Rows = ((System.Collections.IEnumerable)m["rows"]).Cast<string>().ToArray();
				link = Str(m, "link");
				codeEnds = DateTime.UtcNow.AddSeconds(Convert.ToDouble(m["seconds"]));
				connect.Text = "New code";
				countdown.Start();
				Countdown();
				code.Visible = true;
				break;
			case "open":
				var url = Str(m, "url");
				if (url == null || !Regex.IsMatch(url, "^http://[a-z0-9]+\\.localhost:[0-9]+/-edgekit/enter#[A-Za-z0-9_-]+\\z")) break;
#if TEST
				// A test writes the address down instead of opening the PC's real browser.
				var note = Environment.GetEnvironmentVariable("EDGEKIT_REMOTE_TEST_OPENED");
				if (!string.IsNullOrEmpty(note)) { File.WriteAllText(note, url); break; }
#endif
				Process.Start(url);
				break;
		}
	}

	// The link lets a new device ask: Windows is told to keep it out of the clipboard's history and its cloud.
	static void Copy(string text)
	{
		var data = new DataObject();
		data.SetText(text);
		data.SetData("ExcludeClipboardContentFromMonitorProcessing", new MemoryStream(new byte[4]));
		data.SetData("CanIncludeInClipboardHistory", new MemoryStream(new byte[4]));
		data.SetData("CanUploadToCloudClipboard", new MemoryStream(new byte[4]));
		try { Clipboard.SetDataObject(data, true); } catch (ExternalException) { } // another program holds it: press again
	}

	void Withdraw() { askId = null; var old = ask; ask = null; if (old != null && !old.IsDisposed) old.Withdraw(); }

	void Countdown()
	{
		int left = (int)Math.Ceiling((codeEnds - DateTime.UtcNow).TotalSeconds);
		if (left <= 0) { NoCode(); return; }
		qrText.Text = "Scan this with your device's camera. It works once, for " + left + " seconds.";
	}

	void NoCode() { countdown.Stop(); code.Visible = false; qr.Rows = null; link = null; connect.Text = "Connect a device"; }

	void Draw(string text, object[] list)
	{
		SuspendLayout();
		bool on = state == "on";
		status.Text = text;
		status.ForeColor = on ? Look.Cyan : Look.Text;
		about.Visible = agent == null;
		warning.Visible = agent == null && Tunnels;
		power.Text = agent == null ? OffAction : "Turn off";
		connect.Visible = on && !hereOnly; // on this PC only there is no address for a device
		local.Visible = on;
		tray.Text = "EDGEkit Remote: " + (agent == null ? "off" : on ? "on" : "starting");
		var old = devices.Controls.Cast<Control>().ToArray();
		devices.Controls.Clear();
		foreach (var c in old) c.Dispose();
		if (agent != null && list.Length > 0) devices.Controls.Add(Look.Label("Your devices", 11f, Look.Yellow, true));
		if (agent != null) foreach (var d in list.Cast<Dictionary<string, object>>())
		{
			var id = Str(d, "id");
			var name = Str(d, "name");
			bool live = (bool)d["live"], signedIn = (bool)d["signedIn"];
			DateTime seen;
			var when = live ? "connected now" : signedIn ? "signed in" : DateTime.TryParse(Str(d, "lastSeen"), out seen) ? "last here " + seen.ToLocalTime().ToString("g") : "";
			devices.Controls.Add(Look.Label(name + ", " + when, 10f, signedIn ? Look.Cyan : Look.Text));
			var row = Look.Stack(FlowDirection.LeftToRight);
			if (signedIn) row.Controls.Add(Look.Button("Disconnect", Look.Text, delegate { Tell(new { t = "disconnect", id = id }); }));
			if (id != "local") row.Controls.Add(Look.Button("Remove", Look.Red, delegate { Tell(new { t = "forget", id = id }); }));
			devices.Controls.Add(row);
		}
		ResumeLayout(true);
	}
}
