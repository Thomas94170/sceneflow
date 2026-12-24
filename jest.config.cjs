/** @type {import('jest').Config} */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/packages", "<rootDir>/apps"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
  moduleNameMapper: {
    "^@sceneflow/timeline-schema$": "<rootDir>/packages/timeline-schema/src/index.ts",
    "^@sceneflow/provider-router$": "<rootDir>/packages/provider-router/src/index.ts",
    "^@sceneflow/director$": "<rootDir>/packages/director/src/index.ts",
    "^@sceneflow/remotion-templates$": "<rootDir>/packages/remotion-templates/src/index.ts",
    "^@sceneflow/db$": "<rootDir>/packages/db/src/index.ts",
    "^@sceneflow/workers$": "<rootDir>/apps/workers/src/index.ts",
    "^@/(.*)$": "<rootDir>/apps/web/src/$1",
  },
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        tsconfig: "<rootDir>/tsconfig.base.json",
      },
    ],
  },
};
