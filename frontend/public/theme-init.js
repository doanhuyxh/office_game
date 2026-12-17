// Áp theme trước khi React tải để không nháy màu (khớp src/context/theme-provider.tsx). Nạp đồng bộ trong <head> của index.html.
// - Chế độ: 'officehub:theme' → class "dark".
// - Bảng màu: 'officehub:theme-vars' = biến CSS đã sinh sẵn { light, dark, meta } (utils/theme-palette.ts) → gắn inline lên <html>.
try {
  var t = localStorage.getItem('officehub:theme') || 'system';
  var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  if (dark) root.classList.add('dark');
  var p = JSON.parse(localStorage.getItem('officehub:theme-vars') || 'null');
  var vars = p && p[dark ? 'dark' : 'light'];
  if (vars && typeof vars === 'object') {
    for (var k in vars) {
      var v = vars[k];
      // Chỉ biến CSS do app sinh (oklch / rgb / rem) — bỏ qua giá trị lạ.
      if (/^--[a-z0-9-]+$/.test(k) && typeof v === 'string' && /^[a-z0-9 .%/()-]{1,60}$/.test(v) && v.indexOf('url') < 0)
        root.style.setProperty(k, v);
    }
    var meta = p.meta && p.meta[dark ? 'dark' : 'light'];
    var tag = document.querySelector('meta[name="theme-color"]');
    if (tag && /^#[0-9a-f]{6}$/i.test(meta)) tag.setAttribute('content', meta);
  }
} catch (e) {}
