// SPDX-License-Identifier: MPL-2.0
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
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

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new ReaderWindow());
    }

    private ReaderWindow()
    {
        Text = "Yomu-Mihon";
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
        Shown += async (sender, args) => await OpenReader();
        FormClosing += CloseReader;
    }

    private async Task OpenReader()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string data = Environment.GetEnvironmentVariable("YOMU_DATA_DIR");
            if (String.IsNullOrWhiteSpace(data))
                data = Path.Combine(root, "..", "work", "datos-cliente");
            data = Path.GetFullPath(data);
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
                throw new TimeoutException("Suwayomi no terminó de iniciar. Vuelve a abrir Yomu-Mihon.");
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
            web.NavigationStarting += (sender, args) => { args.Cancel = args.Uri != address; };
            web.FrameNavigationStarting += (sender, args) => { args.Cancel = true; };
            web.NewWindowRequested += (sender, args) => { args.Handled = true; };
            web.ContainsFullScreenElementChanged += (sender, args) => SetFullScreen(web.ContainsFullScreenElement);
            web.NavigationCompleted += (sender, args) => {
                if (closing)
                    return;
                if (!args.IsSuccess)
                {
                    status.Text = "No se pudo abrir el lector local. Vuelve a iniciar Yomu-Mihon.";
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

    private void PickFolder(CoreWebView2 web, string address, CoreWebView2WebMessageReceivedEventArgs args)
    {
        string message;
        try { message = args.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
        if (!args.Source.StartsWith(address, StringComparison.Ordinal) || message == null ||
            !System.Text.RegularExpressions.Regex.IsMatch(message, "^pick-folder:[A-Za-z0-9]{1,32}$"))
            return;
        string id = message.Substring("pick-folder:".Length);
        if (picking || bridge == null || bridge.HasExited)
        {
            web.PostWebMessageAsJson("{\"id\":\"" + id + "\",\"cancel\":true}");
            return;
        }
        picking = true;
        try
        {
            using (var dialog = new FolderBrowserDialog {
                Description = "Elige dónde guardar los capítulos exportados",
                ShowNewFolderButton = true })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK || !Directory.Exists(dialog.SelectedPath))
                {
                    web.PostWebMessageAsJson("{\"id\":\"" + id + "\",\"cancel\":true}");
                    return;
                }
                string path = Path.GetFullPath(dialog.SelectedPath);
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
