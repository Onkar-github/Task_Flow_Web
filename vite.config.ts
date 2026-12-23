import { defineConfig, loadEnv } from 'vite';
export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd(), '').TASK_FLOW_BACKEND || 'http://localhost:5000';
  return { server: { proxy: { '/api': { target }, '/socket.io': { target, ws: true }, '/collaboration': { target, ws: true } } } };
});
