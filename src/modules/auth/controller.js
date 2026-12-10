const { register, login, logout, me } = require('./service');

async function handleRegister(req, res) {
  const user = await register(req.body);
  res.status(201).json(user);
}

async function handleLogin(req, res) {
  const user = await login(req.body, res);
  res.json(user);
}

async function handleLogout(req, res) {
  logout(res);
  res.json({ ok: true });
}

async function handleMe(req, res) {
  const user = await me(req.user.id);
  res.json(user);
}

module.exports = {
  handleRegister,
  handleLogin,
  handleLogout,
  handleMe,
};
