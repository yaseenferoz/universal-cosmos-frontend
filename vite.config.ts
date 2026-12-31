import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { sitePages, siteSeo } from "./scripts/site-seo.ts";
import { siteAnalytics } from "./scripts/site-analytics.ts";
import { siteBrand } from "./scripts/site-brand.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["SITE_URL", "GOOGLE_SITE_VERIFICATION", "GOATCOUNTER_CODE"]);
  return {
    plugins: [react(), tailwindcss(), siteBrand(), siteSeo(env.SITE_URL, env.GOOGLE_SITE_VERIFICATION), siteAnalytics(env.GOATCOUNTER_CODE)],
    test: { environment: "node", include: ["src/**/*.test.ts"] },
    build: {
      chunkSizeWarningLimit: 650,
      rolldownOptions: {
        input: sitePages.map((page) => fileURLToPath(new URL(page, import.meta.url))),
        output: {
          codeSplitting: {
            groups: [
              { name: "three", test: /node_modules[\\/]three[\\/]/ },
              { name: "gsap", test: /node_modules[\\/]gsap[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
