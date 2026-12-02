# Manual testing checklist

`wnw` is only trusted on a stack once it has been run on real repos. Pick a random GitHub repo for a language below, clone it, run `wnw` (and `wnw --no-ai` so the rules are tested on their own), and fill in the results table at the bottom.

## What to check on every repo

- [ ] It named the right tools and versions the project needs.
- [ ] The fix commands are correct for your OS.
- [ ] The verdict was true: "ready" only if the project really can start.
- [ ] After following the steps, the project actually ran.
- [ ] Anything it missed (a database, an env var, an SDK, a service that must be running).
- [ ] Nothing was installed or changed by `wnw` itself.

## Tier 1: supported now (check the answers are right)

| Language | Look for | Things to try |
|---|---|---|
| Node / TypeScript | `package.json` + `pnpm-lock.yaml` / `yarn.lock` / `bun.lockb` | `engines` mismatch, `.nvmrc`, monorepo |
| Python | `requirements.txt`, `pyproject.toml`, `Pipfile`, `uv.lock`, `poetry.lock` | pinned version, no venv, Django / Flask |
| Java | `pom.xml`, `build.gradle(.kts)` | Java 8 vs 17 vs 21, `mvnw` / `gradlew` |
| Kotlin / Android | Gradle project | Gradle + JDK named; does it miss the Android SDK? |
| Go | `go.mod` | the `go` line version |
| Rust | `Cargo.toml` | workspace, `rust-version` |
| PHP | `composer.json`, or plain `.php` + `.sql` | Laravel, plain XAMPP project |
| Docker only | `docker-compose.yml`, no language files | Docker marked as required |
| Makefile only | a C project with only a `Makefile` | the make step |

## Tier 2: not supported yet

Expected result today: "I could not tell what this project needs". The test is whether it says so honestly and whether the README / AI fallback finds the steps. Rough priority:

1. C / C++ (`CMakeLists.txt`, `meson.build`, `configure`)
2. C# / .NET (`*.csproj`, `*.sln`, `global.json`)
3. Ruby / Rails (`Gemfile`, `.ruby-version`)
4. Swift / iOS (`Package.swift`, `*.xcodeproj`)
5. Dart / Flutter (`pubspec.yaml`)
6. Elixir / Erlang (`mix.exs`, `rebar.config`)
7. Scala (`build.sbt`)
8. Deno (`deno.json`)
9. Zig (`build.zig`)
10. Haskell (`*.cabal`, `stack.yaml`)
11. Julia, R, Lua, Perl, Clojure, OCaml, Nim (`Project.toml`, `DESCRIPTION`, `*.rockspec`, `cpanfile`, `deps.edn`, `dune-project`, `*.nimble`)
12. Other setups: Terraform, Unity / Godot, Jupyter notebooks (`environment.yml` / conda)

## Repos to try (picked 2026-12-03)

Each was checked to have the manifest file in its root, to be non-fork, not archived and pushed to in 2025 or later. They are what a search by stars returned, not hand-vetted, so some are libraries rather than apps; for those the point is only whether `wnw` names the right toolchain.

| Stack | Repo | Root file |
|---|---|---|
| Node: pnpm | https://github.com/shadcnblocks/kibo | `pnpm-lock.yaml` |
| Node: yarn | https://github.com/nilbuild/pennywise | `yarn.lock` |
| Node: bun | https://github.com/midday-ai/packrun | `bun.lock` |
| Python: requirements.txt | https://github.com/masterking32/MasterHttpRelayVPN | `requirements.txt` |
| Python: poetry | https://github.com/circlemind-ai/fast-graphrag | `poetry.lock` |
| Python: uv | https://github.com/ethereum/consensus-specs | `uv.lock` |
| Python: Pipfile | none found | look for an older Python repo with a `Pipfile` |
| Java: Maven | https://github.com/sofastack/sofa-rpc | `pom.xml` |
| Java: Gradle | https://github.com/TNG/ArchUnit | `build.gradle` |
| Kotlin / Android | https://github.com/orhanobut/hawk | `build.gradle.kts` |
| Go | https://github.com/talent-plan/tinykv | `go.mod` |
| Rust | https://github.com/EbTech/rust-algorithms | `Cargo.toml` |
| PHP: Laravel | https://github.com/astralapp/astral | `artisan` |
| PHP: plain + `.sql` | none found; use Hospital-Management-System (already tried) | `*.sql` |
| Docker only | https://github.com/sprintcube/docker-compose-lamp | `docker-compose.yml` |
| C: Makefile | https://github.com/unikraft/unikraft | `Makefile` |
| C++: CMake | https://github.com/AnswerDotAI/gpu.cpp | `CMakeLists.txt` |
| C# / .NET | https://github.com/borisdj/EFCore.BulkExtensions | `*.sln` |
| Ruby | https://github.com/redis/redis-rb | `Gemfile` |
| Swift | https://github.com/swiftlang/sourcekit-lsp | `Package.swift` |
| Dart / Flutter | https://github.com/GhostenEditor/Ghosten-Player | `pubspec.yaml` |
| Elixir | https://github.com/ueberauth/guardian | `mix.exs` |
| Scala | https://github.com/scalanlp/breeze | `build.sbt` |
| Deno | https://github.com/grammyjs/grammY | `deno.jsonc` |
| Zig | https://github.com/mitchellh/libxev | `build.zig` |
| Haskell | https://github.com/xmonad/xmonad | `stack.yaml` |
| Julia | https://github.com/JuliaLang/IJulia.jl | `Project.toml` |
| R | https://github.com/r-lib/devtools | `DESCRIPTION` |
| Lua | https://github.com/m4xshen/hardtime.nvim | `*.rockspec` |
| Perl | https://github.com/htrgouvea/nipe | `cpanfile` |
| Clojure | https://github.com/quil/quil | `deps.edn` |
| OCaml | https://github.com/comby-tools/comby | `dune-project` |
| Nim | https://github.com/dom96/jester | `*.nimble` |
| Terraform | https://github.com/mysticaltech/terraform-hcloud-kube-hetzner | `*.tf` |
| Jupyter + conda | https://github.com/scikit-learn-contrib/hdbscan | `environment.yml` |
| Godot | https://github.com/bitbrain/beehave | `project.godot` |

## Results

Add one row per repo. Result: PASS (right answer, project ran), WRONG (bad or missing answer), HONEST (unsupported, and it said so).

| Date | Repo | Language | OS | Result | What was wrong / missing |
|---|---|---|---|---|---|
| | | | | | |
