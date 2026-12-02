import type { Detector, Step } from "../types.js";
import { first, has } from "./util.js";

export const detectDocker: Detector = (dir) => {
  const dockerfile = has(dir, "Dockerfile") ? "Dockerfile" : undefined;
  const compose = first(dir, ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"]);
  if (!dockerfile && !compose) return null;

  const steps: Step[] = compose
    ? [{ cmd: "docker compose up --build", kind: "run", source: compose }]
    : [];
  return {
    ecosystem: "docker",
    requirements: [{ tool: "docker", source: compose ?? dockerfile! }],
    steps,
    files: [dockerfile, compose].filter((f): f is string => !!f),
  };
};
