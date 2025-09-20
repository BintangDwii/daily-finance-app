const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const path = require("path");
const expressLayouts = require("express-ejs-layouts");
const axios = require("axios");

const app = express();

/* ========== DB ========== */
mongoose
  .connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/daily_finance")
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error(err));

/* ========== MIDDLEWARE UMUM ========== */
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "simple_secret",
    resave: false,
    saveUninitialized: false,
  })
);

/* ========== EJS + LAYOUTS ========== */
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(expressLayouts);
app.set("layout", "layout");

/* ========== i18n + FORMATTER (SEBELUM routes) ========== */
const translations = {
  id: {
    Dashboard: "Dashboard",
    Income: "Pemasukan",
    Expense: "Pengeluaran",
    Balance: "Saldo",
    All: "Semua",
    Add: "Tambah",
    Amount: "Jumlah",
    Description: "Deskripsi",
    Type: "Tipe",
    TransactionHistory: "Riwayat Transaksi",
    Delete: "Hapus",
    ClearAll: "Hapus Semua",
    Logout: "Logout",
    IncomeType: "Pemasukan",
    ExpenseType: "Pengeluaran",
    Register: "Daftar",
    Login: "Masuk",
    CreateAccountLead: "Buat akun untuk mulai mencatat pemasukan & pengeluaran.",
    Username: "Username",
    Password: "Password",
    ConfirmPassword: "Ulangi Password",
    SignUp: "Daftar",
    SignIn: "Login",
    HaveAccountQ: "Sudah punya akun?",
    NoAccountQ: "Belum punya akun?",
  },
  en: {
    Dashboard: "Dashboard",
    Income: "Income",
    Expense: "Expense",
    Balance: "Balance",
    All: "All",
    Add: "Add",
    Amount: "Amount",
    Description: "Description",
    Type: "Type",
    TransactionHistory: "Transaction History",
    Delete: "Delete",
    ClearAll: "Clear All",
    Logout: "Logout",
    IncomeType: "Income",
    ExpenseType: "Expense",
    Register: "Register",
    Login: "Sign in",
    CreateAccountLead: "Create an account to start tracking income & expenses.",
    Username: "Username",
    Password: "Password",
    ConfirmPassword: "Confirm Password",
    SignUp: "Create account",
    SignIn: "Sign in",
    HaveAccountQ: "Already have an account?",
    NoAccountQ: "Don’t have an account?",
  },
};

const SUPPORTED_CURRENCIES = ["IDR", "USD"];           // <— hanya IDR & USD
const BASE_CURRENCY = "IDR";                            // <— semua disimpan sebagai IDR di DB

app.use((req, res, next) => {
  // bahasa
  const qLang = req.query.lang;
  const lang = ["id", "en"].includes(qLang) ? qLang : (req.session.lang || "id");
  req.session.lang = lang;

  // currency (paksa ke daftar supported)
  const qCur = req.query.currency;
  if (qCur && SUPPORTED_CURRENCIES.includes(qCur)) req.session.currency = qCur;
  const cur = req.session.currency || (lang === "en" ? "USD" : "IDR");
  const currency = SUPPORTED_CURRENCIES.includes(cur) ? cur : "IDR";

  const locale = lang === "en" ? "en-US" : "id-ID";

  res.locals.lang = lang;
  res.locals.currency = currency;
  res.locals.locale = locale;
  res.locals.supportedCurrencies = SUPPORTED_CURRENCIES;
  res.locals.t = (k) => (translations[lang] && translations[lang][k]) || k;

  // formatter uang & tanggal
  res.locals.formatMoney = (num) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(Number(num || 0));

  res.locals.formatTanggal = (d) =>
    new Date(d).toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  next();
});

/* ========== FX: USD ⇄ IDR SAJA (DINAMIS) ========== */
let fx = { USD_IDR: 16000, updatedAt: 0 }; // fallback aman

async function loadFxRate() {
  try {
    const url =
      process.env.FX_URL ||
      "https://api.exchangerate.host/latest?base=USD&symbols=IDR";
    const { data } = await axios.get(url, { timeout: 5000 });
    const rate = data?.rates?.IDR;
    if (rate && isFinite(rate)) {
      fx.USD_IDR = Number(rate);
      fx.updatedAt = Date.now();
      console.log("[fx] USD→IDR =", fx.USD_IDR);
    }
  } catch (err) {
    console.warn("[fx] gagal ambil kurs, pakai fallback:", fx.USD_IDR, "-", err.message);
  }
}
loadFxRate();
setInterval(loadFxRate, 60 * 60 * 1000); // refresh tiap jam

/* ========== FX convert ========== */
function convert(amount, from, to) {
  const n = Number(amount || 0);
  if (!isFinite(n) || from === to) return n;
  if (from === "USD" && to === "IDR") return n * fx.USD_IDR;
  if (from === "IDR" && to === "USD") return n / fx.USD_IDR;
  return n;
}

app.use((req, res, next) => {
  res.locals.baseCurrency = BASE_CURRENCY;
  res.locals.fx = fx;
  res.locals.convert = convert;
  res.locals.fromBase = (n) => convert(n, BASE_CURRENCY, res.locals.currency);
  res.locals.toBase   = (n) => convert(n, res.locals.currency, BASE_CURRENCY);
  res.locals.fmt = (n) => res.locals.formatMoney(res.locals.fromBase(n));
  next();
});


app.use((req, res, next) => {
  res.locals.baseCurrency = BASE_CURRENCY;                  // "IDR"
  res.locals.fx = fx;                                       // {USD_IDR, updatedAt}
  res.locals.convert = convert;                             // convert(n, from, to)
  res.locals.fromBase = (n) => convert(n, BASE_CURRENCY, res.locals.currency);
  res.locals.toBase   = (n) => convert(n, res.locals.currency, BASE_CURRENCY);
  // cepat: konversi dari base lalu format
  res.locals.fmt = (n) => res.locals.formatMoney(res.locals.fromBase(n));
  next();
});



/* ========== TITLE & PATH HELPER ========== */
app.use((req, res, next) => {
  res.locals.title = "Daily Finance";
  res.locals.currentPath = req.path;
  res.locals.isDashboard = req.path === "/transactions/dashboard";
  next();
});

/* ========== ROUTES ========== */
app.use("/", require("./routes/authRoutes"));
app.use("/transactions", require("./routes/transactionRoutes"));
app.use("/settings", require("./routes/settingsRoutes")); // switch lang/currency

/* ========== START ========== */
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
