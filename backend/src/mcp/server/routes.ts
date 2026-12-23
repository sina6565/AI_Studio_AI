/** Studio MCP server wired to the real orchestrator (see studioServer.ts; off by default). */
import orchestrator from '../../orchestrator/Orchestrator';
import { createStudioMcpRouter } from './studioServer';

export default createStudioMcpRouter({
  createJob: async (request) => {
    const job = await orchestrator.createJob({ userId: request.userId, role: request.role, jobType: request.jobType as any, input: request.input });
    return { jobId: String(job.jobId), status: String(job.status) };
  },
  getJob: async (jobId) => {
    try { return (await orchestrator.getJobStatus(jobId)) as any; }
    catch { return null; }
  },
});
