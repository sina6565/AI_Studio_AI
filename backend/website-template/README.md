# Website Builder v2 sandbox template

Used by `backend/src/website/v2/SandboxBuilder.ts`. Each build copies generated
files into a fresh temp directory and symlinks this folder's `node_modules`.

Install once (the Docker image does this at build time):

    npm ci --no-audit --no-fund --prefix backend/website-template

Generated code may only import `react`, `react-dom`, `react-dom/client`,
`react-router-dom` and relative files. `src/main.tsx` and `src/global.d.ts`
are template-owned and cannot be overwritten by the generator.
