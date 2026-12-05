# Asks for the Neon connection string (hidden) and writes it into .env.local.
import getpass, pathlib, re

p = pathlib.Path(__file__).resolve().parent.parent / ".env.local"
u = getpass.getpass("Paste your Neon postgresql:// URL (hidden), then press Enter: ").strip().strip("'\"")
if u.startswith("psql "):
    u = u[5:].strip().strip("'\"")
if not u.startswith(("postgres://", "postgresql://")):
    raise SystemExit("That doesn't start with postgresql:// — nothing saved. Copy the connection string from Neon > Connect.")
s = p.read_text()
s = re.sub(r"(?m)^DATABASE_URL=.*$", lambda m: "DATABASE_URL=" + u, s) if re.search(r"(?m)^DATABASE_URL=", s) else s + "\nDATABASE_URL=" + u + "\n"
p.write_text(s)
print("saved to", p)
