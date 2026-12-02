import { ContainerConfig, FrameworkTemplate } from '@hackathon/shared-types';
import { supabase } from '../lib/supabase';
import { projectCache } from './project-cache';
import {
  getSandboxProvider,
  SANDBOX_TIMEOUT_MS,
  SandboxInstance,
  WORKSPACE_ROOT,
} from './sandbox';

// ─── Private Helpers ─────────────────────────────────────────────────────────

/**
 * Execute a shell command inside a running sandbox at /workspace.
 */
async function execShell(sandbox: SandboxInstance, shellCmd: string): Promise<void> {
  console.log(`[Sandbox] Executing: ${shellCmd}`);
  const result = await sandbox.exec(shellCmd, { cwd: WORKSPACE_ROOT });
  if (result.exitCode !== 0 || result.error) {
    const errMsg = result.error || result.stderr || `Exit code ${result.exitCode}`;
    console.error(`[Sandbox] Error: ${errMsg}`);
    throw new Error(errMsg);
  }
}

/**
 * Write a UTF-8 file into /workspace inside the sandbox.
 */
async function writeWorkspaceFile(
  sandbox: SandboxInstance,
  relativePath: string,
  content: string
): Promise<void> {
  await sandbox.writeFile(relativePath, content);
}

export function getDefaultPreviewPort(templateId?: string | null): number {
  switch (templateId) {
    case 'PYTHON_FASTAPI':
      return 8000;
    case 'GO_MODULE':
      return 8080;
    case 'VANILLA_VITE':
      return 5173;
    default:
      return 3000;
  }
}

// ─── Template Content Strings ─────────────────────────────────────────────────

const PYTHON_FASTAPI_MAIN = `from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

app = FastAPI(title="SynQ FastAPI Sandbox", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"message": "Hello from SynQ FastAPI Sandbox! 🚀"}


@app.get("/health")
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
`;

const PYTHON_FASTAPI_REQUIREMENTS = `fastapi>=0.104.0
uvicorn[standard]>=0.24.0
httpx>=0.26.0
`;

const PYTHON_FASTAPI_README = `# FastAPI Sandbox

Your isolated Python environment is ready.

## Run the server

\`\`\`bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
\`\`\`

Interactive API docs: http://localhost:8000/docs
`;

const PYTHON_BLANK_MAIN = `# Welcome to your Python Sandbox on SynQ! 🐍
# Your collaborative Python environment is ready.


def greet(name: str) -> str:
    """Returns a friendly greeting."""
    return f"Hello, {name}! Welcome to SynQ."


def main():
    message = greet("World")
    print(message)


if __name__ == "__main__":
    main()
`;

const PYTHON_BLANK_README = `# Python Blank Sandbox

Your isolated Python environment is ready.

## Getting Started

\`\`\`bash
python3 main.py
\`\`\`
`;

const NODE_BLANK_INDEX = `// Welcome to your Node.js Sandbox on SynQ! 🟢
// Your collaborative Node.js environment is ready.

const http = require('http');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ message: 'Hello from SynQ Node.js Sandbox!', path: req.url }));
});

server.listen(PORT, () => {
  console.log(\`🚀 Server running at http://localhost:\${PORT}\`);
});
`;

const NODE_BLANK_PACKAGE = `{
  "name": "synq-node-sandbox",
  "version": "1.0.0",
  "description": "SynQ Node.js Blank Sandbox",
  "main": "index.js",
  "scripts": {
    "start": "node index.js",
    "dev": "node --watch index.js"
  }
}
`;

const NODE_BLANK_README = `# Node.js Blank Sandbox

Your isolated Node.js environment is ready.

## Getting Started

\`\`\`bash
# Run the server
node index.js
\`\`\`
`;

const GO_MAIN = `package main

import (
	"encoding/json"
	"fmt"
	"net/http"
)

func main() {
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Hello from SynQ Go Sandbox! 🚀",
		})
	})
	fmt.Println("🚀 Server running at http://localhost:8080")
	http.ListenAndServe(":8080", nil)
}
`;

