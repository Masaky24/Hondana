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
    private Task<string> errors;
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
        MinimumSize = new Size(610, 460);
        Size = new Size(1150, 825);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(19, 20, 26);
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
            errors = bridge.StandardError.ReadToEndAsync();
            string address = await bridge.StandardOutput.ReadLineAsync();
            if (closing)
                return;
            if (address == null)
                throw new InvalidOperationException((await errors).Trim());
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
            web.Settings.IsWebMessageEnabled = false;
            web.Settings.AreDefaultScriptDialogsEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.NavigationStarting += (sender, args) => { args.Cancel = args.Uri != address; };
            web.FrameNavigationStarting += (sender, args) => { args.Cancel = true; };
            web.NewWindowRequested += (sender, args) => { args.Handled = true; };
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

    private async Task StopBridge()
    {
        Process process = bridge;
        if (process == null)
            return;
        bridge = null;
        try
        {
            process.StandardInput.Close();
            await Task.Run(() => process.WaitForExit());
            if (closing && process.ExitCode != 0)
            {
                string detail = (await errors).Trim();
                MessageBox.Show(this, String.IsNullOrWhiteSpace(detail)
                    ? "Suwayomi terminó con un error." : detail,
                    "Yomu-Mihon", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
        finally
        {
            process.Dispose();
        }
    }
}
