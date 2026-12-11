using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace UniMate.DesktopCompanion
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            bool created;
            using (var instance = new Mutex(false, @"Local\UniMateDesktopCompanion", out created))
            {
                if (!created)
                {
                    MessageBox.Show("UniMate is already open. Look for it on the taskbar or press Ctrl+Alt+U.",
                        "UniMate", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var dock = new CompanionDock())
                {
                    Application.Run(dock);
                }
            }
        }
    }

    internal sealed class CompanionDock : Form
    {
        private const int HotkeyId = 1;
        private const int HotkeyMessage = 0x0312;
        private const uint AltControlNoRepeat = 0x4003;
        private const uint KeyU = 0x55;

        private static readonly Color Background = Color.FromArgb(24, 24, 35);
        private static readonly Color Foreground = Color.FromArgb(247, 246, 253);
        private static readonly Color Secondary = Color.FromArgb(205, 203, 224);
        private static readonly Color Accent = Color.FromArgb(201, 187, 255);

        private readonly Button captureButton;
        private readonly Label shortcut;
        private readonly Label status;
        private readonly PictureBox preview;
        private readonly FlowLayoutPanel previewActions;
        private readonly Panel content;
        private bool hotkeyRegistered;
        private bool captureInProgress;

        internal CompanionDock()
        {
            Text = "UniMate Companion";
            TopMost = true;
            ShowInTaskbar = true;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleDimensions = new SizeF(96f, 96f);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(344, 148);
            BackColor = Background;
            ForeColor = Foreground;
            Font = new Font("Segoe UI", 10f);

            content = new Panel { Dock = DockStyle.Fill, Padding = new Padding(12) };
            var layout = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 6
            };
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));

            var title = new Label
            {
                Text = "Screen capture",
                AutoSize = true,
                Font = new Font(Font, FontStyle.Bold),
                Margin = new Padding(0, 0, 0, 3)
            };
            shortcut = new Label
            {
                Text = "Move this dock onto your Simio display.",
                AutoSize = true,
                ForeColor = Secondary,
                Margin = new Padding(0, 0, 0, 8)
            };
            captureButton = CreateButton("Capture area", true);
            captureButton.Anchor = AnchorStyles.Left;
            captureButton.Click += async delegate { await CaptureAreaAsync(); };

            preview = new PictureBox
            {
                AccessibleName = "Screenshot preview",
                BackColor = Color.FromArgb(12, 12, 19),
                Dock = DockStyle.Fill,
                SizeMode = PictureBoxSizeMode.Zoom,
                Visible = false,
                Margin = new Padding(0, 6, 0, 6)
            };
            var copyButton = CreateButton("Copy image", false);
            copyButton.Click += delegate { CopyPreview(); };
            var clearButton = CreateButton("Clear", false);
            clearButton.Click += delegate
            {
                SetPreview(null);
                status.Text = "Preview cleared.";
                captureButton.Focus();
            };
            previewActions = new FlowLayoutPanel
            {
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                Dock = DockStyle.Fill,
                FlowDirection = FlowDirection.LeftToRight,
                WrapContents = false,
                Visible = false,
                Margin = Padding.Empty
            };
            previewActions.Controls.Add(copyButton);
            previewActions.Controls.Add(clearButton);

            status = new Label
            {
                AutoSize = true,
                ForeColor = Secondary,
                Text = "Ready · captures stay on this device",
                Margin = new Padding(0, 4, 0, 0)
            };

            layout.Controls.Add(title, 0, 0);
            layout.Controls.Add(shortcut, 0, 1);
            layout.Controls.Add(captureButton, 0, 2);
            layout.Controls.Add(preview, 0, 3);
            layout.Controls.Add(previewActions, 0, 4);
            layout.Controls.Add(status, 0, 5);
            content.Controls.Add(layout);
            Controls.Add(content);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            Rectangle workArea = Screen.PrimaryScreen.WorkingArea;
            Location = new Point(workArea.Right - Width - content.Padding.Right,
                workArea.Top + content.Padding.Top);
            if (hotkeyRegistered)
            {
                shortcut.Text = "Ctrl+Alt+U shows or hides the dock.";
            }
            captureButton.Focus();
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            hotkeyRegistered = RegisterHotKey(Handle, HotkeyId, AltControlNoRepeat, KeyU);
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            if (hotkeyRegistered)
            {
                UnregisterHotKey(Handle, HotkeyId);
                hotkeyRegistered = false;
            }
            base.OnHandleDestroyed(e);
        }

        protected override void WndProc(ref Message message)
        {
            if (message.Msg == HotkeyMessage && message.WParam.ToInt32() == HotkeyId)
            {
                if (!captureInProgress)
                {
                    ToggleVisibility();
                }
                return;
            }
            base.WndProc(ref message);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && preview != null && preview.Image != null)
            {
                Image previousImage = preview.Image;
                preview.Image = null;
                previousImage.Dispose();
            }
            base.Dispose(disposing);
        }

        private static Button CreateButton(string text, bool primary)
        {
            var button = new Button
            {
                Text = text,
                AutoSize = true,
                AutoSizeMode = AutoSizeMode.GrowAndShrink,
                FlatStyle = FlatStyle.Flat,
                BackColor = primary ? Accent : Background,
                ForeColor = primary ? Background : Foreground,
                Padding = new Padding(8, 3, 8, 3),
                Margin = new Padding(0, 0, 6, 0),
                UseVisualStyleBackColor = false
            };
            button.FlatAppearance.BorderColor = primary ? Accent : Secondary;
            return button;
        }

        private void ToggleVisibility()
        {
            if (Visible && WindowState != FormWindowState.Minimized)
            {
                Hide();
                return;
            }
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        private async Task CaptureAreaAsync()
        {
            if (captureInProgress)
            {
                return;
            }

            captureInProgress = true;
            captureButton.Enabled = false;
            Screen display = Screen.FromHandle(Handle);
            Rectangle displayBounds = display.Bounds;
            string displayName = display.DeviceName;

            try
            {
                Hide();
                Rectangle area;
                using (var picker = new RegionPicker(displayBounds))
                {
                    if (picker.ShowDialog() != DialogResult.OK)
                    {
                        status.Text = "Capture canceled.";
                        return;
                    }
                    area = picker.SelectedArea;
                }

                // Let the picker disappear before reading the selected screen pixels.
                DwmFlush();
                await Task.Delay(120);
                if (IsDisposed)
                {
                    return;
                }

                bool displayUnchanged = Screen.AllScreens.Any(
                    screen => screen.DeviceName == displayName && screen.Bounds == displayBounds);
                if (!displayUnchanged)
                {
                    status.Text = "Display changed. Select the area again.";
                    return;
                }

                SetPreview(CaptureRegion(area));
                status.Text = string.Format("{0} × {1} · local preview", area.Width, area.Height);
            }
            catch (ExternalException)
            {
                status.Text = "Windows couldn't read that area. Try again.";
            }
            finally
            {
                captureInProgress = false;
                if (!IsDisposed)
                {
                    captureButton.Enabled = true;
                    Show();
                    Activate();
                    captureButton.Focus();
                }
            }
        }

        private static Bitmap CaptureRegion(Rectangle area)
        {
            var bitmap = new Bitmap(area.Width, area.Height, PixelFormat.Format24bppRgb);
            try
            {
                using (Graphics graphics = Graphics.FromImage(bitmap))
                {
                    graphics.CopyFromScreen(area.Location, Point.Empty, area.Size, CopyPixelOperation.SourceCopy);
                }
                return bitmap;
            }
            catch
            {
                bitmap.Dispose();
                throw;
            }
        }

        private void SetPreview(Image image)
        {
            Image previousImage = preview.Image;
            preview.Image = image;
            if (previousImage != null)
            {
                previousImage.Dispose();
            }

            preview.Visible = image != null;
            previewActions.Visible = image != null;
            ClientSize = new Size(ClientSize.Width, (image == null ? 148 : 358) * content.Padding.Top / 12);
            Rectangle workArea = Screen.FromHandle(Handle).WorkingArea;
            Top = Math.Max(workArea.Top, Math.Min(Top, workArea.Bottom - Height));
        }

        private void CopyPreview()
        {
            if (preview.Image == null)
            {
                return;
            }
            try
            {
                var data = new DataObject();
                data.SetImage(preview.Image);
                Clipboard.SetDataObject(data, true, 3, 100);
                status.Text = "Image copied to your clipboard.";
            }
            catch (ExternalException)
            {
                status.Text = "Clipboard is busy. Try Copy image again.";
            }
        }

        [DllImport("user32.dll")]
        private static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);

        [DllImport("user32.dll")]
        private static extern bool UnregisterHotKey(IntPtr window, int id);

        [DllImport("dwmapi.dll")]
        private static extern int DwmFlush();
    }

    internal sealed class RegionPicker : Form
    {
        private readonly Rectangle displayBounds;
        private Point dragStart;
        private Rectangle selection;
        private bool dragging;

        internal Rectangle SelectedArea { get; private set; }

        internal RegionPicker(Rectangle displayBounds)
        {
            this.displayBounds = displayBounds;
            Text = "UniMate screen selection";
            StartPosition = FormStartPosition.Manual;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            Cursor = Cursors.Cross;
            BackColor = Color.Black;
            Opacity = 0.36;
            DoubleBuffered = true;
            Bounds = displayBounds;
        }

        protected override bool ProcessCmdKey(ref Message message, Keys key)
        {
            if (key == Keys.Escape)
            {
                DialogResult = DialogResult.Cancel;
                return true;
            }
            return base.ProcessCmdKey(ref message, key);
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button == MouseButtons.Left)
            {
                dragStart = e.Location;
                dragging = true;
                Capture = true;
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (dragging)
            {
                selection = GetSelection(e.Location);
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (!dragging || e.Button != MouseButtons.Left)
            {
                return;
            }

            dragging = false;
            Capture = false;
            selection = GetSelection(e.Location);
            if (selection.Width < 8 || selection.Height < 8)
            {
                selection = Rectangle.Empty;
                Invalidate();
                return;
            }

            selection.Offset(displayBounds.Location);
            SelectedArea = selection;
            DialogResult = DialogResult.OK;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if (!selection.IsEmpty)
            {
                using (var border = new Pen(Color.White, 3f))
                {
                    e.Graphics.DrawRectangle(border, selection);
                }
            }
            else
            {
                TextRenderer.DrawText(e.Graphics, "Drag around the area to capture · Esc to cancel", Font,
                    new Rectangle(0, 0, ClientSize.Width, 52), Color.White,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            }
        }

        private Rectangle GetSelection(Point pointer)
        {
            Rectangle area = Rectangle.FromLTRB(
                Math.Min(dragStart.X, pointer.X), Math.Min(dragStart.Y, pointer.Y),
                Math.Max(dragStart.X, pointer.X), Math.Max(dragStart.Y, pointer.Y));
            return Rectangle.Intersect(ClientRectangle, area);
        }
    }
}
