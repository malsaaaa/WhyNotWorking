import type { Detector, Requirement, Step } from "../types.js";
import { first, has, read, wrapper } from "./util.js";

const POM_VERSION = [
  /<maven\.compiler\.release>\s*([\d.]+)/,
  /<release>\s*([\d.]+)/,
  /<java\.version>\s*([\d.]+)/,
  /<maven\.compiler\.source>\s*([\d.]+)/,
];
const GRADLE_VERSION = [
  /JavaLanguageVersion\.of\(\s*(\d+)/,
  /jvmToolchain\(\s*(\d+)/,
  /JavaVersion\.VERSION_([\d_]+)/,
  /sourceCompatibility\s*=\s*['"]?([\d.]+)/,
];

const major = (v: string) => v.replace(/_/g, ".").replace(/^1\./, "").split(".")[0]; // "1.8" -> "8"

export const detectJava: Detector = (dir) => {
  const pom = has(dir, "pom.xml") ? "pom.xml" : undefined;
  const gradle = first(dir, ["build.gradle", "build.gradle.kts"]);
  if (!pom && !gradle) return null;

  const manifest = (pom ?? gradle)!;
  const text = read(dir, manifest)!;
  const v = (pom ? POM_VERSION : GRADLE_VERSION).map((re) => text.match(re)?.[1]).find(Boolean);
  const requirements: Requirement[] = [
    { tool: "java", range: v ? `>=${major(v)}` : undefined, source: manifest },
  ];
  const steps: Step[] = [];

  const wrap = pom ? "mvnw" : "gradlew";
  if (has(dir, wrap) || has(dir, `${wrap}.cmd`)) {
    steps.push({ cmd: `${wrapper(wrap)} ${pom ? "install" : "build"}`, kind: "build", source: manifest });
  } else {
    const tool = pom ? "maven" : "gradle";
    requirements.push({ tool, source: manifest });
    steps.push({ cmd: pom ? "mvn install" : "gradle build", kind: "build", source: manifest });
  }
  const notes = /\bcom\.android\.|^\s*android\s*\{/m.test(text)
    ? ["This is an Android project. Besides Java it needs the Android SDK (the easy way is to install Android Studio, which includes it) and ANDROID_HOME or a local.properties file that points to it. wnw cannot check this."]
    : [];
  return { ecosystem: "java", requirements, steps, notes, files: [manifest] };
};
