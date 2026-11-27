import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// Unit tests for pure frontend logic (task 075, D6KELE-81). Reuses vite.config.ts so the `@`
// alias matches the app. `node` environment: no DOM; component/DOM tests are out of scope.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  })
)
