// Generates assets/app.ico for Super Speed Note.
// A tile going from sky to blue to violet, a white note rushing by with two after-images, and an "S" cut out of the
// note: the tile shows through it. Drawn at every size on its own, the Store logos too.
// Build: csc /reference:System.Drawing.dll tools\IconGen.cs   Run: IconGen.exe out.ico [pngDir]
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

static class IconGen
{
    static readonly Color NavyDeep = Color.FromArgb(0x07, 0x14, 0x36);      // the wide Store tile behind the icon
    static readonly Color Navy = Color.FromArgb(0x10, 0x2A, 0x6B);
    static readonly Color Sky = Color.FromArgb(0x5C, 0xC0, 0xFF);           // the icon's own tile, top right ...
    static readonly Color Blue = Color.FromArgb(0x46, 0x68, 0xF5);
    static readonly Color Violet = Color.FromArgb(0x5B, 0x2B, 0xE0);        // ... to bottom left

    static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--store") return StoreAssets(args[1]);
        if (args.Length == 2 && args[0] == "--boxart")      // 1:1 logo for the Store listing page (1080 x 1080):
        {                                                   // the app's icon (as in Explorer / the taskbar), big
            using (Bitmap icon = Render(1080)) icon.Save(args[1], ImageFormat.Png);
            Console.WriteLine("box art -> " + args[1]);
            return 0;
        }
        if (args.Length < 1) { Console.WriteLine("usage: IconGen out.ico [pngDir] | IconGen --store outDir"); return 1; }
        string outIco = args[0];
        string pngDir = args.Length > 1 ? args[1] : null;
        int[] sizes = { 16, 20, 24, 32, 40, 48, 64, 96, 128, 256 };
        var images = new List<byte[]>();
        foreach (int s in sizes)
        {
            using (Bitmap bmp = Render(s))
            {
                images.Add(s >= 256 ? Png(bmp) : Dib(bmp));
                if (pngDir != null && (s == 16 || s == 32 || s == 48 || s == 256))
                    bmp.Save(Path.Combine(pngDir, "icon_" + s + ".png"), ImageFormat.Png);
            }
        }
        if (pngDir != null)
        {
            using (Bitmap big = Render(512)) big.Save(Path.Combine(pngDir, "logo_512.png"), ImageFormat.Png);
            // magnified contact sheet of the small sizes, for eyeballing legibility
            int[] prev = { 16, 24, 32, 48, 64 };
            using (var sheet = new Bitmap(prev.Length * 260, 260))
            using (Graphics g = Graphics.FromImage(sheet))
            {
                g.Clear(Color.FromArgb(0xF3, 0xF3, 0xF3));
                g.InterpolationMode = InterpolationMode.NearestNeighbor;
                g.PixelOffsetMode = PixelOffsetMode.Half;
                for (int i = 0; i < prev.Length; i++)
                    using (Bitmap b = Render(prev[i])) g.DrawImage(b, new Rectangle(i * 260 + 2, 2, 256, 256));
                sheet.Save(Path.Combine(pngDir, "preview_small.png"), ImageFormat.Png);
            }
        }

