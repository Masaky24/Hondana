// SPDX-License-Identifier: MPL-2.0
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class ReaderWindow : Form
{
    private readonly Label status;
    private WebView2 view;
    private Process bridge;
    private readonly StringBuilder errors = new StringBuilder();
    private Task stopTask;
    private bool closing;
    private bool canClose;

    private readonly string data;
    private readonly string lostLibrary;

    private static string AppFolder
    {
        get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Hondana"); }
    }

    // Where the library lives, first match wins:
    //   1. HONDANA_DATA_DIR;  2. portable: a "datos" folder or "portable.txt" next to Hondana.exe;
    //   3. the development layout ..\work\datos-cliente, if it exists;
    //   4. the library used last time (remembered in %LOCALAPPDATA%\Hondana\biblioteca.txt), so moving
    //      the program folder keeps it;  5. %LOCALAPPDATA%\Hondana\datos.
    // "lost" names a remembered library that is gone (deleted, or on a disconnected drive);
    // it is null when the path came from HONDANA_DATA_DIR or portable mode.
    private static string ResolveDataFolder(out string lost)
    {
        lost = null;
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string fromEnvironment = Environment.GetEnvironmentVariable("HONDANA_DATA_DIR");
        if (!String.IsNullOrWhiteSpace(fromEnvironment))
            return Path.GetFullPath(fromEnvironment);
        string portable = Path.Combine(root, "datos");
        if (Directory.Exists(portable) || File.Exists(Path.Combine(root, "portable.txt")))
            return Path.GetFullPath(portable);
        lost = "";
        string chosen = null;
        string development = Path.GetFullPath(Path.Combine(root, "..", "work", "datos-cliente"));
        string memo = Path.Combine(AppFolder, "biblioteca.txt");
        string remembered = null;
        try { remembered = File.ReadAllText(memo).Trim(); } catch (Exception) { }
        if (Directory.Exists(development))
            chosen = development;
        else if (!String.IsNullOrEmpty(remembered) && Directory.Exists(remembered))
            chosen = remembered;
        else
        {
            chosen = Path.Combine(AppFolder, "datos");
            if (!String.IsNullOrEmpty(remembered) && !String.Equals(remembered, chosen, StringComparison.OrdinalIgnoreCase))
                lost = remembered;
        }
        try
        {
            Directory.CreateDirectory(AppFolder);
            if (lost.Length == 0)
                File.WriteAllText(memo, chosen);
        }
        catch (Exception) { }
        return chosen;
    }

    [DllImport("user32.dll")]
    private static extern bool AllowSetForegroundWindow(int processId);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string lost;
        string data = ResolveDataFolder(out lost);

        // One window per data folder: a second launch brings the open one to the front instead of
        // fighting over the same library (two engines on one database fail and skew measurements).
        string key;
        using (var sha = SHA256.Create())
            key = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(data.ToUpperInvariant())), 0, 10).Replace("-", "");
        bool created;
        using (var owner = new Mutex(true, "Local\\Hondana-" + key, out created))
        {
            if (!created)
            {
                try
                {
                    AllowSetForegroundWindow(-1);
                    using (var other = EventWaitHandle.OpenExisting("Local\\Hondana-mostrar-" + key))
                        other.Set();
                }
                catch (Exception) { }
                return;
            }
            using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\Hondana-mostrar-" + key))
                Application.Run(new ReaderWindow(data, lost, show));
        }
    }

    private ReaderWindow(string data, string lostLibrary, EventWaitHandle show)
    {
        this.data = data;
        this.lostLibrary = lostLibrary;
        var watcher = new Thread(() => {
            try
            {
                while (show.WaitOne())
                    BeginInvoke(new Action(BringToUser));
            }
            catch (Exception) { } // the window or the event is gone: the app is closing
        }) { IsBackground = true };
        HandleCreated += (sender, args) => watcher.Start();
        Text = "Hondana";
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
        MinimumSize = new Size(720, 520);
        Size = new Size(1280, 860);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(16, 17, 22);
        status = new Label {
            Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
            ForeColor = Color.White, Font = new Font("Segoe UI", 12),
            Text = "Iniciando Suwayomi…"
        };
        Controls.Add(status);
        RestorePlacement();
        Shown += async (sender, args) => await OpenReader();
        FormClosing += CloseReader;
    }

    private async Task OpenReader()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            if (!String.IsNullOrEmpty(lostLibrary))
            {
                if (MessageBox.Show(this, "No se encuentra tu biblioteca anterior:\n\n" + lostLibrary +
                        "\n\nSi está en un disco desconectado, conéctalo y vuelve a abrir Hondana. " +
                        "¿Empezar una biblioteca nueva en\n" + data + "?", "Hondana",
                        MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                {
                    canClose = true;
                    Close();
                    return;
                }
                try { File.WriteAllText(Path.Combine(AppFolder, "biblioteca.txt"), data); } catch (Exception) { }
            }
            Directory.CreateDirectory(data);
            dataDir = data;
            string python = Path.Combine(root, "python", "python.exe");
            string motor = Path.Combine(root, "runtime", "suwayomi");
            var info = new ProcessStartInfo(python) {
                Arguments = "-X utf8 -B -m desktop.server --bundle \"" + motor + "\" --data \"" + data + "\"",
                WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true,
                RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            bridge = Process.Start(info);
            Process started = bridge;
            started.ErrorDataReceived += RememberBridgeError;
            started.BeginErrorReadLine();
            Task<string> readiness = started.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(readiness, Task.Delay(90000)) != readiness)
                throw new TimeoutException("Suwayomi no terminó de iniciar. Vuelve a abrir Hondana.");
            string address = await readiness;
            if (closing)
                return;
            if (address == null)
            {
                await Task.Run(() => started.WaitForExit(1200));
                throw new InvalidOperationException(BridgeErrors());
            }
            Uri local;
            if (!Uri.TryCreate(address, UriKind.Absolute, out local) ||
                local.Scheme != Uri.UriSchemeHttp || local.Host != "127.0.0.1" ||
                local.UserInfo != "" || local.IsDefaultPort)
                throw new InvalidOperationException("No se recibió una dirección local válida.");

            status.Text = "Abriendo el lector…";
            view = new WebView2 { Dock = DockStyle.Fill, Visible = false };
            Controls.Add(view);
            var environment = await CoreWebView2Environment.CreateAsync(
                null, Path.Combine(data, "perfil-webview"));
            if (closing)
                return;
            webEnvironment = environment;
            await view.EnsureCoreWebView2Async(environment);
            if (closing)
                return;
            var web = view.CoreWebView2;
            web.Settings.AreHostObjectsAllowed = false;
            // Web messages carry one request only: "pick-folder:<id>". The chosen path goes to the
            // bridge over its private stdin; the page only gets an opaque token and the folder name.
            web.Settings.IsWebMessageEnabled = true;
            web.WebMessageReceived += (sender, args) => PickFolder(web, address, args);
            web.Settings.AreDefaultScriptDialogsEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreDefaultContextMenusEnabled = false;
            // Only the bridge page itself may load; a reload keeps its #/route fragment.
            web.NavigationStarting += (sender, args) => {
                int hash = args.Uri.IndexOf('#');
                args.Cancel = (hash < 0 ? args.Uri : args.Uri.Substring(0, hash)) != address;
            };
            web.FrameNavigationStarting += (sender, args) => { args.Cancel = true; };
            web.NewWindowRequested += (sender, args) => { args.Handled = true; };
            web.ContainsFullScreenElementChanged += (sender, args) => SetFullScreen(web.ContainsFullScreenElement);
            web.NavigationCompleted += (sender, args) => {
                if (closing)
                    return;
                if (!args.IsSuccess)
                {
                    status.Text = "No se pudo abrir el lector local. Vuelve a iniciar Hondana.";
                    return;
                }
                view.Visible = true;
                view.BringToFront();
                status.Visible = false;
            };
            web.Navigate(address);
            return;
        }
        catch (Exception error)
        {
            if (closing)
                return;
            status.Text = String.IsNullOrWhiteSpace(error.Message)
                ? "No se pudo iniciar Suwayomi." : error.Message;
        }
        await StopBridge();
    }

    private bool picking;
    private string dataDir;

    private void PickFolder(CoreWebView2 web, string address, CoreWebView2WebMessageReceivedEventArgs args)
    {
        string message;
        try { message = args.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
        if (!args.Source.StartsWith(address, StringComparison.Ordinal) || message == null)
            return;
        if (message == "open-backups")
        {
            OpenBackups();
            return;
        }
        if (message.StartsWith("open-webview:", StringComparison.Ordinal))
        {
            OpenVerification(web, message.Substring("open-webview:".Length));
            return;
        }
        var match = System.Text.RegularExpressions.Regex.Match(message, "^pick-folder:([A-Za-z0-9]{1,32})(:backup)?$");
        if (!match.Success)
            return;
        string id = match.Groups[1].Value;
        string title = match.Groups[2].Success
            ? "Elige dónde guardar el respaldo" : "Elige dónde guardar los capítulos exportados";
        if (picking || bridge == null || bridge.HasExited)
        {
            web.PostWebMessageAsJson("{\"id\":\"" + id + "\",\"cancel\":true}");
            return;
        }
        picking = true;
        try
        {
            {
                string chosen = FolderPicker.Show(this, title);
                if (chosen == null || !Directory.Exists(chosen))
                {
                    web.PostWebMessageAsJson("{\"id\":\"" + id + "\",\"cancel\":true}");
                    return;
                }
                string path = Path.GetFullPath(chosen);
                byte[] random = new byte[16];
                using (var generator = System.Security.Cryptography.RandomNumberGenerator.Create())
                    generator.GetBytes(random);
                string token = BitConverter.ToString(random).Replace("-", "").ToLowerInvariant();
                byte[] line = new UTF8Encoding(false).GetBytes("folder " + token + " " + path + "\n");
                Stream input = bridge.StandardInput.BaseStream;
                input.Write(line, 0, line.Length);
                input.Flush();
                string name = new DirectoryInfo(path).Name;
                if (String.IsNullOrEmpty(name)) name = path;
                web.PostWebMessageAsJson("{\"id\":\"" + id + "\",\"token\":\"" + token + "\",\"name\":" + JsonString(name) + "}");
            }
        }
        catch (Exception)
        {
            web.PostWebMessageAsJson("{\"id\":\"" + id + "\",\"cancel\":true}");
        }
        finally
        {
            picking = false;
        }
    }

    // Shows the engine's backup folder (automatic backups and safety copies) in Explorer.
    private void OpenBackups()
    {
        if (dataDir == null)
            return;
        try
        {
            string folder = Path.Combine(dataDir, "backups");
            Directory.CreateDirectory(folder);
            Process.Start(new ProcessStartInfo("explorer.exe", "\"" + folder + "\"") { UseShellExecute = true });
        }
        catch (Exception) { }
    }

    private static string JsonString(string value)
    {
        var text = new StringBuilder("\"");
        foreach (char c in value)
        {
            if (c == '"' || c == '\\') text.Append('\\').Append(c);
            else if (c < ' ') text.Append("\\u").Append(((int)c).ToString("x4"));
            else text.Append(c);
        }
        return text.Append('"').ToString();
    }

    // ----- source verification: the engine's own browser page, in a window of its own ------------
    private CoreWebView2Environment webEnvironment;
    private Form verification;
    private static readonly System.Text.RegularExpressions.Regex EnginePage =
        new System.Text.RegularExpressions.Regex(@"^http://127\.0\.0\.1:(\d{1,5})/api/v1/webview(#[A-Za-z0-9%._~\-]{0,6000})?$");

    private async void OpenVerification(CoreWebView2 owner, string url)
    {
        var match = EnginePage.Match(url);
        if (!match.Success || webEnvironment == null)
            return;
        if (verification != null)
        {
            verification.Activate();
            return;
        }
        string origin = "http://127.0.0.1:" + match.Groups[1].Value + "/api/v1/webview";
        var form = new Form {
            Text = "Verificación de la fuente — ciérrala cuando la página cargue normal",
            Icon = Icon, Size = new Size(1100, 800), StartPosition = FormStartPosition.CenterParent,
            BackColor = BackColor, MinimumSize = new Size(600, 400)
        };
        var page = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
        form.Controls.Add(page);
        verification = form;
        form.FormClosed += (sender, args) => {
            verification = null;
            page.Dispose();
            try { owner.PostWebMessageAsJson("{\"webviewClosed\":true}"); } catch (Exception) { }
        };
        form.Show(this);
        try
        {
            await page.EnsureCoreWebView2Async(webEnvironment);
            var web = page.CoreWebView2;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsWebMessageEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            // The engine's browser page is the only thing this window shows; the site itself
            // runs in the engine's Chromium and arrives here as pictures.
            web.NavigationStarting += (sender, args) => {
                int hash = args.Uri.IndexOf('#');
                args.Cancel = (hash < 0 ? args.Uri : args.Uri.Substring(0, hash)) != origin;
            };
            web.FrameNavigationStarting += (sender, args) => { args.Cancel = true; };
            web.NewWindowRequested += (sender, args) => { args.Handled = true; };
            web.Navigate(url);
        }
        catch (Exception)
        {
            if (!form.IsDisposed)
                form.Close();
        }
    }

    private void BringToUser()
    {
        if (WindowState == FormWindowState.Minimized)
            WindowState = fullScreen ? FormWindowState.Maximized : stateBeforeMinimize;
        Show();
        Activate();
        SetForegroundWindow(Handle);
    }

    // ----- window placement (size, position, monitor), kept in the data folder ---------------
    private FormWindowState stateBeforeMinimize = FormWindowState.Normal;
    private Rectangle normalBounds;

    private string PlacementFile { get { return Path.Combine(data, "ventana.txt"); } }

    private void RestorePlacement()
    {
        Resize += (sender, args) => {
            if (WindowState != FormWindowState.Minimized && !fullScreen)
                stateBeforeMinimize = WindowState;
            if (WindowState == FormWindowState.Normal && !fullScreen)
                normalBounds = Bounds;
        };
        Move += (sender, args) => {
            if (WindowState == FormWindowState.Normal && !fullScreen)
                normalBounds = Bounds;
        };
        try
        {
            string[] parts = File.ReadAllText(PlacementFile).Trim().Split(' ');
            if (parts.Length != 5)
                return;
            var saved = new Rectangle(int.Parse(parts[0]), int.Parse(parts[1]), int.Parse(parts[2]), int.Parse(parts[3]));
            if (saved.Width < MinimumSize.Width || saved.Height < MinimumSize.Height)
                return;
            // Only if a good part of it is on a screen that is still connected.
            foreach (Screen screen in Screen.AllScreens)
            {
                Rectangle seen = Rectangle.Intersect(screen.WorkingArea, saved);
                if (seen.Width >= 200 && seen.Height >= 150)
                {
                    StartPosition = FormStartPosition.Manual;
                    Bounds = saved;
                    normalBounds = saved;
                    if (parts[4] == "1")
                        WindowState = FormWindowState.Maximized;
                    return;
                }
            }
        }
        catch (Exception) { }
    }

    private void SavePlacement()
    {
        try
        {
            Rectangle box = normalBounds.Width > 0 ? normalBounds : Bounds;
            bool maximized = fullScreen ? stateBeforeFullScreen == FormWindowState.Maximized
                : WindowState == FormWindowState.Maximized ||
                  (WindowState == FormWindowState.Minimized && stateBeforeMinimize == FormWindowState.Maximized);
            if (Directory.Exists(data))
                File.WriteAllText(PlacementFile, box.X + " " + box.Y + " " + box.Width + " " + box.Height + " " + (maximized ? "1" : "0"));
        }
        catch (Exception) { }
    }

    private FormWindowState stateBeforeFullScreen = FormWindowState.Normal;
    private bool fullScreen;

    // The reader asks for full screen through the web API; the window follows it.
    private void SetFullScreen(bool enabled)
    {
        if (enabled == fullScreen)
            return;
        fullScreen = enabled;
        if (enabled)
        {
            stateBeforeFullScreen = WindowState;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = stateBeforeFullScreen;
        }
    }

    private void RememberBridgeError(object sender, DataReceivedEventArgs args)
    {
        if (args.Data == null)
            return;
        lock (errors)
        {
            errors.AppendLine(args.Data);
            if (errors.Length > 8192)
                errors.Remove(0, errors.Length - 8192);
        }
    }

    private string BridgeErrors()
    {
        lock (errors)
            return errors.ToString().Trim();
    }

    private async void CloseReader(object sender, FormClosingEventArgs args)
    {
        if (canClose)
            return;
        args.Cancel = true;
        if (closing)
            return;
        closing = true;
        SavePlacement();
        if (view != null)
            view.Visible = false;
        status.Text = "Cerrando Suwayomi…";
        status.Visible = true;
        await StopBridge();
        canClose = true;
        Close();
    }

    private Task StopBridge()
    {
        if (stopTask == null)
            stopTask = StopOwnedBridge();
        return stopTask;
    }

    private async Task StopOwnedBridge()
    {
        Process process = bridge;
        if (process == null)
            return;
        bridge = null;
        try
        {
            await Task.Run(() =>
            {
                try { process.StandardInput.Close(); }
                catch (IOException) { }
                if (!process.WaitForExit(22000))
                {
                    if (!process.HasExited)
                    {
                        try { process.Kill(); }
                        catch (InvalidOperationException) { }
                    }
                    process.WaitForExit(1000);
                }
            });
        }
        catch (System.ComponentModel.Win32Exception error)
        {
            // Record failure to close the process owned by this window.
            lock (errors)
                errors.AppendLine(error.Message);
        }
        finally
        {
            process.Dispose();
        }
    }
}
