/** Install target derived from a version range. v is what to pass to the installer ("18" or "20.11.0"). */
export interface Target {
  v: string;
  major: number;
  minor: number;
}

type Fix = (t: Target | undefined, missing: boolean) => string[];
type Table = Record<string, Fix>;

const at = (t?: Target) => (t ? `@${t.v}` : "");
const pyMinor = (t?: Target) => (t ? `${t.major}.${t.minor}` : "3.13");
// Python is already installed but the wrong version: installing another does not change which `python` runs.
const pyHint = (t: Target | undefined, missing: boolean, run: string) =>
  missing ? [] : [`# a new version is installed next to your old one. For this project run Python as "${run}" instead of "python"`];
const jdk = (t?: Target) => Math.max(t?.major ?? 0, 17); // range is always ">=N": LTS floor of 17

const common: Table = {
  npm: (t) => [`npm install -g npm${at(t)}`],
  pnpm: (t) => [`npm install -g pnpm${at(t)}`],
  yarn: (t) => [`npm install -g yarn${at(t)}`],
  bun: (t) => [`npm install -g bun${at(t)}`],
  poetry: () => ["pip install poetry"],
  pipenv: () => ["pip install pipenv"],
};

const win: Table = {
  node: (t, missing) => [
    ...(missing ? ["winget install CoreyButler.NVMforWindows", "# open a NEW terminal, then:"] : []),
    `nvm install ${t?.v ?? "lts"}`,
    `nvm use ${t?.v ?? "lts"}`,
  ],
  go: () => ["winget install GoLang.Go"],
  php: () => ["winget install PHP.PHP.8.4"],
  composer: () => ["winget install Composer.Composer"],
  mysql: () => ["winget install Oracle.MySQL"],
  rust: (_t, missing) =>
    missing ? ["winget install Rustlang.Rustup", "# open a NEW terminal, then:", "rustup default stable"] : ["rustup update"],
  python: (t, missing) => [`winget install Python.Python.${pyMinor(t)}`, ...pyHint(t, missing, `py -${pyMinor(t)}`)],
  java: (t) => [`winget install EclipseAdoptium.Temurin.${jdk(t)}.JDK`],
  maven: () => ["winget install Apache.Maven"],
  gradle: () => ["winget install Gradle.Gradle"],
  docker: () => ["winget install Docker.DockerDesktop"],
  make: () => ["winget install ezwinports.make"],
  git: () => ["winget install Git.Git"],
  uv: () => ["winget install astral-sh.uv"],
};

const mac: Table = {
  node: (t) => (t ? [`brew install node@${t.major}`, `brew link --overwrite node@${t.major}`] : ["brew install node"]),
  go: () => ["brew install go"],
  php: () => ["brew install php"],
  composer: () => ["brew install composer"],
  mysql: () => ["brew install mysql"],
  rust: (_t, missing) => (missing ? ["brew install rustup", "rustup default stable"] : ["rustup update"]),
  python: (t, missing) => [`brew install python@${pyMinor(t)}`, ...pyHint(t, missing, `python${pyMinor(t)}`)],
  java: (t) => [`brew install --cask temurin@${jdk(t)}`],
  maven: () => ["brew install maven"],
  gradle: () => ["brew install gradle"],
  docker: () => ["brew install --cask docker"],
  make: () => ["xcode-select --install"],
  git: () => ["brew install git"],
  uv: () => ["brew install uv"],
};

// Debian/Ubuntu flavoured; other distros need their own package manager.
const linux: Table = {
  node: (t) => [`nvm install ${t?.v ?? "--lts"}`, `nvm use ${t?.v ?? "--lts"}`],
  go: () => ["sudo apt install golang-go"],
  php: () => ["sudo apt install php-cli"],
  composer: () => ["sudo apt install composer"],
  mysql: () => ["sudo apt install mysql-server"],
  rust: (_t, missing) =>
    missing ? ["sudo apt install rustc cargo", "# for a newer Rust, use rustup instead: https://rustup.rs"] : ["rustup update"],
  python: (t, missing) => [`sudo apt install python${pyMinor(t)}`, ...pyHint(t, missing, `python${pyMinor(t)}`)],
  java: (t) => [`sudo apt install openjdk-${jdk(t)}-jdk`],
  maven: () => ["sudo apt install maven"],
  gradle: () => ["sudo apt install gradle"],
  docker: () => ["sudo apt install docker.io"],
  make: () => ["sudo apt install make"],
  git: () => ["sudo apt install git"],
  uv: () => ["pip install uv"],
};

export function fixFor(tool: string, t: Target | undefined, missing: boolean, platform = process.platform): string[] {
  const table = platform === "win32" ? win : platform === "darwin" ? mac : linux;
  const fix = table[tool] ?? common[tool];
  return fix ? fix(t, missing) : [`# install ${tool} (no known one-liner for this platform)`];
}
