const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const router = express.Router();

router.get("/", (req, res) => {
  if (req.session.userId) {
    return res.redirect("/transactions/dashboard");
  }
  return res.redirect("/login");
});


// Halaman register
router.get("/register", (req, res) => {
  res.render("register", { title: "Register" });
});

// Proses register
router.post("/register", async (req, res) => {
  const { username, password } = req.body;
  const hashed = await bcrypt.hash(password, 10);
  await User.create({ username, password: hashed });
  res.redirect("/login");
});

// Halaman login
router.get("/login", (req, res) => {
  res.render("login", { title: "Login" });
});

// Proses login
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username });
  if (user && await bcrypt.compare(password, user.password)) {
    req.session.userId = user._id;
    return res.redirect("/transactions/dashboard");
  }
  return res.status(401).render("login", {
    title: "Login",
    error: "Username atau password salah.",
    prev: { username }
  });
});


// Logout
router.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/login");
  });
});

module.exports = router;