const GO_README = `# Go Sandbox

Your isolated Go environment is ready.

## Getting Started

\`\`\`bash
go run main.go
\`\`\`
`;

const CPP_CMAKE_LISTS = `cmake_minimum_required(VERSION 3.16)
project(SynQSandbox VERSION 1.0.0)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED True)

add_executable(app src/main.cpp)

target_compile_options(app PRIVATE -Wall -Wextra)
`;

const CPP_MAIN = `#include <iostream>
#include <string>
#include <vector>

int main() {
    std::cout << "Hello from SynQ C++ Sandbox! 🚀" << std::endl;
    return 0;
}
`;

const CPP_README = `# C++ CMake Sandbox

Your isolated C++17 + CMake environment is ready.

## Build & Run

\`\`\`bash
cd build
cmake ..
make
./app
\`\`\`
`;

const C_MAIN = `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    printf("Hello from SynQ C Sandbox!\\n");
    return EXIT_SUCCESS;
}
`;

const C_MAKEFILE = `.PHONY: all clean run

CC     = gcc
CFLAGS = -Wall -Wextra -O2 -std=c17
TARGET = app

all: $(TARGET)

$(TARGET): main.c
	$(CC) $(CFLAGS) -o $(TARGET) main.c

run: $(TARGET)
	./$(TARGET)

clean:
	rm -f $(TARGET)
`;

const C_README = `# C Sandbox

Your isolated C17 + GCC environment is ready.

## Build & Run

\`\`\`bash
make run
\`\`\`
`;

const RUST_README = `# Rust Sandbox

Your isolated Rust + Cargo environment is ready.

## Getting Started

\`\`\`bash
cargo run
\`\`\`
`;

// ─── Per-Template Scaffold Logic ──────────────────────────────────────────────

