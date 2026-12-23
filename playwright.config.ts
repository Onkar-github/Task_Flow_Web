import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests',workers:1,timeout:60000,
  use:{baseURL:process.env.TASK_FLOW_TEST_URL,channel:'chrome',actionTimeout:10000, viewport:{width:1440,height:900},trace:'retain-on-failure',screenshot:'only-on-failure'},
});
