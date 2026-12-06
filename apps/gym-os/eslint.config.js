import reactHooks from "eslint-plugin-react-hooks";
import root from "../../eslint.config.js";

export default [
  ...root,
  { ignores: ["src/components/ui/**", "worker-configuration.d.ts"] },
  reactHooks.configs.flat["recommended-latest"] ?? reactHooks.configs.flat.recommended,
];