async function scaffoldTemplate(
  sandbox: SandboxInstance,
  templateId: FrameworkTemplate,
  _projectId: string
): Promise<void> {
  await execShell(sandbox, 'mkdir -p /workspace');

  switch (templateId) {
    case 'NEXTJS_TAILWIND': {
      console.log('[Scaffolder] → Next.js + Tailwind…');
      await execShell(
        sandbox,
        `sudo apt-get update -qq && sudo apt-get install -y -qq git && ` +
          `npx --yes create-next-app@latest . ` +
          `--typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm`
      );
      break;
    }

    case 'VANILLA_VITE': {
      console.log('[Scaffolder] → Vite + React + TypeScript…');
      await execShell(
        sandbox,
        'npm create vite@latest _synq_tmp -- --template react-ts && ' +
          'cp -a _synq_tmp/. . && ' +
          'rm -rf _synq_tmp && ' +
          'npm install'
      );
      break;
    }

    case 'PYTHON_FASTAPI': {
      console.log('[Scaffolder] → Python FastAPI + Uvicorn…');
      await execShell(sandbox, 'pip install fastapi "uvicorn[standard]" httpx --quiet');
      await writeWorkspaceFile(sandbox, 'main.py', PYTHON_FASTAPI_MAIN);
      await writeWorkspaceFile(sandbox, 'requirements.txt', PYTHON_FASTAPI_REQUIREMENTS);
      await writeWorkspaceFile(sandbox, 'README.md', PYTHON_FASTAPI_README);
      break;
    }

    case 'PYTHON_BLANK': {
      console.log('[Scaffolder] → Python Blank…');
      await writeWorkspaceFile(sandbox, 'main.py', PYTHON_BLANK_MAIN);
      await writeWorkspaceFile(sandbox, 'README.md', PYTHON_BLANK_README);
      break;
    }

    case 'RUST_CARGO': {
      console.log('[Scaffolder] → Rust + Cargo…');
      await execShell(
        sandbox,
        'sudo apt-get update -qq && sudo apt-get install -y -qq cargo && cargo init .'
      );
      await writeWorkspaceFile(sandbox, 'README.md', RUST_README);
      break;
    }

    case 'GO_MODULE': {
      console.log('[Scaffolder] → Go Module…');
      await execShell(
        sandbox,
        'sudo apt-get update -qq && sudo apt-get install -y -qq golang && go mod init synq-sandbox'
      );
      await writeWorkspaceFile(sandbox, 'main.go', GO_MAIN);
      await writeWorkspaceFile(sandbox, 'README.md', GO_README);
      break;
    }

    case 'CPP_CMAKE': {
      console.log('[Scaffolder] → C++ + CMake…');
      await execShell(
        sandbox,
        'sudo apt-get update -qq && sudo apt-get install -y -qq cmake make g++ 2>/dev/null; ' +
          'mkdir -p /workspace/src /workspace/build'
      );
      await writeWorkspaceFile(sandbox, 'CMakeLists.txt', CPP_CMAKE_LISTS);
      await writeWorkspaceFile(sandbox, 'src/main.cpp', CPP_MAIN);
      await writeWorkspaceFile(sandbox, 'README.md', CPP_README);
      break;
    }

    case 'C_MAKE': {
      console.log('[Scaffolder] → C + Makefile…');
      await execShell(
        sandbox,
        'sudo apt-get update -qq && sudo apt-get install -y -qq make gcc 2>/dev/null'
      );
      await writeWorkspaceFile(sandbox, 'main.c', C_MAIN);
      await writeWorkspaceFile(sandbox, 'Makefile', C_MAKEFILE);
      await writeWorkspaceFile(sandbox, 'README.md', C_README);
      break;
    }

    case 'NODE_BLANK': {
      console.log('[Scaffolder] → Node.js Blank…');
      await writeWorkspaceFile(sandbox, 'index.js', NODE_BLANK_INDEX);
      await writeWorkspaceFile(sandbox, 'package.json', NODE_BLANK_PACKAGE);
      await writeWorkspaceFile(sandbox, 'README.md', NODE_BLANK_README);
      break;
    }
  }
}

// ─── Public Service ───────────────────────────────────────────────────────────

export class ContainerService {
  private static async provisionSandbox(
    templateId: FrameworkTemplate,
    projectId: string
  ): Promise<ContainerConfig> {
    const provider = getSandboxProvider();
    console.log(`[Scaffolder] Creating sandbox via ${provider.name} for project ${projectId}…`);

    const sandbox = await provider.createSandbox({
      projectId,
      timeoutMs: SANDBOX_TIMEOUT_MS,
    });

    console.log(`[Scaffolder] Sandbox ${sandbox.sandboxId} started.`);

    // Check if a backup already exists in Supabase Storage (resumed or recovered project)
    const { data: backupCheck } = await supabase.storage
      .from('workspaces')
      .list(projectId, { search: 'backup.tar' });

    if (backupCheck && backupCheck.length > 0) {
      console.log(`[Scaffolder] Found existing backup for ${projectId}. Restoring from Supabase…`);
      await ContainerService.restoreWorkspace(projectId, sandbox);
    } else {
      console.log(`[Scaffolder] New project — scaffolding ${templateId}…`);
      await scaffoldTemplate(sandbox, templateId, projectId);
    }

    const port = getDefaultPreviewPort(templateId);
    const previewUrl = sandbox.getPreviewUrl(port);

    const cached = projectCache.get(projectId);
    if (cached) {
      projectCache.set(projectId, {
        ...cached,
        status: 'active',
        sandboxId: sandbox.sandboxId,
        previewUrl,
      });
    }

    // Persist active status, sandbox_id, and previewUrl on the project row
    const { error: dbErr } = await supabase
      .from('projects')
      .update({
        status: 'active',
        sandbox_id: sandbox.sandboxId,
        previewUrl,
      })
      .eq('id', projectId);

    if (dbErr) {
      console.warn(`[Scaffolder] Failed to update project row for ${projectId}:`, dbErr.message);
    }

    return {
      projectId,
      containerId: sandbox.sandboxId,
      port,
      previewUrl,
      status: 'running',
      platform: 'linux/amd64',
      workspacePath: WORKSPACE_ROOT,
    };
  }

