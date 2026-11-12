import { Sandbox } from 'e2b';
import { ContainerConfig, FrameworkTemplate } from '@hackathon/shared-types';
import { supabase } from '../lib/supabase';

// ─── Private Helpers ─────────────────────────────────────────────────────────

/**
 * Execute a shell command inside a running E2B sandbox at /workspace.
 */
async function execShell(sandbox: Sandbox, shellCmd: string): Promise<void> {
  console.log(`[Sandbox] Executing: ${shellCmd}`);
  const result = await sandbox.commands.run(shellCmd, { cwd: '/workspace' });
  if (result.error) {
    console.error(`[Sandbox] Error: ${String(result.error)}`);
    throw result.error;
  }
}

/**
 * Write a UTF-8 file into /workspace inside the sandbox.
 * Automatically creates parent directories as needed.
 */
async function writeWorkspaceFile(
  sandbox: Sandbox,
  relativePath: string,
  content: string
): Promise<void> {
  const fullPath = `/workspace/${relativePath}`;
  const dir = fullPath.substring(0, fullPath.lastIndexOf('/'));

  if (dir && dir !== '/workspace' && dir !== '/') {
    await execShell(sandbox, `mkdir -p "${dir}"`);
  }

  await sandbox.files.write(fullPath, content);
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
  sandbox: Sandbox,
  templateId: FrameworkTemplate,
  _projectId: string
): Promise<void> {

  // E2B base images use Ubuntu/Debian so we use apt-get.
  // We first ensure /workspace exists.
  await execShell(sandbox, 'mkdir -p /workspace');

  switch (templateId) {
    case 'NEXTJS_TAILWIND': {
      console.log('[Scaffolder] → Next.js + Tailwind…');
      await execShell(sandbox,
        `sudo apt-get update -qq && sudo apt-get install -y -qq git && ` +
        `npx --yes create-next-app@latest . ` +
        `--typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm`
      );
      break;
    }

    case 'VANILLA_VITE': {
      console.log('[Scaffolder] → Vite + React + TypeScript…');
      await execShell(sandbox,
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
      await execShell(sandbox, 'sudo apt-get update -qq && sudo apt-get install -y -qq cargo && cargo init .');
      await writeWorkspaceFile(sandbox, 'README.md', RUST_README);
      break;
    }

    case 'GO_MODULE': {
      console.log('[Scaffolder] → Go Module…');
      await execShell(sandbox, 'sudo apt-get update -qq && sudo apt-get install -y -qq golang && go mod init synq-sandbox');
      await writeWorkspaceFile(sandbox, 'main.go', GO_MAIN);
      await writeWorkspaceFile(sandbox, 'README.md', GO_README);
      break;
    }

    case 'CPP_CMAKE': {
      console.log('[Scaffolder] → C++ + CMake…');
      await execShell(sandbox,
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
      await execShell(sandbox, 'sudo apt-get update -qq && sudo apt-get install -y -qq make gcc 2>/dev/null');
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
  /**
   * Spawns an E2B Sandbox, and scaffolds the chosen framework template.
   */
  static async createProjectContainer(
    templateId: FrameworkTemplate,
    projectId: string
  ): Promise<ContainerConfig> {

    console.log(`[Scaffolder] Creating E2B Sandbox for project ${projectId}…`);

    const sandbox = await Sandbox.create({ metadata: { projectId } });
    
    console.log(`[Scaffolder] Sandbox ${sandbox.sandboxId} started.`);

    // Check if a backup already exists in Supabase Storage (resumed project)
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

    // Mark project as active in DB
    await supabase.from('projects').update({ status: 'active' }).eq('id', projectId);

    // E2B Preview URL - usually on port 3000 for web templates
    const previewUrl = `https://${sandbox.getHost(3000)}`;

    // Store previewUrl on the project record so any collaborator can load it
    await supabase
      .from('projects')
      .update({ previewurl: previewUrl })
      .eq('id', projectId);

    return {
      projectId,
      containerId: sandbox.sandboxId,
      port: 3000,
      previewUrl,
      status: 'running',
      platform: 'linux/amd64',
      workspacePath: '/workspace',
    };
  }

  static async stopContainer(sandboxId: string): Promise<void> {
    const sandbox = await Sandbox.connect(sandboxId);
    await sandbox.kill();
  }

  /**
   * Downloads a project's tarball from Supabase Storage and extracts it
   * into the running E2B sandbox.
   */
  static async restoreWorkspace(projectId: string, sandbox: Sandbox): Promise<void> {
    try {
      const backupPath = `${projectId}/backup.tar`;
      const { data, error } = await supabase.storage
        .from('workspaces')
        .download(backupPath);

      if (error || !data) {
        throw new Error(`Failed to download backup: ${error?.message || 'No data'}`);
      }

      const arrayBuffer = await data.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // Write tarball to a temporary path
      await sandbox.files.write('/tmp/backup.tar', arrayBuffer as any);
      
      // Extract into root (tar was created with /workspace path inside it)
      await sandbox.commands.run('tar -xf /tmp/backup.tar -C /');
      
      // Clean up tarball
      await sandbox.commands.run('rm /tmp/backup.tar');

      console.log(`[Scaffolder] Successfully restored workspace from Supabase for ${projectId}`);
    } catch (err) {
      console.error(`[Scaffolder] Restoration failed for ${projectId}:`, err);
      throw err;
    }
  }
}
