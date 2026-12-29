const ADMIN_EMAILS = new Set([
  "coffeecup.developers@gmail.com",
  "info@kmaindia.org",
]);

const authorizeAdmin = (req, res, next) => {
  const email = req.user?.email?.trim().toLowerCase();
  if (!req.user?.email_verified || !ADMIN_EMAILS.has(email)) {
    return res.status(403).json({ error: "Administrator access is required" });
  }
  next();
};

module.exports = { authorizeAdmin };
