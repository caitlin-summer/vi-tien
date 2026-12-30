/* Đồng bộ Ví Tiền qua Supabase. Mỗi tài khoản chỉ đọc/ghi được dòng của chính mình (RLS trong supabase.sql).
   Không đăng nhập hoặc mất mạng thì ví vẫn chạy và lưu trên máy như cũ. */
(function () {
  const $ = id => document.getElementById(id);
  const btn = $("sync-btn"), ov = $("ov-sync"), msg = $("sync-msg");
  const sb = window.supabase && window.supabase.createClient(
    "https://yxzhjqbiqkbnxuyqvvwq.supabase.co", "sb_publishable_p8MBQAKJrkFjFMGViA6MmQ_tv30cYQM",
    { auth: { storageKey: "vi-tien-auth" } });   // phiên đăng nhập riêng, không dính với TeachLab
  const OWNER = "thuylinhpham5696@gmail.com";   // ví chỉ có một chủ, màn hình chỉ hỏi mật khẩu
  let user = null, busy = false, again = false, timer, lastErr = "";

  const readDel = () => JSON.parse(localStorage.getItem(CK + "_del") || "[]");
  const local = () => ({ txns: S.txns, del: readDel(), init: initBal });
  /* so sánh không phụ thuộc thứ tự khoá (jsonb đổi thứ tự) */
  const stable = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort()) : x);

  function merge(a, b) {                       // a = máy này, b = trên mây
    const del = [...new Set([...(a.del || []), ...(b.del || [])])].sort();
    const map = new Map((b.txns || []).map(t => [t.id, t]));
    (a.txns || []).forEach(t => { const o = map.get(t.id); if (!o || (t.u || 0) > (o.u || 0)) map.set(t.id, t); });
    const txns = [...map.values()].filter(t => !del.includes(t.id)).sort((x, y) => y.id - x.id);
    const ai = a.init, bi = b.init;
    const zero = i => !i || (!i.cash && !i.bank);
    const init = !bi ? ai : (ai.u || 0) > (bi.u || 0) ? ai : (bi.u || 0) > (ai.u || 0) ? bi : zero(bi) ? ai : bi;
    return { txns, del, init };
  }

  function apply(d) {
    S.txns = d.txns; initBal = d.init;
    localStorage.setItem(CK, JSON.stringify(d.txns));
    localStorage.setItem(CK + "_del", JSON.stringify(d.del));
    localStorage.setItem(CK + "_init", JSON.stringify(d.init));
    refresh();
    if (document.body.classList.contains("desktop")) renderDesktopBal();
  }

  function paint(state) {
    btn.dataset.state = state;
    btn.title = !user ? "Nhập mật khẩu để đồng bộ" : state === "ok" ? "Đã đồng bộ" : state === "err" ? "Chưa đồng bộ được" : "Đang đồng bộ";
    $("sync-out").hidden = !!user; $("sync-in").hidden = !user;
    if (user) $("sync-who").textContent = btn.title + (state === "err" && lastErr ? ": " + lastErr : "");
  }

  async function sync() {
    if (!user) return;
    if (busy) { again = true; return; }
    busy = true; again = false; paint("busy");
    try {
      const uid = user.id;
      const me = await sb.from("profiles").select("role").eq("id", uid).single();
      if (me.error) throw me.error;
      if (me.data.role !== "owner") {                 // ví này chỉ dành cho chủ
        msg.textContent = "Tài khoản này không dùng được ví (role: " + me.data.role + ").";
        await sb.auth.signOut({ scope: "local" });
        return;
      }
      const { data: row, error } = await sb.from("wallet_data").select("data,version").eq("user_id", uid).maybeSingle();
      if (error) throw error;
      if (!user || user.id !== uid) return;
      const merged = merge(local(), row ? row.data : {});
      apply(merged);
      if (!row) {
        const r = await sb.from("wallet_data").insert({ user_id: uid, data: merged });
        if (r.error) throw r.error;
      } else if (stable(merged) !== stable(row.data)) {
        const r = await sb.from("wallet_data")
          .update({ data: merged, version: row.version + 1, updated_at: new Date().toISOString() })
          .eq("user_id", uid).eq("version", row.version).select("version");
        if (r.error) throw r.error;
        if (!r.data.length) again = true;       // máy khác vừa ghi trước: tải lại rồi gộp
      }
      paint("ok");
    } catch (e) { lastErr = (e && (e.message || e.details || e.code)) || String(e); console.error("sync", e); paint("err"); }
    finally { busy = false; if (again) setTimeout(sync, 300); }
  }

  window.cloudChanged = () => { clearTimeout(timer); timer = setTimeout(sync, 600); };
  btn.addEventListener("click", () => { ov.classList.add("open"); if (user) sync(); });
  if (!sb) { msg.textContent = "Không tải được phần đồng bộ, hãy kiểm tra mạng."; return; }

  function setUser(u) {
    const changed = (u && u.id) !== (user && user.id);
    user = u;
    paint(u ? "busy" : "off");
    if (u && changed) sync();
  }
  sb.auth.onAuthStateChange((ev, session) => setTimeout(() => setUser(session ? session.user : null), 0));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
  window.addEventListener("online", sync);

  $("sync-form").addEventListener("submit", async e => {
    e.preventDefault();
    msg.textContent = "Đang đăng nhập…";
    const { error } = await sb.auth.signInWithPassword({ email: OWNER, password: $("sync-pass").value });
    const m = error && error.message || "";
    msg.textContent = !error ? "" :
      /invalid login/i.test(m) ? "Sai mật khẩu, hoặc tài khoản này chưa có mật khẩu (tạo bằng Gmail thì phải đặt mật khẩu trong Supabase)." :
      /not confirmed/i.test(m) ? "Email chủ chưa được xác nhận trong Supabase." :
      /fetch|network/i.test(m) ? "Lỗi mạng, hãy thử lại." : "Không mở được ví: " + m;
    if (!error) $("sync-pass").value = "";
  });
  $("sync-logout").addEventListener("click", () => sb.auth.signOut({ scope: "local" }));
})();
