const express = require("express");
const router = express.Router();

// Switch language & currency, simpan di session
router.get("/locale", (req, res) => {
  const supported = ["en", "id"];
  const { lang = "id", currency } = req.query;

  req.session.lang = supported.includes(lang) ? lang : "id";
  req.session.currency = currency || (req.session.lang === "en" ? "USD" : "IDR");

  const back = req.get("Referer") || "/transactions/dashboard";
  return res.redirect(back);
});

module.exports = router;

// routes/settingsRoutes.js
router.get("/fx/refresh", async (req, res) => {
  try { await loadFxRates(); } catch (_) {}
  res.redirect(req.get("Referer") || "/transactions/dashboard");
});
