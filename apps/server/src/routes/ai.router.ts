import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { GoogleGenerativeAI, FunctionCallingMode, SchemaType } from '@google/generative-ai';
import { env } from '../config/env';
import { FsService } from '../services/fs.service';

const router = Router();

const AI_MODEL = 'gemini-2.5-flash';
const MAX_FILE_CONTEXT_CHARS = 80_000;
const MAX_TREE_NODES = 250;

const formatTree = (treeData: any[]): string => {
  if (!treeData || !Array.isArray(treeData) || treeData.length === 0) return 'N/A';

  const lines: string[] = [];
  const walk = (nodes: any[]) => {
    for (const node of nodes) {
      if (lines.length >= MAX_TREE_NODES) return;
      if (node?.path) {
        lines.push(`- ${node.path} (${node.type || 'file'})`);
      }
      if (Array.isArray(node?.children) && node.children.length > 0) {
        walk(node.children);
      }
    }
  };

  walk(treeData);
  if (lines.length >= MAX_TREE_NODES) {
    lines.push(`... (truncated at ${MAX_TREE_NODES} entries)`);
  }
  return lines.join('\n') || 'N/A';
};

function sanitizeGeminiHistory(
  rawMessages: any[]
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const mapped: Array<{ role: 'user' | 'model'; text: string }> = [];

  for (const m of rawMessages) {
    if (!m || m.isError) continue;
    const text = typeof m.content === 'string' ? m.content.trim() : '';
    if (!text) continue;

    const role: 'user' | 'model' =
      m.role === 'ai' || m.role === 'model' || m.sender === 'SYNQ AI' || m.isUser === false
        ? 'model'
        : 'user';

    // Coalesce consecutive turns from the same role so history strictly alternates
    const prev = mapped[mapped.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n\n${text}`;
    } else {
      mapped.push({ role, text });
    }
  }

  // Gemini startChat requires history to begin with a 'user' turn
  while (mapped.length > 0 && mapped[0]?.role !== 'user') {
    mapped.shift();
  }

  // Keep only complete turns so the current userPrompt follows a 'model' turn (or empty history)
  while (mapped.length > 0 && mapped[mapped.length - 1]?.role !== 'model') {
    mapped.pop();
  }

  return mapped.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
}

function formatAiErrorMessage(err: any): { message: string; code: string; status: number } {
  const status = typeof err?.status === 'number' ? err.status : 500;
  const rawMessage = String(err?.message || 'AI request failed');

  if (status === 401 || status === 403 || rawMessage.includes('API key')) {
    return {
      status: 502,
      code: 'GEMINI_AUTH_ERROR',
      message: 'Gemini API authentication failed. Verify GEMINI_API_KEY on the server.',
    };
  }
  if (status === 429 || rawMessage.toLowerCase().includes('quota') || rawMessage.toLowerCase().includes('rate')) {
    return {
      status: 429,
      code: 'GEMINI_RATE_LIMIT',
      message: 'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (status === 503 || rawMessage.toLowerCase().includes('unavailable') || rawMessage.toLowerCase().includes('overloaded')) {
    return {
      status: 503,
      code: 'GEMINI_UNAVAILABLE',
      message: 'Gemini model is temporarily overloaded. Please retry in a few seconds.',
    };
  }
  if (status === 404 || rawMessage.includes('is no longer available')) {
    return {
      status: 502,
      code: 'GEMINI_MODEL_UNAVAILABLE',
      message: `Configured Gemini model (${AI_MODEL}) is unavailable: ${rawMessage}`,
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: 'GEMINI_STREAM_ERROR',
    message: rawMessage,
  };
}

// ─── POST /api/ai/chat ───────────────────────────────────────────────
router.post('/chat', async (req: Request, res: Response) => {
  const requestId = crypto.randomUUID().slice(0, 8);
  const startedAt = Date.now();
  let clientClosed = false;

  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const safeWrite = (payload: string) => {
    if (!clientClosed && !res.writableEnded) {
      res.write(payload);
    }
  };

  try {
    const { messages, context } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      console.warn(`[AI Chat] req=${requestId} rejected: empty messages array`);
      res.status(400).json({ error: 'messages array is required', code: 'INVALID_REQUEST' });
      return;
    }

    const lastMessage = messages[messages.length - 1];
    const userPrompt = typeof lastMessage?.content === 'string' ? lastMessage.content.trim() : '';
    if (!userPrompt) {
      console.warn(`[AI Chat] req=${requestId} rejected: blank prompt`);
      res.status(400).json({ error: 'Prompt content cannot be empty', code: 'EMPTY_PROMPT' });
      return;
    }

    const apiKey = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
      console.error(`[AI Chat] req=${requestId} failed: GEMINI_API_KEY is missing`);
      res.status(503).json({
        error: 'SYSTEM_ERROR: The backend is missing GEMINI_API_KEY.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const { activeFile, fileContent, tree, projectId } = context || {};
    const truncatedFileContent =
      typeof fileContent === 'string' && fileContent.length > MAX_FILE_CONTEXT_CHARS
        ? `${fileContent.slice(0, MAX_FILE_CONTEXT_CHARS)}\n// ... [truncated ${fileContent.length - MAX_FILE_CONTEXT_CHARS} chars]`
        : fileContent || 'None';

    const history = sanitizeGeminiHistory(messages.slice(0, -1));

    console.log(
      `[AI Chat] req=${requestId} start project=${projectId || 'unknown'} model=${AI_MODEL} historyTurns=${history.length} activeFile=${activeFile || 'none'}`
    );

    // Server-Sent Events headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const genAI = new GoogleGenerativeAI(apiKey);

    const systemInstruction = `You are SYNQ AI, a world-class pair-programming assistant built directly into the user's browser IDE.

Current Project ID: ${projectId || 'Unknown'}
Currently Active File: ${activeFile || 'None open'}

Active File Content:
\`\`\`
${truncatedFileContent}
\`\`\`

Workspace Directory Tree:
${formatTree(tree)}

INSTRUCTIONS:
1. Provide highly accurate, concise, and professional answers.
2. If asked to write code, provide fully complete code blocks (do not leave 'todo' or placeholders if reasonably avoidable).
3. Keep conversational filler to an absolute minimum. Help the user win their hackathon.
4. You support Markdown formatting. Provide syntax highlighting for code blocks.`;

    // Tool definition for Gemini function calling
    const tools = [
      {
        functionDeclarations: [
          {
            name: 'write_file',
            description:
              "Overwrite a file in the workspace with new content. Use this to explicitly fulfill the user's coding requests.",
            parameters: {
              type: SchemaType.OBJECT,
              properties: {
                file_path: {
                  type: SchemaType.STRING,
                  description: 'Relative path to the file (e.g. src/App.tsx)',
                },
                content: {
                  type: SchemaType.STRING,
                  description: 'The complete new file content',
                },
              },
              required: ['file_path', 'content'],
            },
          },
        ],
      },
    ];

    const model = genAI.getGenerativeModel({
      model: AI_MODEL,
      systemInstruction,
      tools: tools as any,
      toolConfig: { functionCallingConfig: { mode: FunctionCallingMode.AUTO } },
    });

    const chat = model.startChat({ history });
    const streamResult = await chat.sendMessageStream(userPrompt);

    let fullText = '';
    let chunkCount = 0;
    const functionCalls: Array<{ name: string; args: any }> = [];

    for await (const chunk of streamResult.stream) {
      if (clientClosed) break;
      chunkCount += 1;

      const candidate = chunk.candidates?.[0];
      if (!candidate) continue;

      for (const part of candidate.content?.parts || []) {
        if (part.text) {
          fullText += part.text;
          safeWrite(`data: ${JSON.stringify({ text: part.text })}\n\n`);
        }
        if (part.functionCall) {
          functionCalls.push({
            name: part.functionCall.name,
            args: part.functionCall.args,
          });
        }
      }
    }

    // Fallback check against aggregated response in case function calls only appear in final response
    if (!clientClosed && functionCalls.length === 0) {
      const finalResponse = await streamResult.response;
      const parts = finalResponse.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.functionCall) {
          functionCalls.push({
            name: part.functionCall.name,
            args: part.functionCall.args,
          });
        }
      }

      if (!fullText && functionCalls.length === 0) {
        const blockReason = finalResponse.promptFeedback?.blockReason;
        const finishReason = finalResponse.candidates?.[0]?.finishReason;
        console.warn(
          `[AI Chat] req=${requestId} empty response blockReason=${blockReason ?? 'none'} finishReason=${finishReason ?? 'unknown'}`
        );
        if (blockReason) {
          safeWrite(
            `data: ${JSON.stringify({ error: `Response blocked by safety filter (${blockReason}).`, code: 'BLOCKED' })}\n\n`
          );
        } else {
          safeWrite(
            `data: ${JSON.stringify({ error: 'The model returned an empty response. Please try again.', code: 'EMPTY_RESPONSE' })}\n\n`
          );
        }
      }
    }

    for (const call of functionCalls) {
      if (clientClosed) break;
      if (call.name === 'write_file' && projectId) {
        try {
          const { file_path, content } = (call.args || {}) as {
            file_path?: string;
            content?: string;
          };
          if (typeof file_path === 'string' && file_path.trim() && typeof content === 'string') {
            console.log(
              `[AI Tool] req=${requestId} write_file project=${projectId} path="${file_path}" bytes=${content.length}`
            );
            safeWrite(
              `data: ${JSON.stringify({ action: 'EXEC_START', tool: 'write_file', path: file_path })}\n\n`
            );
            await FsService.writeFile(projectId, file_path, content);
            safeWrite(`data: ${JSON.stringify({ action: 'RELOAD_FILE', path: file_path })}\n\n`);
          }
        } catch (toolErr: any) {
          console.error(`[AI Tool Error] req=${requestId}`, toolErr);
          safeWrite(
            `data: ${JSON.stringify({ error: `Tool failed: ${toolErr?.message || 'Unknown error'}`, code: 'TOOL_EXECUTION_ERROR' })}\n\n`
          );
        }
      }
    }

    console.log(
      `[AI Chat] req=${requestId} finished chunks=${chunkCount} chars=${fullText.length} tools=${functionCalls.length} durationMs=${Date.now() - startedAt} clientClosed=${clientClosed}`
    );

    safeWrite('data: [DONE]\n\n');
    if (!res.writableEnded) res.end();
  } catch (error: any) {
    const formatted = formatAiErrorMessage(error);
    console.error(
      `[AI Chat Error] req=${requestId} status=${formatted.status} code=${formatted.code} durationMs=${Date.now() - startedAt}:`,
      error
    );

    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
      return;
    }

    safeWrite(`data: ${JSON.stringify({ error: formatted.message, code: formatted.code })}\n\n`);
    safeWrite('data: [DONE]\n\n');
    if (!res.writableEnded) res.end();
  }
});

export default router;
