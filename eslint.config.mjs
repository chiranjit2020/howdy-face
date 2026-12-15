import next from "eslint-config-next";

const config = [
  { ignores: [".next/**", "node_modules/**", ".lan/**", "next-env.d.ts", "playwright-report/**", "test-results/**"] },
  ...next,
];

export default config;
