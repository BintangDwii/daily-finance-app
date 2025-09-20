// routes/transactionRoutes.js
const express = require("express");
const Transaction = require("../models/Transaction");
const router = express.Router();

/* -------- Auth guard sederhana -------- */
function requireLogin(req, res, next) {
  if (!req.session.userId) return res.redirect("/login");
  next();
}

/* -------- GET /transactions/dashboard --------
   - Ambil transaksi user
   - Hitung total dalam BASE (IDR), lalu konversi ke currency tampilan
   - Tambahkan amountDisplay per transaksi untuk list
------------------------------------------------ */
router.get("/dashboard", requireLogin, async (req, res) => {
  const { type, err } = req.query;

  const query = { userId: req.session.userId };
  if (type === "income" || type === "expense") query.type = type;

  const docs = await Transaction.find(query).sort({ date: -1 });

  // Helper aman (fallback jika middleware belum aktif)
  const tSafe = typeof res.locals.t === "function" ? res.locals.t : (k) => k;
  const fromBase =
    typeof res.locals.fromBase === "function"
      ? res.locals.fromBase
      : (n) => Number(n || 0); // fallback: anggap sudah base==display

  // Semua angka di DB = IDR (base)
  const incomeBase = docs
    .filter((d) => d.type === "income")
    .reduce((s, d) => s + (d.amount || 0), 0);

  const expenseBase = docs
    .filter((d) => d.type === "expense")
    .reduce((s, d) => s + (d.amount || 0), 0);

  const balanceBase = incomeBase - expenseBase;

  // Konversi untuk DISPLAY (USD/IDR tergantung pilihan user)
  const incomeDisp = fromBase(incomeBase);
  const expenseDisp = fromBase(expenseBase);
  const balanceDisp = fromBase(balanceBase);

  // Map transaksi: tambah amountDisplay untuk dipakai di EJS
  const transactions = docs.map((d) => {
    const obj = d.toObject();
    obj.amountDisplay = fromBase(obj.amount);
    return obj;
  });

  // (opsional) pesan error minimal $1
  let errMessage = null;
  if (err === "min1") {
    errMessage =
      res.locals.lang === "en"
        ? "Amount must be at least $1."
        : "Jumlah minimal $1.";
  }

  res.render("dashboard", {
    title: tSafe("Dashboard"),
    transactions,
    income: incomeDisp,   // angka DISPLAY
    expense: expenseDisp, // angka DISPLAY
    balance: balanceDisp, // angka DISPLAY
    currentFilter: type || "all",
    // helper ke EJS
    t: tSafe,
    formatMoney:
      res.locals.formatMoney ||
      ((n) =>
        new Intl.NumberFormat("id-ID", {
          style: "currency",
          currency: "IDR",
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        }).format(Number(n || 0))),
    lang: res.locals.lang || "id",
    errMessage,
    currency: res.locals.currency || "IDR",
    fx: res.locals.fx || { USD_IDR: 16000, updatedAt: 0 },
  });
});

/* -------- POST /transactions/add --------
   - Terima input dalam currency tampilan (USD/IDR)
   - Konversi ke BASE (IDR) lalu simpan
------------------------------------------------ */
router.post("/add", requireLogin, async (req, res) => {
  const { type, amount, description } = req.body;
  if (!["income", "expense"].includes(type)) {
    return res.redirect("/transactions/dashboard");
  }

  const raw = Number(amount || 0);
  if (!isFinite(raw) || raw <= 0) {
    return res.redirect("/transactions/dashboard");
  }

  const cur = req.session.currency || "IDR";

  // (opsional) minimal $1 saat USD
  if (cur === "USD" && raw < 1) {
    const backType =
      type === "income" || type === "expense" ? `&type=${type}` : "";
    return res.redirect(`/transactions/dashboard?err=min1${backType}`);
  }

  // Helper konversi aman
  const toBase =
    typeof res.locals.toBase === "function"
      ? res.locals.toBase
      : (n) => Number(n || 0); // fallback: anggap input sudah BASE

  // Simpan SELALU sebagai IDR (base)
  const amountBaseIdr = Math.round(toBase(raw));

  await Transaction.create({
    userId: req.session.userId,
    type,
    amount: amountBaseIdr, // nilai IDR disimpan ke DB
    description,
  });

  res.redirect("/transactions/dashboard");
});

/* -------- POST /transactions/delete/:id -------- */
router.post("/delete/:id", requireLogin, async (req, res) => {
  const { id } = req.params;
  await Transaction.deleteOne({ _id: id, userId: req.session.userId });
  res.redirect("/transactions/dashboard");
});

/* -------- POST /transactions/clear -------- */
router.post("/clear", requireLogin, async (req, res) => {
  await Transaction.deleteMany({ userId: req.session.userId });
  res.redirect("/transactions/dashboard");
});

module.exports = router;
