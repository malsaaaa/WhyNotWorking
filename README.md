<p align="center">
  <img src="https://raw.githubusercontent.com/malsaaaa/WhyNotWorking/main/assets/logo.svg" alt="WhyNotWorking logo: a terminal prompt followed by a question mark" width="120">
</p>

# WhyNotWorking (`wnw`)

You cloned a repo and it won't run. Run `wnw` inside it. It works out what the project needs, checks what is missing on your machine, and prints the exact steps to get it running.

```
npm install -g why-not-working
cd some-cloned-repo
wnw
```

```
3 things to fix before this project can run.

What I found
  FIX   Node.js 22.14.0 is installed, but the project needs Node.js version 20 (20.11 or newer) and 18 to 20
  FIX   pnpm is not installed (the project needs pnpm version 9 (9.1 or newer))
  FIX   This project needs a .env file (settings and secrets) and you do not have one yet

What to do, in this order
  1. Switch to a Node.js version the project accepts (you have 22.14.0)
       nvm install 20.11.0
       nvm use 20.11.0
  2. Install pnpm 9.1.0
       npm install -g pnpm@9.1.0
  3. Create your .env file and fill it in
       copy .env.example .env
       notepad .env

Then set up and run the project
  pnpm install    # install the project's packages
  pnpm run build  # build the project (make a production version)
  pnpm run dev    # start the app for development (use this one to begin)
```

Three views: the plain-language one above (default), `wnw --short` (one line per problem, with the fix), and `wnw --details` (technical: version ranges and which file asked for what). Output is colored in a terminal; `--no-color` or `NO_COLOR=1` turns it off.

## What it checks

- **Project type** from `package.json` (+ engines, lockfile, packageManager), `.nvmrc`, `.python-version`, `requirements.txt`, `pyproject.toml`, `Pipfile`, `go.mod`, `Cargo.toml`, `composer.json` (or just `.php` files, plus a `.sql` dump for the database), `pom.xml`, `build.gradle(.kts)`, `Dockerfile`, `docker-compose.yml`, `Makefile`, `.env.example`, README. Sub-folders (monorepos, `backend/` + `frontend/`) are scanned two levels deep. `docs/`, `examples/`, `tests/` and similar folders are ignored unless nothing else is found.
- **Your machine**, using only read-only version commands (`node -v`, `python --version`, `java -version`, `docker --version`, `git --version`, ...), compared with real semver ranges.
- **Dependencies already installed?** `node_modules` and project virtualenvs (`.venv`, `venv`) are looked at, so the report can say "skip `npm install`" or "stale: the lockfile is newer than `node_modules`". Python projects get a venv: `wnw` prints the create step, installs through the venv's own `python` (so nothing lands in your global Python), and shows the activate command. `--run` never offers an install that is already done, and cannot activate a venv for you (activation only exists inside your own terminal).
- **Environment keys**: `.env.example` vs `.env` / `.env.local`. Only key names are read. Values are never kept or sent anywhere.

Exit code is `1` when something needs fixing, `0` otherwise. `wnw --json` prints the raw data.

## It does not change anything by itself

`wnw` only prints commands. `wnw --run` goes through the fix, env-copy, install and build commands one at a time and runs each **only if you answer `y`**. Dev servers and tests are never started for you. If a command fails, it stops.

## Optional AI help

Rules come first. AI is a fallback and only used when `ANTHROPIC_API_KEY` is set.

- **No setup steps found?** `wnw` sends the README's setup section to a model and validates the JSON reply. The resulting steps are labelled as AI-suggested. `--no-ai` turns this off.
- **`wnw why`** explains an error in plain language using what `wnw` knows about the project:

```
npm run dev 2>&1 | wnw why
wnw why "Cannot find module 'express'"
```

Before anything leaves your machine, your username, hostname, home path, tokens, passwords, emails and URL credentials are redacted. Replies are cached in `~/.wnw/cache`. Default model: `claude-haiku-5-5` (override with `WNW_MODEL`). Pattern-based redaction can miss a secret in an unusual format, so skip the AI features if you are unsure.

## Platforms

Written Windows-first (winget, nvm-windows); macOS (brew) and Debian/Ubuntu (apt) fix commands are included but less tested. Package IDs in the fix tables should be checked before relying on them.

## Develop

```
npm install
npm run build
npm test
npm run eval     # accuracy on the fixture repos
```

MIT licensed.