        using (var fs = File.Create(outIco))
        using (var w = new BinaryWriter(fs))
        {
            w.Write((short)0); w.Write((short)1); w.Write((short)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++)
            {
                int s = sizes[i];
                w.Write((byte)(s >= 256 ? 0 : s)); w.Write((byte)(s >= 256 ? 0 : s));
                w.Write((byte)0); w.Write((byte)0);
                w.Write((short)1); w.Write((short)32);
                w.Write(images[i].Length); w.Write(offset);
                offset += images[i].Length;
            }
            foreach (byte[] img in images) w.Write(img);
        }
        Console.WriteLine("icon -> " + outIco);
        return 0;
    }

    // Logos a Microsoft Store (MSIX) package needs, at the scales Windows picks from (via resources.pri)
    static int StoreAssets(string dir)
    {
        Directory.CreateDirectory(dir);
        Action<string, int> square = (name, s) => { using (Bitmap b = Render(s)) b.Save(Path.Combine(dir, name), ImageFormat.Png); };
        foreach (int sc in new[] { 100, 125, 150, 200, 400 })
        {
            square("Square44x44Logo.scale-" + sc + ".png", 44 * sc / 100);
            square("Square150x150Logo.scale-" + sc + ".png", 150 * sc / 100);
            square("StoreLogo.scale-" + sc + ".png", 50 * sc / 100);
            using (Bitmap w = Wide(310 * sc / 100, 150 * sc / 100)) w.Save(Path.Combine(dir, "Wide310x150Logo.scale-" + sc + ".png"), ImageFormat.Png);
        }
        // taskbar / Start list sizes (unplated = drawn on its own tile, no accent colour behind)
        foreach (int t in new[] { 16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256 })
        {
            square("Square44x44Logo.targetsize-" + t + ".png", t);
            square("Square44x44Logo.targetsize-" + t + "_altform-unplated.png", t);
            square("Square44x44Logo.targetsize-" + t + "_altform-lightunplated.png", t);
        }
        Console.WriteLine("store assets -> " + dir);
        return 0;
    }

    // wide tile: the icon in the middle of the navy gradient (Windows writes the app's name on the tile itself)
    static Bitmap Wide(int w, int h)
    {
        var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(bmp))
        {
            using (var br = new LinearGradientBrush(new Rectangle(0, 0, w, h), NavyDeep, Navy, 90f)) g.FillRectangle(br, 0, 0, w, h);
            int s = (int)(h * 0.62f);
            using (Bitmap icon = Render(s)) g.DrawImage(icon, (w - s) / 2, (h - s) / 2, s, s);
        }
        return bmp;
    }

    // Measures are in hundredths of the icon. Each shape is drawn as a mask (how much of every pixel it covers) and the
    // pixels are put together from those: a hole with smooth edges, and no clip to leave them ragged.
    static Bitmap Render(int s)
    {
        bool small = s < 28, tiny = s < 22;                        // tiny: the tray's
        float u = s / 100f;
        // small icons: straight edges on whole pixels, else they blur
        Func<float, float> at = v => s <= 48 ? (float)Math.Round(v * u) : v * u;
        float m = at(3f);
        var tile = new RectangleF(m, m, s - 2 * m, s - 2 * m);
        float top = at(tiny ? 20f : 24f), bottom = s - top, radius = 9f * u;
        float l1 = at(tiny ? 8f : 16f), l2 = at(tiny ? 19f : 27f), l3 = at(tiny ? 31f : 40f), w = at(tiny ? 87f : 81f) - l3;
        // the S; tiny: its three strokes two pixels thick, whole pixels apart
        float size = (small ? 0.55f : 0.49f) * u, thick = small ? 14.5f : 13f, end = 18f;
        if (tiny) { size = at(19f) / 22f; thick = 2f / size; end = 13f; }
        var note = new RectangleF(l3, top, w, bottom - top);

        float[] tileM = Mask(s, g => { using (var p = RoundRect(tile, 23f * u)) g.FillPath(Brushes.White, p); });
        float[] far = Mask(s, g => { using (var p = RoundRect(new RectangleF(l1, top, w, bottom - top), radius)) g.FillPath(Brushes.White, p); });
        float[] near = Mask(s, g => { using (var p = RoundRect(new RectangleF(l2, top, w, bottom - top), radius)) g.FillPath(Brushes.White, p); });
        float[] noteM = Mask(s, g => { using (var p = RoundRect(note, radius)) g.FillPath(Brushes.White, p); });
        float[] hole = Mask(s, g => DrawS(g, note.Left + note.Width / 2f, note.Top + note.Height / 2f, size, thick, end));

        var bmp = new Bitmap(s, s, PixelFormat.Format32bppArgb);
        BitmapData bd = bmp.LockBits(new Rectangle(0, 0, s, s), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        var row = new byte[s * 4];
        for (int y = 0; y < s; y++)
        {
            for (int x = 0; x < s; x++)
            {
                int i = y * s + x;
                float gx = (x + 0.5f - tile.Left) / tile.Width, gy = (y + 0.5f - tile.Top) / tile.Height;
                float t = Math.Max(0f, Math.Min(1f, (1f - gx + gy) / 2f));
                Color a = t < 0.48f ? Sky : Blue, b = t < 0.48f ? Blue : Violet;
                float k = t < 0.48f ? t / 0.48f : (t - 0.48f) / 0.52f;
                // the after-images stop at the note, so nothing but the tile is seen through the S
                float trail = 1f - (1f - 0.24f * far[i]) * (1f - 0.42f * near[i]);
                float white = trail * (1f - noteM[i]) + noteM[i] * (1f - hole[i]);
                row[x * 4] = Mix(a.B, b.B, k, white);
                row[x * 4 + 1] = Mix(a.G, b.G, k, white);
                row[x * 4 + 2] = Mix(a.R, b.R, k, white);
                row[x * 4 + 3] = (byte)Math.Round(255f * tileM[i]);
            }
            Marshal.Copy(row, 0, new IntPtr(bd.Scan0.ToInt64() + (long)y * bd.Stride), row.Length);
        }
        bmp.UnlockBits(bd);
        return bmp;
    }

    static byte Mix(byte a, byte b, float k, float white)
    {
        float c = a + (b - a) * k;
        return (byte)Math.Round(Math.Max(0f, Math.Min(255f, c + (255f - c) * white)));
    }

    // how much of each pixel (0..1) what is drawn in white covers: drawn four times as big and averaged
    static float[] Mask(int s, Action<Graphics> draw)
    {
        const int Q = 4;
        int n = s * Q;
        var cover = new float[s * s];
        using (var big = new Bitmap(n, n, PixelFormat.Format32bppRgb))
        {
            using (Graphics g = Graphics.FromImage(big))
            {
                g.Clear(Color.Black);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.ScaleTransform(Q, Q);
                draw(g);
            }
            BitmapData bd = big.LockBits(new Rectangle(0, 0, n, n), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
            var row = new byte[n * 4];
            for (int y = 0; y < n; y++)
            {
                Marshal.Copy(new IntPtr(bd.Scan0.ToInt64() + (long)y * bd.Stride), row, 0, row.Length);
                for (int x = 0; x < n; x++) cover[(y / Q) * s + x / Q] += row[x * 4] / (255f * Q * Q);
            }
            big.UnlockBits(bd);
        }
        return cover;
    }

    // The "S": three level strokes joined by two half circles, round ends, leaning forward. cx, cy: its middle.
    static void DrawS(Graphics g, float cx, float cy, float scale, float width, float end)
    {
        const float Bend = 7f, R = 11f;                          // end: how far the top and the bottom stroke reach
        using (var p = new GraphicsPath())
        using (var pen = new Pen(Color.White, width) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
        {
            p.AddLine(end, -2 * R, -Bend, -2 * R);
            p.AddArc(-Bend - R, -2 * R, 2 * R, 2 * R, 270, -180);  // the upper bowl, open to the right
            p.AddLine(-Bend, 0, Bend, 0);
            p.AddArc(Bend - R, 0, 2 * R, 2 * R, 270, 180);         // the lower one, open to the left
            p.AddLine(Bend, 2 * R, -end, 2 * R);
            GraphicsState was = g.Save();
            g.TranslateTransform(cx, cy);
            using (var lean = new Matrix(1, 0, (float)-Math.Tan(12 * Math.PI / 180), 1, 0, 0)) g.MultiplyTransform(lean);
            g.ScaleTransform(scale, scale);
            g.DrawPath(pen, p);
            g.Restore(was);
        }
    }

    static GraphicsPath RoundRect(RectangleF r, float rad)
    {
        float d = Math.Min(rad * 2, Math.Min(r.Width, r.Height));
        var p = new GraphicsPath();
        p.AddArc(r.Left, r.Top, d, d, 180, 90);
        p.AddArc(r.Right - d, r.Top, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        p.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    static byte[] Png(Bitmap bmp)
    {
        using (var ms = new MemoryStream()) { bmp.Save(ms, ImageFormat.Png); return ms.ToArray(); }
    }

    // Classic 32-bit DIB icon entry (BGRA bottom-up + empty AND mask) - most compatible format for small sizes.
    static byte[] Dib(Bitmap bmp)
    {
        int s = bmp.Width;
        int maskStride = ((s + 31) / 32) * 4;
        using (var ms = new MemoryStream())
        using (var w = new BinaryWriter(ms))
        {
            w.Write(40); w.Write(s); w.Write(s * 2); w.Write((short)1); w.Write((short)32);
            w.Write(0); w.Write(s * s * 4 + maskStride * s); w.Write(0); w.Write(0); w.Write(0); w.Write(0);
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, s, s), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            var row = new byte[s * 4];
            for (int y = s - 1; y >= 0; y--)
            {
                Marshal.Copy(new IntPtr(bd.Scan0.ToInt64() + (long)y * bd.Stride), row, 0, row.Length);
                w.Write(row);
            }
            bmp.UnlockBits(bd);
            w.Write(new byte[maskStride * s]);
            return ms.ToArray();
        }
    }
}
