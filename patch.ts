import fs from 'fs';
const f = 'apps/server/src/routes/workspace.router.ts';
let code = fs.readFileSync(f, 'utf8');
code = code.replace(
  "const filePath = req.query['path'] as string;",
  "const filePath = req.query['path'] as string;\n    console.log('[WORKSPACE GET FILE] Received URL:', req.originalUrl, 'Query:', req.query);"
);
fs.writeFileSync(f, code);
