import { defineConfig } from "@playwright/test";
const external = process.env.PRIME_E2E_BASE_URL;
if (external && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(external))
  throw Error("Docker e2e requires an explicit loopback HTTP port.");
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  use: { baseURL: external || "http://127.0.0.1:3217", headless: true },
  webServer: external
    ? undefined
    : {
        command: "npm run dev -- --port=3217",
        url: "http://127.0.0.1:3217",
        reuseExistingServer: false,
        env: {
          NEXT_DIST_DIR: ".next-e2e",
          NEXT_PUBLIC_FIREBASE_API_KEY: "fake-key",
          NEXT_PUBLIC_FIREBASE_APP_ID: "1:123456789:web:synthetic",
          NEXT_PUBLIC_ENABLE_IAM_ADMIN: process.env.NEXT_PUBLIC_ENABLE_IAM_ADMIN || "false",
          NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-prime-e2e",
          NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-prime-e2e.firebaseapp.com",
        },
      },
});