  /**
   * Spawns a Sandbox and scaffolds the chosen framework template (or restores backup).
   */
  static async createProjectContainer(
    templateId: FrameworkTemplate,
    projectId: string
  ): Promise<ContainerConfig> {
    const provider = getSandboxProvider();
    let resultConfig!: ContainerConfig;

    const provisionPromise = ContainerService.provisionSandbox(templateId, projectId).then(
      (cfg) => {
        resultConfig = cfg;
      }
    );

    provider.markProvisioning(projectId, provisionPromise);
    await provisionPromise;
    return resultConfig;
  }

  /**
   * Automatically recreates and restores an expired project sandbox.
   */
  static async recoverProjectSandbox(projectId: string): Promise<void> {
    let templateId: FrameworkTemplate = 'NODE_BLANK';

    const cached = projectCache.get(projectId);
    if (cached?.templateId) {
      templateId = cached.templateId as FrameworkTemplate;
    } else {
      try {
        const { data } = await supabase
          .from('projects')
          .select('*')
          .eq('id', projectId)
          .maybeSingle();
        const rawTemplate = data?.templateId || data?.templateid;
        if (rawTemplate) {
          templateId = rawTemplate as FrameworkTemplate;
        }
      } catch {
        // Fallback to NODE_BLANK
      }
    }

    await ContainerService.provisionSandbox(templateId, projectId);
  }

  static async getPreviewUrl(
    projectId: string,
    port?: number
  ): Promise<{ previewUrl: string; port: number }> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);

    let resolvedPort = port;
    if (!resolvedPort) {
      const cached = projectCache.get(projectId);
      let templateId = cached?.templateId;
      if (!templateId) {
        const { data } = await supabase
          .from('projects')
          .select('*')
          .eq('id', projectId)
          .maybeSingle();
        templateId = data?.templateId || data?.templateid;
      }
      resolvedPort = getDefaultPreviewPort(templateId);
    }

    return {
      previewUrl: sandbox.getPreviewUrl(resolvedPort),
      port: resolvedPort,
    };
  }

  static async stopContainer(sandboxId: string, projectId = ''): Promise<void> {
    await getSandboxProvider().destroySandbox(projectId, sandboxId);
  }

  static async destroyProjectSandbox(projectId: string): Promise<void> {
    await getSandboxProvider().destroySandbox(projectId);
  }

  /**
   * Downloads a project's tarball from Supabase Storage and extracts it
   * into the running sandbox.
   */
  static async restoreWorkspace(projectId: string, sandbox: SandboxInstance): Promise<void> {
    try {
      const backupPath = `${projectId}/backup.tar`;
      const { data, error } = await supabase.storage.from('workspaces').download(backupPath);

      if (error || !data) {
        throw new Error(`Failed to download backup: ${error?.message || 'No data'}`);
      }

      const arrayBuffer = await data.arrayBuffer();

      await sandbox.writeRawFile('/tmp/backup.tar', arrayBuffer);
      await execShell(sandbox, 'tar -xf /tmp/backup.tar -C / && rm -f /tmp/backup.tar');

      console.log(`[Scaffolder] Successfully restored workspace from Supabase for ${projectId}`);
    } catch (err) {
      console.error(`[Scaffolder] Restoration failed for ${projectId}:`, err);
      throw err;
    }
  }
}

// Register recovery handler on the active sandbox provider so expired sandboxes
// recover cleanly into an "environment reconnecting" state.
getSandboxProvider().registerRecoveryHandler((projectId) =>
  ContainerService.recoverProjectSandbox(projectId)
);
